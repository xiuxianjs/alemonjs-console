import { check } from 'alemonjs/panel';
import { Op } from 'sequelize';
import { hash, key, validId } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { get, put } from './settings.js';
import { scope } from './policy.js';
import type { ListScope } from './audience.js';
import {
  permittedCaller,
  validateTargets,
  routes,
  type AlertTarget,
  type NotificationAttempt,
  type Submit,
  type NoticeRef
} from './notifications.js';
import { getContactSyncNotificationStats } from './notification-history.js';
import type { NotificationPeriod } from './notification-statistics.js';
import { notificationReportTables, type NotificationStatistics } from './notification-report.js';
import type { ReportTable } from './sheets.js';

export const sections = ['overview', 'trend', 'failures', 'platforms', 'bots', 'switches'] as const;
export type ReportSection = (typeof sections)[number];
export type ScheduleQuery = ListScope & { period: NotificationPeriod };
export type ReportSchedule = ScheduleQuery & {
  revision: number;
  enabled: boolean;
  timeZone: string;
  time: string;
  weekday: number;
  monthDay: number;
  sections: ReportSection[];
  targets: AlertTarget[];
  retries: number;
  retrySeconds: number;
  allSources: boolean;
  nextAt?: number;
};
export type ScheduleChange = ReportSchedule & { confirm: boolean };
export type ReportQuery = ListScope & { id: string };
export type ReportList = ListScope & { period?: NotificationPeriod; limit?: number; offset?: number };
export type ReportRetry = ReportQuery & { revision: number; confirm: boolean; targetIndex?: number };
type Rule = { plan: ReportSchedule; app?: string };
const store = hash('contact-report-plans-v1');
const rules = () => get<Record<string, Rule>>(store, {});
const dir = (a: ListScope) => key(a, a.kind);
function planKey(a: ScheduleQuery) {
  check(['day', 'week', 'month'].includes(a.period), '请选择日报、周报或月报');
  return hash(dir(scope(a)), a.period);
}
const day = 86400000;
// UTC values below represent wall-clock labels until converted through the zone.
export function reportWindow(p: Pick<ReportSchedule, 'timeZone' | 'period' | 'time' | 'weekday' | 'monthDay'>, now: number) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: p.timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23'
  });
  const local = (instant: number) => {
    const values = Object.fromEntries(fmt.formatToParts(instant).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute);
  };
  // First occurrence of a repeated minute. A missing minute moves to the end of the DST gap.
  const instant = (label: number) => {
    const guesses = [-day, day].map((delta) => label + (label + delta - local(label + delta))).sort((a, b) => a - b);
    for (const g of guesses) if (local(g) === label) return g;
    let [lo, hi] = guesses;
    while (hi - lo > 60000) {
      const mid = lo + Math.floor((hi - lo) / 120000) * 60000;
      if (local(mid) < label) lo = mid;
      else hi = mid;
    }
    return hi;
  };
  const today = Math.floor(local(now) / day) * day,
    d = new Date(today);
  const start = (n: number) =>
    p.period === 'day'
      ? today + n * day
      : p.period === 'week'
      ? today - ((d.getUTCDay() + 6) % 7) * day + n * 7 * day
      : Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1);
  const [h, m] = p.time.split(':').map(Number);
  const due = (n: number) =>
    instant(
      start(n) +
        (p.period === 'day' ? 0 : p.period === 'week' ? p.weekday - 1 : Math.min(p.monthDay, (start(n + 1) - start(n)) / day) - 1) * day +
        (h * 60 + m) * 60000
    );
  const n = due(0) <= now ? 0 : -1;
  return {
    due: due(n),
    next: due(n + 1),
    from: instant(start(n - 1)),
    until: instant(start(n)),
    label: new Date(start(n - 1)).toISOString().slice(0, 10) + ' 至 ' + new Date(start(n) - day).toISOString().slice(0, 10)
  };
}
export async function getContactSyncReportSchedule(q: ScheduleQuery): Promise<ReportSchedule> {
  return (
    (await rules())[planKey(q)]?.plan ?? {
      ...scope(q),
      period: q.period,
      revision: 0,
      enabled: false,
      timeZone: 'Asia/Shanghai',
      time: '09:00',
      weekday: 1,
      monthDay: 1,
      sections: [...sections],
      targets: [],
      retries: 2,
      retrySeconds: 300,
      allSources: false
    }
  );
}
const int = (x: number, min: number, max: number) => Number.isInteger(x) && x >= min && x <= max;
export function setContactSyncReportSchedule(q: ScheduleChange, authorize: () => void, app?: string) {
  const a = scope(q),
    k = planKey(q);
  check(q.confirm === true && typeof q.enabled === 'boolean' && typeof q.allSources === 'boolean', '请确认报表设置和数据范围');
  check(
    typeof q.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(q.time) && int(q.weekday, 1, 7) && int(q.monthDay, 1, 31),
    '发送时间或日期无效'
  );
  check(typeof q.timeZone === 'string' && q.timeZone.length > 0 && q.timeZone.length <= 128, '时区无效');
  check(int(q.retries, 0, 5) && int(q.retrySeconds, 30, 86400), '重试次数 0 至 5，间隔 30 至 86400 秒');
  check(Array.isArray(q.sections) && q.sections.length > 0 && q.sections.every((s) => sections.includes(s)), '请选择有效的报表内容');
  const targets = validateTargets(a, q.targets, q.enabled);
  return write(async () => {
    const book = await rules();
    check(q.revision === (book[k]?.plan.revision ?? 0), '报表计划已变化，请刷新', 409);
    const { timeZone, time, period, weekday, monthDay, retries, retrySeconds, enabled, allSources } = q;
    const next = reportWindow(q, Date.now()).next;
    const plan: ReportSchedule = {
      ...a,
      period,
      timeZone,
      time,
      weekday,
      monthDay,
      retries,
      retrySeconds,
      enabled,
      allSources,
      targets,
      sections: [...new Set(q.sections)],
      revision: q.revision + 1,
      nextAt: enabled ? next : undefined
    };
    book[k] = { plan, app };
    authorize();
    const { db, reportRuns } = await sql();
    await db.transaction(async (tx) => {
      await put(store, book, tx);
      // Cancel work that has not entered the push queue. In-flight attempts must
      // reconcile their delivery receipts before deciding whether to stop.
      const pending = await reportRuns.findAll({
        attributes: ['id', 'payload'],
        where: { directory: dir(a), period, dueAt: { [Op.lt]: never } },
        transaction: tx
      });
      for (const row of pending) {
        const job: Stored = JSON.parse(String(row.get('payload')));
        let changed = false;
        for (const d of job.deliveries)
          if (d.state === 'pending' && (!d.attempts.length || d.nextAt !== undefined || d.attempts.at(-1)?.result === 'failed')) {
            d.state = 'cancelled';
            delete d.nextAt;
            changed = true;
          }
        if (changed) {
          job.revision++;
          await reportRuns.update(fields(job), { where: { id: job.id }, transaction: tx });
        }
      }
      authorize();
    });
    return plan;
  });
}
const title = { day: '日报', week: '周报', month: '月报' };
const rate = (n: number | null) => (n === null ? '暂无' : (n * 100).toFixed(1) + '%');
function message(p: ReportSchedule, s: NotificationStatistics, label: string) {
  const lines = [
    '【同步通知' + title[p.period] + '】' + label + '（' + p.timeZone + '）',
    (p.allSources ? '所有平台' : p.platform + ' / ' + p.botId) + ' · ' + (p.kind === 'friends' ? '好友' : '群聊') + '名单'
  ];
  function top(name: string, items: string[], limit = 5) {
    lines.push(name + (items.length > limit ? '（前 ' + limit + ' 项）' : '') + ' · ' + (items.slice(0, limit).join('，') || '无'));
  }
  const clean = (x: string) => x.replace(/[\r\n]/g, ' ').slice(0, 64);
  for (const section of p.sections) {
    switch (section) {
      case 'overview':
        lines.push(
          '通知 ' +
            s.total +
            ' 条，成功 ' +
            s.confirmed +
            '，失败 ' +
            s.failed +
            '，未确认 ' +
            s.unconfirmed +
            '，处理中 ' +
            s.pending +
            '，取消 ' +
            s.cancelled +
            '，成功率 ' +
            rate(s.successRate)
        );
        break;
      case 'trend':
        lines.push('每日发送（成功/尝试） · ' + s.trend.map((x) => x.start.slice(5) + ' ' + x.confirmed + '/' + x.attempts).join('，'));
        break;
      case 'failures':
        top(
          '失败原因',
          s.failureReasons.map((x) => clean(x.reason) + ' ' + x.count + ' 次')
        );
        break;
      case 'platforms':
        top(
          '平台成功率',
          s.platforms.map((x) => x.platform + ' ' + rate(x.successRate))
        );
        break;
      case 'bots':
        top(
          '机器人成功率',
          s.senders.map((x) => x.platform + '/' + clean(x.botId) + ' ' + rate(x.successRate))
        );
        break;
      case 'switches':
        lines.push(
          '主备切换 ' +
            s.switches +
            ' 次，切换后成功 ' +
            s.rescued +
            ' 条，主账号成功率 ' +
            rate(s.primary.successRate) +
            '，备用账号 ' +
            rate(s.backup.successRate)
        );
        break;
    }
  }
  return lines.join('\n');
}
type Destination = {
  state: 'pending' | 'confirmed' | 'failed' | 'unconfirmed' | 'cancelled';
  attempts: NotificationAttempt[];
  round: number;
  nextAt?: number;
};
export type ReportRun = {
  id: string;
  source: ListScope;
  period: NotificationPeriod;
  revision: number;
  planRevision: number;
  createdAt: number;
  from: number;
  until: number;
  due: number;
  label: string;
  text: string;
  deliveries: Destination[];
};
type Stored = ReportRun & {
  retryApps?: Record<number, string>;
  targets: AlertTarget[];
  app?: string;
  retries: number;
  retrySeconds: number;
};
const summary = (job: Stored): ReportRun => {
  const { targets, app, retryApps, retries, retrySeconds, ...r } = job;
  return r;
};
const never = 8640000000000000;
function fields(job: Stored) {
  return {
    payload: JSON.stringify(job),
    dueAt: Math.min(never, ...job.deliveries.map((d) => (d.state === 'pending' ? d.nextAt ?? 0 : never)))
  };
}
async function load(id: string): Promise<Stored | undefined> {
  const row = await (await sql()).reportRuns.findByPk(id, { attributes: ['payload'] });
  return row ? JSON.parse(String(row.get('payload'))) : undefined;
}
async function save(job: Stored, authorize = () => {}) {
  job.revision++;
  const { db, reportRuns } = await sql();
  await db.transaction(async (transaction) => {
    await reportRuns.update(fields(job), { where: { id: job.id }, transaction });
    authorize();
  });
}
export async function listContactSyncReports(q: ReportList) {
  const a = scope(q),
    { limit = 10, offset = 0, period } = q;
  check(
    int(limit, 1, 50) && int(offset, 0, Number.MAX_SAFE_INTEGER) && (!period || ['day', 'week', 'month'].includes(period)),
    '报表查询范围无效'
  );
  const { rows, count } = await (
    await sql()
  ).reportRuns.findAndCountAll({
    attributes: ['payload'],
    where: { directory: dir(a), ...(period ? { period } : {}) },
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC']
    ],
    limit,
    offset
  });
  return { total: count, items: rows.map((row) => summary(JSON.parse(String(row.get('payload'))))) };
}
export async function getContactSyncReport(q: ReportQuery) {
  check(validId(q.id), '报表编号无效');
  const row = await (await sql()).reportRuns.findOne({ where: { id: q.id, directory: dir(scope(q)) } });
  check(row, '找不到该目录的报表', 404);
  return { ...summary(JSON.parse(String(row.get('payload')))), tables: JSON.parse(String(row.get('tables'))) as ReportTable[] };
}
async function valid(job: Stored, index?: number) {
  const rule = (await rules())[planKey({ ...job.source, period: job.period })];
  return (
    !!rule?.plan.enabled &&
    rule.plan.revision === job.planRevision &&
    permittedCaller(job.app) &&
    (index === undefined || permittedCaller(job.retryApps?.[index]))
  );
}
export async function retryContactSyncReport(q: ReportRetry, authorize: () => void, app?: string) {
  const a = scope(q);
  check(q.confirm === true && validId(q.id), '请确认重试报表');
  return write(async () => {
    const job = await load(q.id);
    check(job && dir(job.source) === dir(a) && job.revision === q.revision && (await valid(job)), '记录或计划已变化，请刷新', 409);
    let count = 0;
    job.deliveries.forEach((d, i) => {
      if (d.state === 'failed' && (q.targetIndex === undefined || q.targetIndex === i)) {
        job.retryApps ??= {};
        if (app) job.retryApps[i] = app;
        else delete job.retryApps[i];
        d.state = 'pending';
        d.round = 0;
        d.nextAt = 0;
        count++;
      }
    });
    check(count, '没有可重试的失败对象');
    authorize();
    await save(job, authorize);
    return summary(job);
  });
}
async function generate(k: string, rule: Rule, now: number) {
  const p = rule.plan,
    source = scope(p),
    w = reportWindow(p, now);
  const id = hash(k, w.label);
  const { db, reportRuns } = await sql();
  let data: { job: Stored; tables: ReportTable[] } | undefined;
  if (!(await reportRuns.findByPk(id, { attributes: ['id'] }))) {
    const query = { ...source, period: 'day' as const, from: w.from, until: w.until, timeZone: p.timeZone, allSources: p.allSources };
    const stats = await getContactSyncNotificationStats(query);
    const tables = notificationReportTables({ ...query, format: 'xlsx' }, stats).tables.filter((_, i) =>
      p.sections.includes(sections[Math.min(i, 5)])
    );
    const overview = tables.find((x) => x.name === '统计概览');
    if (overview) overview.rows.splice(0, 1, ['报表', title[p.period]], ['统计日期', w.label], ['趋势粒度', '日']);
    const job: Stored = {
      id,
      source,
      period: p.period,
      revision: 1,
      planRevision: p.revision,
      createdAt: now,
      from: w.from,
      until: w.until,
      due: w.due,
      label: w.label,
      text: message(p, stats, w.label),
      targets: p.targets,
      app: rule.app,
      retries: p.retries,
      retrySeconds: p.retrySeconds,
      deliveries: p.targets.map(() => ({ state: 'pending', round: 0, attempts: [] }))
    };
    data = { job, tables };
  }
  await write(async () => {
    const book = await rules();
    if (book[k]?.plan.revision !== p.revision || book[k].plan.nextAt !== p.nextAt || !permittedCaller(rule.app)) return;
    book[k].plan.nextAt = w.next;
    await db.transaction(async (transaction) => {
      if (data)
        await reportRuns.create(
          { id, directory: dir(source), period: p.period, createdAt: now, tables: JSON.stringify(data.tables), ...fields(data.job) },
          { transaction }
        );
      await put(store, book, transaction);
    });
  });
}
export async function reportAllowed(ref: NoticeRef, requestId: string) {
  if (!ref.report) return false;
  const job = await load(ref.report),
    d = job?.deliveries[Number(ref.target)];
  return (
    !!job &&
    d?.state === 'pending' &&
    d.nextAt === undefined &&
    d.attempts.at(-1)?.requestId === requestId &&
    valid(job, Number(ref.target))
  );
}
async function deliver(id: string, index: number, now: number, submit: Submit) {
  for (;;) {
    const plan = await write(async () => {
      const j = await load(id);
      if (!j) return;
      const d = j.deliveries[index];
      if (d.state !== 'pending' || (d.nextAt ?? 0) > now) return;
      const last = d.attempts.at(-1);
      const order = routes(j.source, j.targets[index]);
      if (!last || last.result === 'failed') {
        if (!(await valid(j, index))) {
          d.state = 'cancelled';
          delete d.nextAt;
          await save(j);
          return;
        }
        const role = !last || d.nextAt !== undefined ? 0 : last.role + 1;
        delete d.nextAt;
        const requestId = 'report-' + hash(id, index, d.attempts.length);
        d.attempts.push({ ...order[role], requestId, role, startedAt: now, result: 'waiting' });
        await save(j);
      }
      const a = d.attempts.at(-1)!;
      const { platform, botId, ...target } = order[a.role];
      const ref = { report: id, directory: dir(j.source), target: String(index), incident: j.due, recovery: false };
      return { platform, botId, target, ref, requestId: a.requestId, text: j.text };
    });
    if (!plan) return;
    const { platform, botId, target, ref, requestId, text } = plan;
    const record = await submit({ platform, botId, targets: [target], requestId, blocks: [{ type: 'text', text }], confirm: true }, ref);
    const item = record?.items[0];
    const advance = await write(async () => {
      const j = await load(id);
      if (!j) return;
      const d = j.deliveries[index],
        a = d.attempts.at(-1);
      if (d.state !== 'pending' || a?.requestId !== requestId) return;
      const allowed = await valid(j, index);
      if (item?.state === 'sending' || (item?.state === 'waiting' && allowed)) {
        if (a.result !== item.state) {
          a.result = item.state;
          await save(j);
        }
        return;
      }
      a.endedAt = Math.max(now, Date.now());
      a.result =
        item?.state === 'waiting' ? 'cancelled' : item?.state === 'failed' && item.confirmed ? 'unconfirmed' : item?.state ?? 'failed';
      if (a.result !== 'confirmed') a.reason = !allowed ? '报表计划已变化或授权失效' : item?.error || '报表推送未创建或已取消';
      let next = false;
      if (a.result === 'failed' && allowed) {
        if (a.role + 1 < routes(j.source, j.targets[index]).length) next = true;
        else if (d.round < j.retries) {
          d.round++;
          d.nextAt = a.endedAt + j.retrySeconds * 1000;
        } else d.state = 'failed';
      } else d.state = a.result === 'failed' ? 'cancelled' : a.result;
      await save(j);
      return next;
    });
    if (!advance) return;
  }
}
export async function dispatchReports(submit: Submit, now = Date.now()) {
  for (const [k, rule] of Object.entries(await rules())) {
    if (!rule.plan.enabled || !rule.plan.nextAt || rule.plan.nextAt > now || !permittedCaller(rule.app)) continue;
    try {
      await generate(k, rule, now);
    } catch {
      console.warn('[alemonjs-console] 报表生成失败，稍后重试', k);
    }
  }
  const jobs = await (await sql()).reportRuns.findAll({ attributes: ['id', 'payload'], where: { dueAt: { [Op.lte]: now } } });
  for (const row of jobs) {
    const j: Stored = JSON.parse(String(row.get('payload')));
    for (const [i, d] of j.deliveries.entries()) {
      if (d.state !== 'pending' || (d.nextAt ?? 0) > now) continue;
      try {
        await deliver(j.id, i, now, submit);
      } catch {
        console.warn('[alemonjs-console] 报表推送待核对', j.id, i);
      }
    }
  }
}

