import { socialTarget, socialCapabilities, socialPlatforms } from 'alemonjs';
import { check } from 'alemonjs/panel';
import { hash, key, validId, account, type Account } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { config } from '../../app/config.js';
import { get, put } from './settings.js';
import { scope, getContactSyncStatus } from './policy.js';
import type { ListScope } from './audience.js';
import type { PushInput, PushRecord } from './push.js';

import { platform } from '../../infrastructure/platform.js';
export type NotificationEndpoint = { scope: 'user' | 'group' | 'channel' | 'direct'; id: string; guildId?: string; topic?: string };
export type AlertBackup = Account & NotificationEndpoint;
export type AlertTarget = NotificationEndpoint & { sender?: Account; backups?: AlertBackup[] };
export type SyncNotifications = {
  revision: number;
  enabled: boolean;
  targets: AlertTarget[];
  intervalSeconds: number;
  suppressDuplicates: boolean;
  notifyRecovery: boolean;
};
export type NotificationChange = ListScope & SyncNotifications & { confirm: boolean };
type Receipt = {
  incident: number;
  sentAt?: number;
  finished?: boolean;
  retryAt?: number;
  retryRecovery?: boolean;
  sequence: number;
  lastRoute?: string;
  latest?: string;
  pending?: { id: string; recovery: boolean; text: string; index?: number };
};
type Rule = { source: ListScope; settings: SyncNotifications; app?: string; receipts: Record<string, Receipt> };
const bookId = hash('sync-notifications-v1');
const read = () => get<Record<string, Rule>>(bookId, {});
const defaults = (): SyncNotifications => ({
  revision: 0,
  enabled: false,
  targets: [],
  intervalSeconds: 1800,
  suppressDuplicates: true,
  notifyRecovery: true
});
export const permittedCaller = (app?: string) => !app || !!(config().pushers?.includes(app) && config().moderators?.includes(app));
const permitted = (r: Rule) => permittedCaller(r.app);
const directory = (s: ListScope) => key(s, s.kind);
const endpointKey = (t: NotificationEndpoint) => hash(t.scope, t.id, t.guildId, t.topic);
// Preserve existing SQL receipt keys for rules sent by the source robot.
const targetKey = (t: AlertTarget) => (t.sender ? hash(t.sender.platform, t.sender.botId, endpointKey(t)) : endpointKey(t));
const routeKey = (b: AlertBackup) => hash(b.platform, b.botId, endpointKey(b));
export function routes(a: Account, t: AlertTarget): AlertBackup[] {
  const { sender, backups, ...to } = t;
  return [{ ...account(sender ?? a), ...to }, ...(backups ?? [])];
}
function capabilities(name: string) {
  const c = socialCapabilities(name);
  return {
    user: c.sendUser,
    direct: c.sendUser && name === 'qq-bot',
    group: c.sendGroup && !['discord', 'kook', 'heybox'].includes(name),
    channel: !!c.channels || name === 'heybox'
  };
}
export async function listContactSyncSenders(q: ListScope) {
  scope(q);
  const bots = (await platform.social({ op: 'bots', refresh: true })) as { Platform: string; BotId: string; state: string; routingBlocked?: boolean }[];
  return [...new Set(socialPlatforms)].map((name) => ({
    platform: name,
    capabilities: capabilities(name),
    bots: bots.filter((b) => b.Platform === name && !b.routingBlocked).map((b) => ({ botId: String(b.BotId), state: b.state }))
  }));
}
export async function getContactSyncNotifications(q: ListScope) {
  const a = scope(q);
  return { settings: (await read())[directory(a)]?.settings ?? defaults(), capabilities: capabilities(a.platform) };
}
function endpoint(sender: Account, t: NotificationEndpoint) {
  check(
    socialPlatforms.includes(sender.platform) && t && ['user', 'group', 'channel', 'direct'].includes(t.scope) && validId(t.id),
    '发送平台或提醒对象无效'
  );
  const to = { scope: t.scope, id: t.id, guildId: t.guildId, topic: t.topic };
  socialTarget(sender.platform, sender.botId, to);
  return to;
}
export function validateTargets(a: Account, list: AlertTarget[], enabled: boolean) {
  check(Array.isArray(list) && list.length <= 50 && (!enabled || list.length > 0), '启用时需要 1 至 50 个提醒对象');
  const seen = new Set<string>();
  const targets = list.map((t): AlertTarget => {
    const sender = account(t?.sender === undefined ? a : t.sender);
    const primary: AlertTarget = endpoint(sender, t);
    if (sender.platform !== a.platform || sender.botId !== a.botId) primary.sender = sender;
    if (t.backups !== undefined) {
      check(Array.isArray(t.backups) && t.backups.length <= 5, '每个对象最多 5 个备用账号');
      if (t.backups.length)
        primary.backups = t.backups.map((b) => {
          const bot = account(b);
          return { ...bot, ...endpoint(bot, b) };
        });
    }
    const senders = new Set<string>(),
      destinations = new Set<string>();
    for (const b of routes(a, primary)) {
      const bot = hash(b.platform, b.botId);
      check(!senders.has(bot), '同一提醒对象不能重复配置发送账号');
      senders.add(bot);
      const dst = hash(b.platform, endpointKey(b));
      check(!seen.has(dst), '提醒对象重复');
      destinations.add(dst);
    }
    for (const dst of destinations) seen.add(dst);
    return primary;
  });
  return targets;
}
export async function setContactSyncNotifications(q: NotificationChange, authorize: () => void, app?: string) {
  const a = scope(q),
    id = directory(a);
  const { enabled, intervalSeconds, suppressDuplicates, notifyRecovery } = q;
  check(
    q.confirm === true && [enabled, suppressDuplicates, notifyRecovery].every((x) => typeof x === 'boolean'),
    '请确认提醒开关和通知方式'
  );
  check(Number.isInteger(intervalSeconds) && intervalSeconds >= 60 && intervalSeconds <= 86400, '提醒间隔为 60 至 86400 秒');
  const targets = validateTargets(a, q.targets, enabled);
  return write(async () => {
    const book = await read(),
      old = book[id];
    check(q.revision === (old?.settings.revision ?? 0), '提醒配置已变化，请刷新', 409);
    const settings = { revision: q.revision + 1, enabled, targets, intervalSeconds, suppressDuplicates, notifyRecovery };
    const receipts: Rule['receipts'] = {};
    for (const t of targets) {
      const k = targetKey(t),
        previous = old?.receipts[k];
      if (enabled && previous) {
        const before = old.settings.targets.find((x) => targetKey(x) === k)!;
        if (hash(routes(a, before).map(routeKey)) !== hash(routes(a, t).map(routeKey))) {
          check(!previous.pending, '该对象仍有在途通知，请稍后修改备用账号或先停用通知', 409);
          delete previous.retryAt;
        }
        receipts[k] = previous;
      }
    }
    book[id] = { source: a, settings, app, receipts };
    authorize();
    await (
      await sql()
    ).db.transaction(async (tx) => {
      await put(bookId, book, tx);
      authorize();
    });
    return settings;
  });
}
export type NoticeRef = { directory: string; target: string; incident: number; recovery: boolean; job?: string; report?: string };
export type NotificationAttempt = AlertBackup & {
  role: number;
  requestId: string;
  startedAt: number;
  endedAt?: number;
  result: 'waiting' | 'sending' | 'confirmed' | 'failed' | 'unconfirmed' | 'cancelled';
  reason?: string;
};
export type NotificationRecord = {
  id: string;
  source: ListScope;
  revision: number;
  createdAt: number;
  updatedAt: number;
  type: 'alert' | 'recovery' | 'test';
  state: 'pending' | 'confirmed' | 'failed' | 'unconfirmed' | 'cancelled';
  attempts: NotificationAttempt[];
  retryOf?: string;
  trigger: 'automatic' | 'test' | 'manual';
  retriedBy?: string;
};
export type NotificationQuery = ListScope & { id: string };

