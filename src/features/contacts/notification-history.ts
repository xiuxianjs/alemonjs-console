import { collectStatistics, type PeriodOptions } from './notification-statistics.js';
import { Op } from 'sequelize';
import { check } from 'alemonjs/panel';
import { sql, write } from '../../infrastructure/sql.js';
import { key, validId, hash } from '../../infrastructure/storage.js';
import { get, put } from './settings.js';
import { scope } from './policy.js';
import type { ListScope } from './audience.js';
import {
  decodeNotification,
  notificationSources,
  protectedNotificationIds,
  sendNotification,
  type NotificationRecord,
  type NotificationAttempt,
  type Submit
} from './notifications.js';

type Cursor = { createdAt: number; id: string };
export type NotificationFilter = ListScope &
  PeriodOptions & {
    allSources?: boolean;
    sourcePlatform?: string;
    sourceBotId?: string;
    senderPlatform?: string;
    senderBotId?: string;
    type?: NotificationRecord['type'];
    state?: NotificationRecord['state'];
    from?: number;
    until?: number;
  };
export type NotificationPage = NotificationFilter & { offset?: number; limit?: number };
export type NotificationExport = NotificationFilter & { cursor?: Cursor; limit?: number };
export type NotificationBatch = ListScope & { items: (ListScope & { id: string; revision: number })[]; confirm: boolean };
export type NotificationRetention = ListScope & { revision: number; days: number; confirm: boolean };
const dir = (q: ListScope) => key(q, q.kind);
const retentionKey = hash('sync-notification-retention');
const policies = () => get<Record<string, { revision: number; days: number }>>(retentionKey, {});
export async function getContactSyncNotificationRetention(q: ListScope) {
  return (await policies())[dir(scope(q))] ?? { revision: 0, days: 0 };
}
export function setContactSyncNotificationRetention(q: NotificationRetention, authorize: () => void) {
  return write(async () => {
    const id = dir(scope(q)),
      book = await policies();
    check(q.confirm === true && Number.isInteger(q.days) && q.days >= 0 && q.days <= 3650, '请确认保留天数，允许 0 至 3650 天');
    check((book[id]?.revision ?? 0) === q.revision, '保留策略已变化，请刷新', 409);
    book[id] = { days: q.days, revision: q.revision + 1 };
    authorize();
    await (
      await sql()
    ).db.transaction(async (tx) => {
      await put(retentionKey, book, tx);
      authorize();
    });
    return book[id];
  });
}
export async function pruneNotifications(now = Date.now()) {
  let deleted = 0;
  for (const [directory, policy] of Object.entries(await policies())) {
    if (!policy.days) continue;
    let after = '';
    for (;;) {
      const batch = await write(async () => {
        const current = (await policies())[directory];
        if (current?.revision !== policy.revision) return 0;
        const guard = await protectedNotificationIds(directory);
        const { notificationJobs } = await sql();
        const where = {
          directory,
          state: { [Op.in]: ['confirmed', 'failed', 'cancelled'] },
          createdAt: { [Op.lt]: now - policy.days * 86400000 }
        };
        const rows = await notificationJobs.findAll({
          attributes: ['id', 'payload'],
          where: { ...where, id: { [Op.gt]: after } },
          order: [['id', 'ASC']],
          limit: 100
        });
        if (!rows.length) return 0;
        after = String(rows.at(-1)!.get('id'));
        const ids = rows
          .filter(
            (row) => !guard.has(String(row.get('id'))) && JSON.parse(String(row.get('payload'))).updatedAt < now - policy.days * 86400000
          )
          .map((row) => String(row.get('id')));
        if (ids.length) deleted += await notificationJobs.destroy({ where: { ...where, id: { [Op.in]: ids } } });
        return rows.length;
      });
      if (batch < 100) break;
    }
  }
  return deleted;
}
const match = (q: NotificationFilter, a: NotificationAttempt) =>
  (!q.senderPlatform || q.senderPlatform === a.platform) && (!q.senderBotId || q.senderBotId === a.botId);