// Retention is independent of the schedule revision: editing it must never
// invalidate a queued delivery or reset the next due time.
export type ReportRetention = { days: number; revision: number };
export type ReportRetentionChange = ScheduleQuery & ReportRetention & { confirm: boolean };
type RetentionRule = ReportRetention & { source: ScheduleQuery; app?: string };
const retentionStore = hash('contact-report-retention-v1');
const retentionRules = () => get<Record<string, RetentionRule>>(retentionStore, {});
export async function getContactSyncReportRetention(q: ScheduleQuery) {
  const { days, revision } = (await retentionRules())[planKey(q)] ?? { days: 0, revision: 0 };
  return { days, revision };
}
export function setContactSyncReportRetention(q: ReportRetentionChange, authorize: () => void, app?: string) {
  const k = planKey(q);
  check(q.confirm === true && int(q.days, 0, 3650), '请确认报表保留天数，0 表示永久保留');
  return write(async () => {
    const book = await retentionRules();
    check((book[k]?.revision ?? 0) === q.revision, '保留期限已变化，请刷新', 409);
    const next = { days: q.days, revision: q.revision + 1 };
    book[k] = { ...next, source: { ...scope(q), period: q.period }, app };
    await (
      await sql()
    ).db.transaction(async (tx) => {
      await put(retentionStore, book, tx);
      authorize();
    });
    return next;
  });
}

