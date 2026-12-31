import { guildEventDetails } from 'alemonjs';
import { support } from '../groups/support.js';
import { markMute } from './mutes.js';
import { randomUUID } from 'node:crypto';
import { sql, write } from '../../infrastructure/sql.js';
import { hash } from '../../infrastructure/storage.js';
import { available, refreshGroup } from '../contacts/worker.js';
import { groupPlatform, type Event } from './platform.js';
import { directory, settings, type Group } from './rules.js';
import { base } from './records.js';

type Window = { times: number[]; until: number; seen: Map<string, number>; revision: number };
const windows = new Map<string, Window>();
export function sweepWindows(now: number) {
  for (const [k, w] of windows)
    if (w.until < now && (!w.times.length || w.times.at(-1)! < now - 120000) && [...w.seen.values()].every((at) => at < now - 120000))
      windows.delete(k);
}
export function clearWindows() {
  windows.clear();
}
export function ordinaryMember(role?: string) {
  return ['member', 'normal', 'ordinary', '成员'].includes(role?.toLowerCase() ?? '');
}
export function exempt(g: Group, userId: string, e: Event = {}) {
  const role = guildEventDetails(e).role;
  return (
    userId === g.botId ||
    e.IsMaster ||
    e.IsBot ||
    /admin|owner|群主|管理员/i.test(role) ||
    settings(g).rules.admins.includes(userId) ||
    settings(g).rules.exempt.includes(userId)
  );
}
export async function apply(
  g: Group,
  userId: string,
  name: string,
  detail: string,
  action: 'mute' | 'unmute' | 'kick' | 'warn',
  seconds: number,
  identity: string,
  event?: Event,
  stillValid = () => true,
  actor = 'auto',
  joinedAt?: number,
  authorized?: () => Promise<boolean>
) {
  const { logs } = await sql();
  const id = hash(directory(g), userId, identity);
  const claim = await write(async () => {
    if (await logs.findByPk(id)) return false;
    await logs.create({ ...base(g, id, userId, name, detail), actor, action, seconds, state: 'processing' });
    return true;
  });
  if (!claim) return 'duplicate';
  let state = 'skipped';
  try {
    if (!available(g) || exempt(g, userId, event) || !stillValid()) return state;
    if (action === 'warn') {
      state = 'unconfirmed';
      if (await groupPlatform.say(g, name + '，' + detail + '，请遵守群规。', event)) state = 'confirmed';
    } else {
      if (!support(g.platform).managed) return state;
      const info = joinedAt ? await groupPlatform.info(g, userId) : undefined;
      if (info && (info.joinedAt !== joinedAt || info.protected)) return state;
      const role = info?.role ?? (await groupPlatform.role(g, userId));
      if (authorized && !(await authorized())) return state;
      if (!ordinaryMember(role) || !stillValid() || !available(g) || exempt(g, userId, event))
        return state;
      state = 'unconfirmed';
      markMute(g, userId, action === 'mute' ? identity : '', seconds);
      if (await groupPlatform.punish(g, userId, action === 'unmute' ? 'mute' : action, seconds)) {
        state = 'confirmed';
        refreshGroup(g, g.groupId);
      }
    }
  } catch {
  } finally {
    await write(() => logs.update({ state, updatedAt: Date.now() }, { where: { id } }));
  }
  return state;
}
export async function guard(g: Group, userId: string, name: string, e: Event) {
  const { revision, rules: r } = settings(g);
  if (!r.guard || exempt(g, userId, e)) return;
  const text = String(e.MessageText ?? '')
    .trim()
    .toLowerCase();
  if (!text) return;
  const now = Date.now(),
    key = hash(directory(g), userId);
  let w = windows.get(key);
  if (!w || w.revision !== revision) {
    w = { revision, until: 0, times: [], seen: new Map() };
    windows.set(key, w);
  }
  if (now < w.until) return true;
  const message = String(e.MessageId || '');
  if (message) {
    if (w.seen.has(message)) return;
    w.seen.set(message, now);
    if (w.seen.size > 128) w.seen.delete(w.seen.keys().next().value!);
  }
  const banned = r.words.some((word) => text.includes(word.toLowerCase()));
  w.times = w.times.filter((t) => now - t <= r.floodSeconds * 1000);
  if (r.floodCount) w.times.push(now);
  if (!banned && (!r.floodCount || w.times.length <= r.floodCount)) return;
  w.times = [];
  w.until = now + 60000;
  const seconds = support(g.platform).managed ? (banned ? r.wordMute : r.floodMute) : 0;
  await apply(
    g,
    userId,
    name,
    banned ? '命中违禁词' : '发送过于频繁',
    seconds ? 'mute' : 'warn',
    seconds,
    'guard:' + (message || randomUUID()),
    e,
    () => settings(g).revision === revision
  );
  return true;
}