export type TestNotification = ListScope & { revision: number; targetIndex: number; requestId: string; confirm: boolean };
export type RetryNotification = NotificationQuery & { revision: number; confirm: boolean };
type Job = NotificationRecord & {
  ref: NoticeRef;
  order: AlertBackup[];
  text: string;
  app?: string;
  ruleApp?: string;
  path: string;
  index: number;
};
const publicRecord = (j: Job): NotificationRecord => {
  const { ref, order, text, app, ruleApp, path, index, ...record } = j;
  return record;
};
export const decodeNotification = (payload: string) => publicRecord(JSON.parse(payload));
async function loadJob(id: string): Promise<Job | undefined> {
  const row = await (await sql()).notificationJobs.findByPk(id);
  return row ? JSON.parse(String(row.get('payload'))) : undefined;
}
async function saveJob(j: Job, transaction?: import('sequelize').Transaction) {
  await (
    await sql()
  ).notificationJobs.upsert(
    { id: j.id, directory: j.ref.directory, createdAt: j.createdAt, state: j.state, payload: JSON.stringify(j) },
    { transaction }
  );
}
async function lookup(q: NotificationQuery) {
  const d = directory(scope(q));
  check(validId(q.id), '通知编号无效');
  const job = await loadJob(q.id);
  check(job && job.ref.directory === d, '找不到该目录的通知', 404);
  return job;
}
export async function getContactSyncNotification(q: NotificationQuery) {
  return publicRecord(await lookup(q));
}
export async function notificationSources() {
  return Object.values(await read()).map((r) => r.source);
}
export async function protectedNotificationIds(d: string) {
  const r = (await read())[d];
  if (!r) return new Set<string>();
  const status = await getContactSyncStatus(r.source);
  return new Set(
    Object.values(r.receipts).flatMap((x) =>
      x.latest &&
      !x.finished &&
      x.incident === incident(status) &&
      (x.pending || status.alert || (!status.failures && x.sentAt && r.settings.notifyRecovery))
        ? [x.latest]
        : []
    )
  );
}
type Status = Awaited<ReturnType<typeof getContactSyncStatus>>;
const incident = (s: Status) => s.incidentAt ?? s.alertedAt ?? s.lastFailureAt;
function eligible(r: Rule, s: Status, n: NoticeRef) {
  return (
    permitted(r) &&
    r.settings.enabled &&
    incident(s) === n.incident &&
    (n.recovery ? !s.failures && !!s.recoveredAt && r.settings.notifyRecovery : s.enabled && s.alert)
  );
}
const findTarget = (r: Rule, k: string) => r.settings.targets.find((x) => targetKey(x) === k);
const signature = (r: Rule, t: AlertTarget) => hash(routes(r.source, t).map(routeKey));
function attempt(r: Rule, t: AlertTarget, b: AlertBackup, requestId: string): NotificationAttempt {
  return {
    ...b,
    role: routes(r.source, t).findIndex((x) => routeKey(x) === routeKey(b)),
    requestId,
    startedAt: Date.now(),
    result: 'waiting'
  };
}
function build(r: Rule, t: AlertTarget, id: string, type: Job['type'], text: string, app?: string, previous?: Job): Job {
  const k = targetKey(t),
    receipt = r.receipts[k],
    test = type === 'test',
    now = Date.now();
  const order = routes(r.source, t);
  if (type === 'recovery' && receipt?.lastRoute) {
    const i = order.findIndex((b) => routeKey(b) === receipt.lastRoute);
    if (i > 0) order.unshift(...order.splice(i, 1));
  }
  const legacy = !test && !previous ? receipt?.pending : undefined;
  const index = legacy?.index ?? 0;
  const ref = { directory: directory(r.source), target: k, incident: test ? 0 : receipt.incident, recovery: type === 'recovery', job: id };
  const first = attempt(r, t, order[index], legacy?.id ?? 'sync-' + id);
  if (!test) {
    receipt.latest = id;
    receipt.pending = { id: first.requestId, text, recovery: ref.recovery, index };
    delete receipt.retryAt;
  }
  return {
    id,
    ref,
    app,
    ruleApp: r.app,
    order,
    path: signature(r, t),
    index,
    text,
    source: r.source,
    createdAt: now,
    updatedAt: now,
    attempts: [first],
    type,
    state: 'pending',
    revision: r.settings.revision,
    trigger: previous ? 'manual' : test ? 'test' : 'automatic',
    retryOf: previous?.id
  };
}
async function allowed(j: Job, r?: Rule) {
  if (!r || !permitted(r) || r.app !== j.ruleApp || !permittedCaller(j.app)) return false;
  const target = findTarget(r, j.ref.target);
  if (!target || signature(r, target) !== j.path) return false;
  if (j.type === 'test') return r.settings.revision === j.revision;
  return r.receipts[j.ref.target]?.latest === j.id && eligible(r, await getContactSyncStatus(r.source), j.ref);
}
export async function noticeAllowed(n: NoticeRef, requestId: string) {
  const r = (await read())[n.directory];
  if (!n.job) return !!r && r.receipts[n.target]?.pending?.id === requestId && eligible(r, await getContactSyncStatus(r.source), n);
  const j = await loadJob(n.job);
  return !!j && j.state === 'pending' && j.attempts.at(-1)?.requestId === requestId && allowed(j, r);
}
export type Submit = (input: PushInput, n: NoticeRef) => Promise<PushRecord | null>;
// The saved request ID is reused when the push is queued or the process restarts.
async function deliverJob(id: string, submit: Submit, now: number) {
  for (;;) {
    const j = await loadJob(id);
    if (!j || j.state !== 'pending') return;
    const to = j.order[j.index],
      requestId = j.attempts.at(-1)!.requestId;
    const { platform, botId, ...target } = to;
    const record = await submit(
      { platform, botId, requestId, targets: [target], blocks: [{ type: 'text', text: j.text }], confirm: true },
      j.ref
    );
    const item = record?.items[0];
    const advance = await write(async () => {
      const job = await loadJob(id);
      if (!job || job.state !== 'pending' || job.attempts.at(-1)?.requestId !== requestId) return;
      const entry = job.attempts.at(-1)!;
      const book = await read(),
        r = book[job.ref.directory];
      const valid = await allowed(job, r);
      const queued = item?.state === 'waiting' || item?.state === 'sending';
      if (queued && (valid || item.state === 'sending')) {
        if (entry.result !== item.state) {
          entry.result = item.state;
          job.updatedAt = Date.now();
          await saveJob(job);
        }
        return;
      }
      job.updatedAt = Date.now();
      entry.endedAt = job.updatedAt;
      entry.result = queued ? 'cancelled' : item?.state === 'failed' && item.confirmed ? 'unconfirmed' : item?.state ?? 'failed';
      if (entry.result !== 'confirmed')
        entry.reason = queued ? '通知已失效' : item?.error || (!record ? '消息校验或创建推送失败' : '发送未完成');
      const receipt = job.type !== 'test' && r?.receipts[job.ref.target]?.latest === id ? r.receipts[job.ref.target] : undefined;
      const next = valid && entry.result === 'failed' && job.index + 1 < job.order.length;
      if (next) {
        job.index++;
        const a = attempt(r, findTarget(r, job.ref.target)!, job.order[job.index], 'sync-' + hash(requestId, job.index));
        job.attempts.push(a);
        if (receipt) receipt.pending = { id: a.requestId, text: job.text, recovery: job.ref.recovery, index: job.index };
      } else {
        job.state =
          entry.result === 'waiting' || entry.result === 'sending' || (entry.result === 'failed' && !valid) ? 'cancelled' : entry.result;
        if (receipt) {
          delete receipt.pending;
          receipt.retryRecovery = job.ref.recovery;
          if (job.state === 'confirmed') {
            if (job.ref.recovery) receipt.finished = true;
            else {
              receipt.sentAt = Math.max(now, job.updatedAt);
              receipt.lastRoute = routeKey(to);
            }
          } else if (job.state === 'failed') receipt.retryAt = now + r.settings.intervalSeconds * 1000;
          else if (!receipt.sentAt || job.ref.recovery) receipt.finished = true;
          else receipt.retryAt = Number.MAX_SAFE_INTEGER;
        }
      }
      await (
        await sql()
      ).db.transaction(async (tx) => {
        await saveJob(job, tx);
        if (receipt) await put(bookId, book, tx);
      });
      return next;
    });
    if (!advance) return;
  }
}
const activeJobs = new Map<string, Promise<void>>();
function run(id: string, submit: Submit, now = Date.now()) {
  const running = activeJobs.get(id);
  if (running) return running;
  const task = deliverJob(id, submit, now).finally(() => activeJobs.delete(id));
  activeJobs.set(id, task);
  return task;
}
export async function sendNotification(
  q: TestNotification | RetryNotification,
  submit: Submit,
  authorize: () => void,
  app?: string,
  defer = false
) {
  const src = scope(q),
    d = directory(src);
  const id = await write(async () => {
    const book = await read(),
      r = book[d];
    check(q.confirm === true && r && q.revision === r.settings.revision && permitted(r), '请确认发送并重新核对通知配置', 409);
    let job: Job, old: Job | undefined;
    if ('id' in q) {
      old = await lookup(q);
      check(old.state === 'failed' && !old.retriedBy && (await allowed(old, r)), '仅可重试仍有效且未重试的明确失败记录', 409);
      const t = findTarget(r, old.ref.target)!;
      check(!r.receipts[old.ref.target]?.pending || old.type === 'test', '已有在途提醒', 409);
      job = build(r, t, hash('retry', old.id), old.type, old.text, app, old);
      old.retriedBy = job.id;
    } else {
      check(
        Number.isInteger(q.targetIndex) && r.settings.targets[q.targetIndex] && validId(q.requestId),
        '请选择已保存的提醒对象并提供请求编号'
      );
      const t = r.settings.targets[q.targetIndex];
      const id = hash('test', d, app ?? null, q.requestId);
      const existing = await loadJob(id);
      if (existing) {
        check(existing.revision === q.revision && existing.ref.target === targetKey(t), '测试编号已用于其他对象', 409);
        return existing.id;
      }
      job = build(
        r,
        t,
        id,
        'test',
        '【同步通知测试】' +
          src.platform +
          ' / ' +
          src.botId +
          ' · ' +
          (src.kind === 'friends' ? '好友' : src.platform === 'qq-bot' ? '频道列表' : '群聊') +
          '名单。仅测试发送通道，未发生实际告警。',
        app
      );
    }
    authorize();
    await (
      await sql()
    ).db.transaction(async (tx) => {
      if (old) await saveJob(old, tx);
      await saveJob(job, tx);
      if (job.type !== 'test') await put(bookId, book, tx);
      authorize();
    });
    return job.id;
  });
  if (!defer) await run(id, submit);
  return getContactSyncNotification({ ...src, id });
}
async function schedule(id: string, k: string, now: number) {
  return write(async () => {
    const book = await read(),
      r = book[id];
    if (!r?.settings.enabled || !permitted(r)) return;
    const t = findTarget(r, k);
    if (!t) return;
    const a = r.source,
      p = r.settings,
      s = await getContactSyncStatus(a),
      start = incident(s);
    if (!start) return;
    let receipt = r.receipts[k];
    if (!receipt || receipt.incident !== start) receipt = { incident: start, sequence: 0 };
    if (receipt.finished || (receipt.pending && receipt.latest)) return;
    if ((receipt.retryAt ?? 0) > now && (receipt.retryRecovery || s.failures || !receipt.sentAt)) return;
    const recovery = receipt.pending?.recovery ?? !s.failures;
    if (!receipt.pending) {
      if (recovery ? !receipt.sentAt || !p.notifyRecovery || !s.recoveredAt : !s.enabled || !s.alert) return;
      if (!recovery && receipt.sentAt && (p.suppressDuplicates || now - receipt.sentAt < p.intervalSeconds * 1000)) return;
    }
    const text =
      receipt.pending?.text ??
      (recovery ? '【同步恢复】' : '【同步异常】') +
        a.platform +
        ' / ' +
        a.botId +
        ' · ' +
        (a.kind === 'friends' ? '好友' : a.platform === 'qq-bot' ? '频道列表' : '群聊') +
        '名单\n' +
        (recovery ? '已恢复正常同步。' : '连续失败 ' + s.failures + ' 次。' + (s.lastError ?? '请检查机器人连接。'));
    const previous = receipt.latest ? await loadJob(receipt.latest) : undefined;
    const retry = previous?.state === 'failed' && previous.ref.recovery === recovery ? previous : undefined;
    r.receipts[k] = receipt;
    const job = build(r, t, hash(id, k, start, p.revision, receipt.sequence++), recovery ? 'recovery' : 'alert', text);
    if (retry) {
      job.retryOf = retry.id;
      retry.retriedBy = job.id;
    }
    await (
      await sql()
    ).db.transaction(async (tx) => {
      if (retry) await saveJob(retry, tx);
      await saveJob(job, tx);
      await put(bookId, book, tx);
    });
    return job.id;
  });
}
export async function dispatchNotifications(submit: Submit, now = Date.now()) {
  const pending = await (await sql()).notificationJobs.findAll({ where: { state: 'pending' }, attributes: ['id'] });
  const send = async (id: string) => {
    try {
      await run(id, submit, now);
    } catch {
      console.warn('[alemonjs-console] 通知暂未完成，等待重新核对推送记录', id);
    }
  };
  for (const row of pending) await send(String(row.get('id')));
  const book = await read();
  for (const [id, r] of Object.entries(book)) {
    if (!r.settings.enabled || !permitted(r)) continue;
    const s = await getContactSyncStatus(r.source);
    if (
      !s.alert &&
      !Object.values(r.receipts).some((x) => x.pending || (!x.finished && x.sentAt && r.settings.notifyRecovery && !s.failures))
    )
      continue;
    for (const t of r.settings.targets) {
      const job = await schedule(id, targetKey(t), now);
      if (job) await send(job);
    }
  }
}
