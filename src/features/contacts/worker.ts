import { connection, forgetConnections } from './archive.js';
import { memberDue, memberResult, noteGuild, resetQQSync } from './qq-sync.js';
import { failureReason } from './sync-log.js';
import { scheduleQQGroups, stopQQGroups } from './qq-groups.js';
import { pruneMessages } from '../statistics/messages.js';
import { pruneRequests } from './social-requests.js';
import { pruneReports } from './report-schedule.js';
import { pruneNotifications } from './notification-history.js';
import { describe, policyFor, readPolicies, states, getContactSyncStatus, pruneHistory } from './policy.js';
import { setTimeout as delay } from 'node:timers/promises';
import { socialCapabilities, socialPlatforms } from 'alemonjs';
import { sql } from '../../infrastructure/sql.js';
import { config } from '../../app/config.js';
import { account, owner, key, hash, read, savedAccounts, validId, type Account } from '../../infrastructure/storage.js';
import { ambiguous, friends, groups, platform, type Directory } from '../../infrastructure/platform.js';
import { syncBatch } from './index.js';

const known = new Map<string, Account>();
const active = new Set<string>();
const rosterPlatforms = new Set<string>();
const offline = new Set<string>();
const addressed = new Set<string>();
const forceFriend = new Set<string>();
const forceGroup = new Set<string>();
const lastProbe = new Map<string, number>();

// An ambiguous delivery may warrant a roster refresh, never a blind resend.
// Batch failures coalesce by account and directory and still obey policy/backoff.
export function verifyDirectory(a: Account, scope: string) {
  if (!controller || !available(a)) return;
  const kind = scope === 'user' ? 'friends' : scope === 'group' ? 'groups' : undefined;
  if (!kind || !(kind === 'friends' ? friends : groups).has(a.platform) || (kind === 'groups' && a.platform === 'qq-bot')) return;
  const token = key(a, kind);
  const now = Date.now();
  if ((lastProbe.get(token) ?? 0) + 60000 > now) return;
  lastProbe.set(token, now);
  requestDirectory(owner(a), kind);
}

