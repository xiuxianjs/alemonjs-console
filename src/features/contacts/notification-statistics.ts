import { check } from 'alemonjs/panel';
import type { NotificationRecord, NotificationAttempt } from './notifications.js';
export type NotificationPeriod = 'day' | 'week' | 'month';
export type PeriodOptions = { period?: NotificationPeriod; timeZone?: string };
type Range = PeriodOptions & { from?: number; until?: number };

function calendar(period: NotificationPeriod, zone: string) {
  check(period === 'day' || period === 'week' || period === 'month', '统计周期应为 day、week 或 month');
  check(typeof zone === 'string' && !!zone && zone.length <= 128, '时区无效');
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch {
    throw Error('请提供有效的 IANA 时区');
  }
  // Calendar arithmetic on local date labels, independent of DST and server time.
  function start(ms: number) {
    const [month, day, year] = fmt.format(ms).split('/').map(Number);
    const d = new Date(Date.UTC(year, month - 1, period === 'month' ? 1 : day));
    if (period === 'week') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.getTime();
  }
  function next(ms: number) {
    const d = new Date(ms);
    return period === 'month' ? d.setUTCMonth(d.getUTCMonth() + 1) : d.setUTCDate(d.getUTCDate() + (period === 'week' ? 7 : 1));
  }
  return { start, next, timeZone: fmt.resolvedOptions().timeZone };
}
const counts = () => ({ attempts: 0, confirmed: 0, failed: 0, unconfirmed: 0, cancelled: 0, pending: 0 });
type Counts = ReturnType<typeof counts>;
const rate = (x: Counts) => (x.confirmed + x.failed ? x.confirmed / (x.confirmed + x.failed) : null);
const point = () => ({ ...counts(), notifications: 0, switches: 0, retries: 0 });
const sender = () => ({ ...counts(), primary: 0, backup: 0, switches: 0 });
function count(c: Counts, a: NotificationAttempt) {
  c.attempts++;
  c[a.result === 'waiting' || a.result === 'sending' ? 'pending' : a.result]++;
}
function node(a: NotificationAttempt) {
  return { platform: a.platform, botId: a.botId, role: a.role };
}
function get<K, V>(map: Map<K, V>, key: K, create: () => V) {
  let value = map.get(key);
  if (!value) {
    value = create();
    map.set(key, value);
  }
  return value;
}
function ranked<T extends Counts>(map: Map<string, T>) {
  return [...map.values()].sort((a, b) => b.attempts - a.attempts).map((x) => ({ ...x, successRate: rate(x) }));
}
export function collectStatistics({ period = 'day', timeZone = 'UTC', from, until }: Range) {
  const dates = calendar(period, timeZone);
  const points = new Map<number, ReturnType<typeof point>>();
  const platforms = new Map<string, ReturnType<typeof sender> & { platform: string }>();
  const senders = new Map<string, ReturnType<typeof sender> & { platform: string; botId: string }>();
  const failures = new Map<string, number>();
  const changes = new Map<string, Counts & { from: ReturnType<typeof node>; to: ReturnType<typeof node> }>();
  const roles = { primary: counts(), backup: counts() };
  const totals = point();
  let switchedNotifications = 0,
    rescued = 0;
  function add(r: NotificationRecord, match: (a: NotificationAttempt) => boolean) {
    const bucket = get(points, dates.start(r.createdAt), point);
    bucket.notifications++;
    totals.notifications++;
    if (r.retryOf) {
      bucket.retries++;
      totals.retries++;
    }
    let switched = false;
    for (const [i, a] of r.attempts.entries()) {
      if (!match(a)) continue;
      const platform = get(platforms, a.platform, () => ({ ...sender(), platform: a.platform }));
      const bot = get(senders, JSON.stringify([a.platform, a.botId]), () => ({ ...sender(), platform: a.platform, botId: a.botId }));
      const role = a.role === 0 ? 'primary' : 'backup';
      for (const x of [bucket, totals, roles[role], platform, bot]) count(x, a);
      platform[role]++;
      bot[role]++;
      if (a.result === 'failed') {
        const reason = a.reason?.trim() || '未提供失败原因';
        failures.set(reason, (failures.get(reason) ?? 0) + 1);
      }
      // A recovery may start with a backup. Only a subsequent attempt is a switch.
      if (i > 0) {
        const from = node(r.attempts[i - 1]),
          to = node(a);
        count(
          get(changes, JSON.stringify([from, to]), () => ({ ...counts(), from, to })),
          a
        );
        for (const x of [bucket, totals, platform, bot]) x.switches++;
        switched = true;
        if (a.result === 'confirmed') rescued++;
      }
    }
    if (switched) switchedNotifications++;
  }
  function result() {
    const sorted = [...points.keys()].sort((a, b) => a - b);
    const first = from === undefined ? sorted[0] : dates.start(from);
    const last = until === undefined ? sorted.at(-1) : dates.start(until - 1);
    // Keep very long, sparse ranges bounded without losing any observed period.
    let sparse = false;
    if (first !== undefined && last !== undefined) {
      const empty: number[] = [];
      for (let t = first; t <= last; t = dates.next(t)) {
        if (empty.length >= 3660) {
          sparse = true;
          break;
        }
        if (!points.has(t)) empty.push(t);
      }
      if (!sparse) for (const t of empty) points.set(t, point());
    }
    const trend = [...points]
      .sort(([a], [b]) => a - b)
      .map(([t, x]) => ({ start: new Date(t).toISOString().split('T')[0], ...x, successRate: rate(x) }));
    const failureReasons = [...failures]
      .map(([reason, count]) => ({ reason, count, share: count / totals.failed }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
    return {
      period,
      timeZone: dates.timeZone,
      sparse,
      trend,
      failureReasons,
      platforms: ranked(platforms),
      senders: ranked(senders),
      routes: ranked(changes),
      switchedNotifications,
      rescued,
      primary: { ...roles.primary, successRate: rate(roles.primary) },
      backup: { ...roles.backup, successRate: rate(roles.backup) },
      delivery: { ...totals, successRate: rate(totals) }
    };
  }
  return { add, result };
}