type ArchiveCursor = { createdAt: number; id: string };
export type ReportArchiveQuery = ScheduleQuery & { cursor?: ArchiveCursor; limit?: number };
export type ReportArchive = { items: (ReportRun & { tables: ReportTable[] })[]; next?: ArchiveCursor };
export async function exportContactSyncReportArchive(q: ReportArchiveQuery): Promise<ReportArchive> {
  planKey(q);
  const { limit = 10, cursor } = q;
  check(
    int(limit, 1, 25) && (cursor === undefined || (cursor && validId(cursor.id) && int(cursor.createdAt, 0, never))),
    '报表归档范围无效'
  );
  const rows = await (
    await sql()
  ).reportRuns.findAll({
    attributes: ['payload', 'tables'],
    where: {
      directory: dir(scope(q)),
      period: q.period,
      ...(cursor
        ? { [Op.or]: [{ createdAt: { [Op.lt]: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { [Op.lt]: cursor.id } }] }
        : {})
    },
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC']
    ],
    limit: limit + 1
  });
  const items = rows
    .slice(0, limit)
    .map((row) => ({ ...summary(JSON.parse(String(row.get('payload')))), tables: JSON.parse(String(row.get('tables'))) as ReportTable[] }));
  const last = items.at(-1);
  return { items, ...(last && rows.length > limit ? { next: { createdAt: last.createdAt, id: last.id } } : {}) };
}