const time = (v: number) => Number.isSafeInteger(v) && v >= 0 && v <= 8640000000000000;
async function* matching(q: NotificationFilter, cursor?: Cursor) {
  const src = scope(q);
  check(q.allSources === undefined || typeof q.allSources === 'boolean', '来源范围无效');
  for (const field of [q.sourcePlatform, q.sourceBotId, q.senderPlatform, q.senderBotId])
    check(field === undefined || validId(field), '平台或机器人 ID 无效');
  check(q.type === undefined || ['alert', 'recovery', 'test'].includes(q.type), '通知类型无效');
  check(q.state === undefined || ['pending', 'confirmed', 'failed', 'unconfirmed', 'cancelled'].includes(q.state), '通知状态无效');
  const { from = 0, until = 8640000000000000 } = q;
  check(time(from) && time(until) && until > from, '请选择有效的起止时间');
  check(cursor === undefined || (cursor && time(cursor.createdAt) && validId(cursor.id)), '导出位置无效');
  const sources = (q.allSources ? await notificationSources() : [src]).filter(
    (x) => x.kind === src.kind && (!q.sourcePlatform || x.platform === q.sourcePlatform) && (!q.sourceBotId || x.botId === q.sourceBotId)
  );
  if (!sources.length) return;
  const { notificationJobs } = await sql();
  let before = cursor;
  for (;;) {
    const rows = await notificationJobs.findAll({
      attributes: ['payload'],
      where: {
        directory: { [Op.in]: sources.map(dir) },
        createdAt: { [Op.gte]: from, [Op.lt]: until },
        ...(q.state ? { state: q.state } : {}),
        ...(before
          ? { [Op.or]: [{ createdAt: { [Op.lt]: before.createdAt } }, { createdAt: before.createdAt, id: { [Op.lt]: before.id } }] }
          : {})
      },
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC']
      ],
      limit: 200
    });
    for (const row of rows) {
      const r = decodeNotification(String(row.get('payload')));
      before = { createdAt: r.createdAt, id: r.id };
      if ((!q.type || q.type === r.type) && r.attempts.some((a: NotificationAttempt) => match(q, a))) yield r;
    }
    if (rows.length < 200) return;
  }
}
export async function listContactSyncNotifications(q: NotificationPage) {
  const { offset = 0, limit = 20 } = q;
  check(Number.isSafeInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit >= 1 && limit <= 100, '分页参数无效');
  const items: NotificationRecord[] = [];
  const stats = { total: 0, confirmed: 0, failed: 0, unconfirmed: 0, pending: 0, cancelled: 0, switches: 0, retries: 0, attempts: 0 };
  const analytics = collectStatistics(q);
  for await (const r of matching(q)) {
    if (stats.total >= offset && items.length < limit) items.push(r);
    stats.total++;
    stats[r.state]++;
    if (r.retryOf) stats.retries++;
    analytics.add(r, (a) => match(q, a));
  }
  const metrics = analytics.result();
  stats.attempts = metrics.delivery.attempts;
  stats.switches = metrics.delivery.switches;
  const completed = stats.confirmed + stats.failed;
  return {
    total: stats.total,
    items,
    statistics: { ...stats, successRate: completed ? stats.confirmed / completed : null, ...metrics }
  };
}
export type NotificationResults = Awaited<ReturnType<typeof listContactSyncNotifications>>;
export const getContactSyncNotificationStats = async (q: NotificationFilter) =>
  (await listContactSyncNotifications({ ...q, limit: 1, offset: 0 })).statistics;
function csv(fields: unknown[]) {
  return (
    fields
      .map((x) => {
        const s = String(x ?? '');
        return '"' + (/^[\s\x00-\x1f]*[=+@-]|^\d{15,}$/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"';
      })
      .join(',') + '\r\n'
  );
}
export async function exportContactSyncNotifications(q: NotificationExport) {
  const limit = q.limit ?? 50;
  check(Number.isInteger(limit) && limit >= 1 && limit <= 100, '导出每页 1 至 100 条');
  let content = q.cursor
    ? ''
    : '\uFEFF' +
      csv([
        '通知编号',
        '创建时间 UTC',
        '来源平台',
        '来源机器人',
        '目录',
        '类型',
        '最终结果',
        '触发方式',
        '重试自',
        '后续重试',
        '尝试序号',
        '账号角色',
        '发送平台',
        '发送机器人',
        '目标类型',
        '目标 ID',
        '开始时间 UTC',
        '结束时间 UTC',
        '结果',
        '原因',
        '推送编号'
      ]);
  let count = 0,
    last: Cursor | undefined;
  for await (const r of matching(q, q.cursor)) {
    if (count >= limit || Buffer.byteLength(content) > 512 * 1024) return { content, count, next: last };
    for (const [i, a] of r.attempts.entries()) {
      if (!match(q, a)) continue;
      content += csv([
        r.id,
        new Date(r.createdAt).toISOString(),
        r.source.platform,
        r.source.botId,
        r.source.kind,
        r.type,
        r.state,
        r.trigger,
        r.retryOf,
        r.retriedBy,
        i + 1,
        a.role ? '备用 ' + a.role : '主账号',
        a.platform,
        a.botId,
        a.scope,
        a.id,
        new Date(a.startedAt).toISOString(),
        a.endedAt ? new Date(a.endedAt).toISOString() : '',
        a.result,
        a.reason,
        a.requestId
      ]);
    }
    count++;
    last = { createdAt: r.createdAt, id: r.id };
  }
  return { content, count, next: undefined };
}
export async function retryContactSyncNotifications(q: NotificationBatch, submit: Submit, authorize: () => void, app?: string) {
  const a = scope(q);
  check(q.confirm === true && Array.isArray(q.items) && q.items.length > 0 && q.items.length <= 50, '请确认 1 至 50 条失败通知');
  const ids = new Set<string>();
  for (const row of q.items) {
    check(
      scope(row).kind === a.kind && validId(row.id) && Number.isSafeInteger(row.revision) && !ids.has(row.id),
      '通知范围、版本或编号无效'
    );
    ids.add(row.id);
  }
  const results: { id: string; retryId?: string; reason?: string }[] = [];
  for (const row of q.items) {
    authorize();
    try {
      const retry = await sendNotification(
        { ...scope(row), id: row.id, revision: row.revision, confirm: true },
        submit,
        authorize,
        app,
        true
      );
      results.push({ id: row.id, retryId: retry.id });
    } catch {
      authorize();
      results.push({ id: row.id, reason: '未加入队列，请核对通知状态、权限和配置版本' });
    }
  }
  return results;
}
