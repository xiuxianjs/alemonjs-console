import { admin } from './console';
import { contacts, type Snapshot, type Bot } from './contacts';

// Only short-lived, read-only view data. Never cache actions, permissions,
// messages, delivery targets or editable configurations in browser storage.
type Entry = { pending?: Promise<unknown>; value?: unknown; until: number };
const entries = new Map<string, Entry>();
export function clearViewReads() {
  entries.clear();
  overview = undefined;
}

// Only the drawer's display data is reused. Administrative actions and
// the management form always request authoritative data independently.
export function invalidateRoomPreview(session: string, bot: string, room: string) {
  const prefix = JSON.stringify([session, 'room-preview', bot, room]).slice(0, -1) + ',';
  for (const key of entries.keys()) if (key.startsWith(prefix)) entries.delete(key);
}

export function viewRead<T>(session: string, key: unknown[], read: () => Promise<T>, ttl = 10000) {
  const id = JSON.stringify([session, ...key]);
  const cached = () => {
    const entry = entries.get(id);
    return entry && entry.until > Date.now() ? entry.value as T : undefined;
  };
  function load(force = false): Promise<T> {
    const existing = entries.get(id);
    if (existing?.pending && !force) return existing.pending as Promise<T>;
    const value = cached();
    if (!force && value !== undefined) return Promise.resolve(value);
    const entry: Entry = { until: 0 };
    entries.set(id, entry);
    if (entries.size > 48) entries.delete(entries.keys().next().value!);
    const pending = read().then(result => {
      entry.value = result;
      entry.until = Date.now() + ttl;
      entry.pending = undefined;
      return result;
    }, error => {
      if (entries.get(id) === entry) entries.delete(id);
      throw error;
    });
    entry.pending = pending;
    return pending;
  }
  return { cached, load };
}

// Contact actions require a live capability check on first entry. A passive
// header snapshot must not substitute for that check.
export function readBots(session: string, refresh = false, live = false) {
  const verified = viewRead(session, ['bots.live'], () =>
    admin<(Bot & {seen: number})[]>(session, 'social', '', { op: 'bots', refresh: true })
  );
  if (live || refresh || verified.cached()) return verified.load(refresh);
  return viewRead(session, ['bots'], () =>
    admin<(Bot & {seen: number})[]>(session, 'social', '', { op: 'bots', refresh })
  ).load(refresh);
}
export function readProfile(session: string, bot: string, refresh = false) {
  return viewRead(session, ['profile', bot], () =>
    admin<{name?: string; avatar?: string}[]>(session, 'social', '', { op: 'bots', bot, profile: true }), 30000
  ).load(refresh);
}
export function savedAccounts(session: string, refresh = false) {
  return viewRead(session, ['savedAccounts'], () =>
    contacts<{platform: string; botId: string; features?: string[]}[]>(session, 'accounts')
  ).load(refresh);
}

// One-time handoff from overview to chat. Do not reuse after a room change,
// on polling, filtered queries, refresh, or across accounts.
let overview: { id: string; response: Promise<Snapshot> } | undefined;
export function recentOverview(session: string, bot: Bot, previews: boolean, consume = false) {
  const id = JSON.stringify([session, bot.Platform, bot.BotId, previews]);
  if (consume && overview?.id === id) {
    const {response} = overview;
    overview = undefined;
    return response;
  }
  const response = contacts<Snapshot>(session, 'recent', bot, false, '', 0, '', false, previews);
  if (!consume) {
    overview = { id, response };
    const forget = () => { if (overview?.response === response) overview = undefined; };
    response.catch(forget);
    setTimeout(forget, 1800);
  }
  return response;
}
