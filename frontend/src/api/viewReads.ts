import { ReadCache } from '@/lib/readCache';
import { admin } from './console';
import { contacts, type Snapshot, type Bot } from './contacts';

// Only short-lived, read-only view data. Never cache actions, permissions,
// messages, delivery targets or editable configurations in browser storage.
let owner: string | undefined;
let current = new ReadCache();

export function clearViewReads() {
  owner = undefined;
  current = new ReadCache();
  overview = undefined;
}

function scope(session: string) {
  if (owner !== session) {
    clearViewReads();
    owner = session;
  }
  return current;
}

export function invalidateRoomPreview(session: string, bot: string, room: string) {
  if (owner === session) current.invalidate(['room-preview', bot, room]);
}

export function viewRead<T>(session: string, key: unknown[], read: () => Promise<T>, ttl = 10000) {
  return scope(session).query(key, read, ttl);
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
    admin<{key?:string; name?: string; avatar?: string}[]>(session, 'social', '', { op: 'bots', bot, profile: true }), 30000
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
  scope(session);
  const id = JSON.stringify([bot.Platform, bot.BotId, previews]);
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