function requestDirectory(id: string, kind: 'friends' | 'groups') {
  (kind === 'friends' ? forceFriend : forceGroup).add(id);
  if (!pending.has(id)) pending.set(id, new Set());
  schedule();
}
let housekeeping: Promise<void> | undefined;
let ticking: Promise<void> | undefined;
let lastSweep = 0;
const manual = new Map<string, Set<string>>();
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
  if (live && !offline.has(id)) active.add(id);
  return id;
}
export function available(a: Account) {
  if (!active.has(owner(a))) return false;
  if (!ambiguous(a.platform)) return true;
  const live = [...known].filter(([id, bot]) => bot.platform === a.platform && active.has(id));
  return live.length === 1 || (a.platform === 'onebot' && live.every(([id]) => addressed.has(id)));
}
export function routingBlocked(a: Account) {
  return active.has(owner(a)) && !available(a);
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
    if (known.get(id)?.platform !== 'qq-bot') targets.clear();
    targets.add('*');
  } else if (!targets.has('*') || known.get(id)?.platform === 'qq-bot') targets.add(groupId);
  pending.set(id, targets);
  schedule();
}
export function observe(a: Account, event: string, groupId?: string, guild = false) {
  if (!controller) return;
  if (event === 'connection.ready') {
    connection(a, true);
    offline.delete(owner(a));
  }
  const first = !active.has(owner(a));
  const id = add(a, true);
  if (!id) return;
  const newGuild = a.platform === 'qq-bot' && guild && noteGuild(a);
  if (first || newGuild || event === 'connection.ready') enqueue(id);
  if (a.platform === 'qq-bot') {
    if (validId(groupId) && ['member.add','member.remove','member.update'].includes(event)) refreshGroup(a, groupId!);
    return;
  }
  if (first || event === 'connection.ready') return;
  if (event === 'private.friend.add' || event === 'private.friend.remove') requestDirectory(id, 'friends');
  else if (event === 'guild.join' || event === 'guild.exit') requestDirectory(id, 'groups');
  else if (['member.add', 'member.remove', 'member.update'].includes(event)) enqueue(id, validId(groupId) ? groupId : undefined);
}
export function refreshGroup(a: Account, groupId: string, explicit = false) {
  if (!controller || !available(a) || !validId(groupId)) return;
  const id = owner(a);
  if (a.platform === 'qq-bot') {
    if (!explicit && !memberDue(a, groupId)) return;
    if (explicit) {
      const requested = manual.get(id) ?? new Set<string>();
      requested.add(groupId);
      manual.set(id, requested);
    }
  }
  enqueue(id, groupId);
}
async function scan(signal: AbortSignal) {
  const seen = new Set(active);
  const found = await platform.discover().catch(() => undefined);
  if (!found) return;
  if (signal.aborted) return;
  reconcileAccounts(found);
  // A ready transition may follow a disconnect with no lifecycle event.
  for (const [id, a] of known) {
    if (!seen.has(id) && active.has(id) && !blocked(a)) enqueue(id);
  }
}
function blocked(a: Account) {
  return offline.has(owner(a)) || ((a.platform === 'qq-bot' || ambiguous(a.platform)) && !available(a));
}
export function reconcileAccounts(found: Awaited<ReturnType<typeof platform.discover>>) {
  // Do not reuse stale account routes when a previously reporting adapter disappears.
  for (const bot of found) if (ambiguous(bot.platform)) rosterPlatforms.add(bot.platform);
  const present=new Set(found.map(bot=>owner(account(bot))));
  for (const [id, bot] of known) {
    if (!rosterPlatforms.has(bot.platform)) continue;
    if(!present.has(id)) connection(bot,false);
    offline.add(id);
    active.delete(id);
    addressed.delete(id);
  }
  for (const bot of found) {
    const key = owner(account(bot));
    if (typeof bot.ready==='boolean') connection(account(bot),bot.ready);
    if (bot.ready) offline.delete(key);
    else if (bot.ready === false) {
      offline.add(key);
      active.delete(key);
    }
    const id = add(bot, bot.ready);
    if (id && bot.ready && bot.canRouteByBotId) addressed.add(id);
  }
}
export async function queueDue(signal: AbortSignal, now = Date.now()) {
  const [book, status] = await Promise.all([readPolicies(), states()]);
  if (signal.aborted) return;
  for (const [id, a] of known) {
    if (blocked(a)) continue;
    scheduleQQGroups(a, book, () => available(a) && !blocked(a), signal);
    const due = (['friends', 'groups'] as const).some((kind) => {
      if (!(kind === 'friends' ? friends : groups).has(a.platform)) return false;
      const p = policyFor({ ...a, kind }, book).effective;
      const s = status.get(key(a, kind))?.state;
      return p.enabled && (describe(s ?? { failures: 0, attempt: 0 }, p, { ...a, kind }).nextAt ?? Infinity) <= now;
    });
    if (due && !pending.has(id)) pending.set(id, new Set());
  }
  schedule();
}
export function wakeSync() {
  if (controller) tick(controller.signal);
}
function tick(signal: AbortSignal) {
  if (signal.aborted) return;
  if (!ticking)
    ticking = queueDue(signal)
      .catch(() => console.warn('[alemonjs-console] 同步排期读取失败'))
      .finally(() => {
        ticking = undefined;
      });
  if (!housekeeping && Date.now() - lastSweep >= 3600000) {
    lastSweep = Date.now();
    housekeeping = Promise.allSettled([pruneHistory(), pruneNotifications(), pruneReports(), pruneRequests(), pruneMessages()])
      .then((results) => {
        if (results[0].status === 'rejected') console.warn('[alemonjs-console] 同步记录清理失败');
        if (results[4].status === 'rejected') console.warn('[alemonjs-console] 消息统计清理失败');
        if (results[3].status === 'rejected') console.warn('[alemonjs-console] 申请清理失败');
        if (results[2].status === 'rejected') console.warn('[alemonjs-console] 报表清理失败');
        if (results[1].status === 'rejected') console.warn('[alemonjs-console] 通知记录清理失败');
      })
      .finally(() => {
        housekeeping = undefined;
      });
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
      if (blocked(a)) throw Error('无法确定账号');
    }
    const requested = manual.get(id);
    manual.delete(id);
    if (blocked(a)) continue;
    async function run(kind: Directory, groupId?: string, ordinary = false) {
      try {
        check();
        const result = await syncBatch(
          { ...a, groupId },
          kind,
          () => platform.fetchList(a, kind, groupId, check, ordinary),
          check
        );
        if (a.platform === 'qq-bot' && groupId) memberResult(a, groupId);
        return result;
      } catch (error) {
        if (signal.aborted) return;
        if (a.platform === 'qq-bot' && groupId) memberResult(a, groupId, failureReason(error));
        else console.warn('[alemonjs-console]', a.platform, a.platform === 'qq-bot' ? '频道列表' : kind, failureReason(error), '保留上次数据');
      }
    }
    const forced = targets.delete('*');
    const friendEvent = forceFriend.delete(id);
    const groupEvent = forceGroup.delete(id);
    const ready = async (kind: 'friends' | 'groups', event: boolean) => {
      const s = await getContactSyncStatus({ ...a, kind });
      return s.enabled && ((s.nextAt ?? Infinity) <= Date.now() || (event && !s.failures));
    };
    if (friends.has(a.platform) && (await ready('friends', forced || friendEvent))) await run('friends');
    if (!groups.has(a.platform) || signal.aborted) continue;
    const groupStatus = await getContactSyncStatus({ ...a, kind: 'groups' });
    if (a.platform === 'qq-bot') {
      // Guild discovery, ordinary group metadata and member refreshes are independent.
      if ((groupStatus.nextAt ?? Infinity) <= Date.now()) await run('groups');
      if (!targets.size || signal.aborted) continue;
      const { sets, rooms } = await sql();
      for (const groupId of targets) {
        if (signal.aborted || blocked(a)) break;
        if (!requested?.has(groupId)) {
          if (!groupStatus.directoryEnabled || !memberDue(a, groupId)) continue;
          // Never enumerate a new group's members just because someone joined.
          if (!await sets.findByPk(key(a,'members',groupId),{attributes:['id']})) continue;
        }
        const room = await rooms.findByPk(hash(a.platform,a.botId,groupId),{attributes:['id']});
        await run('members', groupId, !!room);
        if (targets.size > 1) await delay(250, undefined, { signal }).catch(() => {});
      }
      continue;
    }
    if (!groupStatus.enabled) continue;
    const due = (groupStatus.nextAt ?? Infinity) <= Date.now();
    if (due || ((forced || groupEvent) && !groupStatus.failures)) {
      const result = await run('groups');
      if (!result) continue;
      // A receipt probes membership only. Keep independent, explicitly queued
      // member refreshes, but never fan a failed broadcast out to every group.
      if (due || forced) {
        targets.clear();
        for (const groupId of result.groupIds) targets.add(groupId);
      }
    } else {
      if (!targets.size) continue;
      const previous = await read(a, 'groups');
      if ([...targets].some((g) => !previous.items.some((r) => r.id === g))) {
        const refreshed = groupStatus.failures ? undefined : await run('groups');
        const valid = new Set(refreshed?.groupIds ?? previous.items.map((row) => row.id));
        for (const g of targets) if (!valid.has(g)) targets.delete(g);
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
  for (const { scope, state } of (await states()).values()) if (state.failures) add(scope, false);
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
      scanning = scan(signal)
        .catch(() => console.warn('[alemonjs-console] 账号探测失败'))
        .finally(() => {
          if (!probe) tick(signal);
          scanning = undefined;
        });
  };
  poll();
  // Adapters can finish connecting after the plugin is ready, even without a ready event.
  retry = setInterval(() => poll(true), 30000).unref();
  polling = setInterval(() => tick(signal), 5000).unref();
}
export async function stopWorker() {
  forgetConnections();
  controller?.abort();
  controller = undefined;
  clearTimeout(next);
  next = undefined;
  clearInterval(polling);
  clearInterval(retry);
  await Promise.allSettled([running, scanning, ticking, housekeeping]);
  await stopQQGroups();
  lastSweep = 0;
  forceFriend.clear();
  forceGroup.clear();
  lastProbe.clear();
  pending.clear();
  manual.clear();
  resetQQSync();
  known.clear();
  active.clear();
  rosterPlatforms.clear();
  offline.clear();
  addressed.clear();
}
