import { setTimeout as delay } from 'node:timers/promises';
import { socialCapabilities, socialPlatforms } from 'alemonjs';
import { sql } from '../../infrastructure/sql.js';
import { config } from '../../app/config.js';
import { account, owner, read, savedAccounts, validId, type Account } from '../../infrastructure/storage.js';
import { ambiguous, friends, groups, platform, type Directory } from '../../infrastructure/platform.js';
import { sync } from './index.js';

const known = new Map<string, Account>();
const active = new Set<string>();
const pending = new Map<string, Set<string>>();
let controller: AbortController | undefined;
let next: NodeJS.Timeout | undefined;
let polling: NodeJS.Timeout | undefined;
let retry: NodeJS.Timeout | undefined;
let running: Promise<void> | undefined;

function add(input: Account, live: boolean) {
  const a = account(input);
  if (!socialPlatforms.includes(a.platform)) return;
  const id = owner(a);
  known.set(id, a);
  if (live) active.add(id);
  return id;
}
export function available(a: Account) {
  if (!active.has(owner(a))) return false;
  return !ambiguous(a.platform) || [...known.values()].filter((b) => b.platform === a.platform && active.has(owner(b))).length === 1;
}
function schedule() {
  if (!controller || next || running || !pending.size) return;
  next = setTimeout(() => {
    next = undefined;
    running = processQueue(controller!.signal)
      .catch(() => console.warn('[alemonjs-console] 同步队列异常'))
      .finally(() => {
        running = undefined;
        schedule();
      });
  }, 300).unref();
}
function enqueue(id: string, groupId?: string) {
  const targets = pending.get(id) ?? new Set<string>();
  if (!groupId) {
    targets.clear();
    targets.add('*');
  } else if (!targets.has('*')) targets.add(groupId);
  pending.set(id, targets);
  schedule();
}
export function observe(a: Account, event: string, groupId?: string) {
  if (!controller) return;
  const first = !active.has(owner(a));
  const id = add(a, true);
  if (!id) return;
  if (first || event === 'connection.ready' || event === 'private.friend.add') enqueue(id);
  else if (['member.add', 'member.remove', 'member.update'].includes(event)) enqueue(id, validId(groupId) ? groupId : undefined);
}
export function refreshGroup(a: Account, groupId: string) {
  if (controller && available(a)) enqueue(owner(a), groupId);
}
async function scan(signal: AbortSignal, probe = false) {
  const seen = new Set(active);
  const found = await platform.discover().catch(() => []);
  if (signal.aborted) return;
  for (const bot of found) add(bot, true);
  for (const [id, a] of known) {
    if (probe && (!active.has(id) || seen.has(id))) continue;
    if (!ambiguous(a.platform) || active.has(id)) enqueue(id);
  }
}
async function processQueue(signal: AbortSignal) {
  while (!signal.aborted && pending.size) {
    const [id, targets] = pending.entries().next().value!;
    pending.delete(id);
    const a = known.get(id)!;
    if (!groups.has(a.platform) && !friends.has(a.platform)) continue;
    function check() {
      signal.throwIfAborted();
      if (ambiguous(a.platform) && !available(a)) throw Error('无法确定账号');
    }
    if (ambiguous(a.platform) && !available(a)) continue;
    const ordinary = new Set<string>();
    if (a.platform === 'qq-bot') {
      const { rooms } = await sql();
      for (const row of await rooms.findAll({ where: { platform: a.platform, botId: a.botId }, attributes: ['groupId'] }))
        ordinary.add(String(row.get('groupId')));
    }
    async function run(kind: Directory, groupId?: string) {
      try {
        check();
        return await sync(
          { ...a, groupId },
          kind,
          () => platform.fetchList(a, kind, groupId, check, !!groupId && ordinary.has(groupId)),
          check
        );
      } catch {
        if (!signal.aborted) console.warn('[alemonjs-console]', a.platform, kind, '同步失败，保留上次数据');
      }
    }
    if (targets.has('*')) {
      if (friends.has(a.platform)) await run('friends');
      if (!groups.has(a.platform) || signal.aborted) continue;
      const result = await run('groups');
      if (!result && !ordinary.size) continue;
      targets.clear();
      for (const g of result?.items ?? []) targets.add(g.id);
      for (const id of ordinary) targets.add(id);
    } else {
      const previous = await read(a, 'groups');
      if ([...targets].some((g) => !ordinary.has(g) && !previous.items.some((r) => r.id === g))) {
        const refreshed = await run('groups');
        const valid = new Set((refreshed ?? previous).items.map((row) => row.id));
        for (const g of targets) if (!ordinary.has(g) && !valid.has(g)) targets.delete(g);
      }
    }
    if (!socialCapabilities(a.platform).members) continue;
    for (const groupId of targets) {
      if (signal.aborted) break;
      await run('members', groupId);
      if (targets.size > 1) await delay(250, undefined, { signal }).catch(() => {});
    }
  }
}
let scanning: Promise<void> | undefined;
export async function startWorker() {
  if (controller) return;
  const settings = config(),
    saved = await savedAccounts();
  for (const a of saved) add(a, false);
  for (const a of settings.syncAccounts ?? []) add(a, !ambiguous(a.platform));
  controller = new AbortController();
  const { signal } = controller;
  const poll = (probe = false) => {
    if (scanning) {
      if (!probe)
        void scanning.then(() => {
          if (!signal.aborted) poll();
        });
      return;
    }
    if (!signal.aborted)
      scanning = scan(signal, probe)
        .catch(() => console.warn('[alemonjs-console] 账号探测失败'))
        .finally(() => {
          scanning = undefined;
        });
  };
  poll();
  // Adapters can finish connecting after the plugin is ready, even without a ready event.
  retry = setInterval(() => poll(true), 30000).unref();
  polling = setInterval(() => poll(), Math.min(86400, Math.max(60, Number(settings.syncSeconds) || 1800)) * 1000).unref();
}
export async function stopWorker() {
  controller?.abort();
  controller = undefined;
  clearTimeout(next);
  next = undefined;
  clearInterval(polling);
  clearInterval(retry);
  await Promise.allSettled([running, scanning]);
  pending.clear();
  known.clear();
  active.clear();
}