async function expired(rule: RetentionRule, now: number) {
  const { reportRuns } = await sql();
  const base = { directory: dir(rule.source), period: rule.source.period };
  // Keep the newest run as the period deduplication marker even after a short TTL.
  const latest = await reportRuns.findOne({
    where: base,
    attributes: ['id'],
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC']
    ]
  });
  const cutoff = now - rule.days * day;
  const ids: string[] = [];
  let after = '';
  for (;;) {
    const rows = await reportRuns.findAll({
      attributes: ['id', 'payload'],
      where: { ...base, createdAt: { [Op.lt]: cutoff }, dueAt: never, id: { [Op.gt]: after } },
      order: [['id', 'ASC']],
      limit: 100
    });
    for (const row of rows) {
      after = String(row.get('id'));
      if (after === latest?.get('id')) continue;
      const job: Stored = JSON.parse(String(row.get('payload')));
      if (
        job.deliveries.every(
          (d) => (d.state === 'confirmed' || d.state === 'cancelled') && d.attempts.every((a) => (a.endedAt ?? a.startedAt) < cutoff)
        )
      )
        ids.push(after);
    }
    if (rows.length < 100) return ids;
  }
}
export function pruneReports(now = Date.now()) {
  return sweepReports(now);
}
async function sweepReports(now: number, manual?: { q: ScheduleQuery & { revision: number; confirm: boolean }; authorize: () => void }) {
  const book = await retentionRules();
  const keys = manual ? [planKey(manual.q)] : Object.keys(book);
  let deleted = 0;
  for (const k of keys) {
    const rule = book[k];
    if (manual)
      check(manual.q.confirm === true && rule?.days && rule.revision === manual.q.revision, '请确认已保存的非零保留期和版本', 409);
    if (!rule?.days || (!manual && !permittedCaller(rule.app))) continue;
    const ids = await expired(rule, now);
    for (let i = 0; i < ids.length; i += 100) {
      const count = await write(async () => {
        const current = (await retentionRules())[k];
        if (current?.revision !== rule.revision || (!manual && !permittedCaller(current.app))) return -1;
        const { db, reportRuns } = await sql();
        return db.transaction(async (transaction) => {
          manual?.authorize();
          const n = await reportRuns.destroy({
            where: { directory: dir(rule.source), period: rule.source.period, dueAt: never, id: { [Op.in]: ids.slice(i, i + 100) } },
            transaction
          });
          manual?.authorize();
          return n;
        });
      });
      if (count < 0) break;
      deleted += count;
    }
  }
  return { deleted };
}
export function cleanContactSyncReports(q: ScheduleQuery & { revision: number; confirm: boolean }, authorize: () => void) {
  return sweepReports(Date.now(), { q, authorize });
}
