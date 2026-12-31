import { interactionCommand } from './interaction-command.js';
import { randomUUID } from 'node:crypto';
import { ResultCode } from 'alemonjs';
import { claim, finish, childId, readRun, type ReportRun } from './report-history.js';
import { Op } from 'sequelize';
import { sql, write } from '../../infrastructure/sql.js';
import { hash } from '../../infrastructure/storage.js';
import { available } from '../contacts/worker.js';
import { group, directory, scheduledGroups, settings, type Group } from './rules.js';
import { kinds, titles, type ReportKind, type ReportPlan } from './report-settings.js';
import { aggregate, interval } from './interaction.js';
import { transport, type Card } from './cards.js';

const day = 86400000,
  hour = 3600000;
export type ReportQuery = Group & { kind: ReportKind };
export function reportRange(kind: ReportKind, zone: number, now: number) {
  if (!kinds.includes(kind)) throw Error('报表周期无效');
  const until = interval(kind === 'daily' ? 'today' : kind === 'weekly' ? 'week' : 'month', zone, now).from;
  const date = new Date(until + zone * hour);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return { from: kind === 'monthly' ? date.getTime() - zone * hour : until - (kind === 'daily' ? 1 : 7) * day, until };
}
async function build(q: ReportQuery, now: number, fixed?: { from: number; until: number }) {
  const g = group(q),
    kind = q.kind;
  const { rules: r, revision } = settings(g);
  const zone = r.interactionZone;
  const range = fixed ?? reportRange(kind, zone, now);
  const plan = r[kind];
  if (!r.interaction || !plan.enabled) throw Error('本群未开启此报表');
  const data = await aggregate(g, range);
  const date = (t: number) => new Date(t + zone * hour).toISOString().slice(0, 10);
  const daily = kind === 'daily';
  const card: Card = {
    title: titles[kind],
    subtitle: date(range.from) + (daily ? '' : ' 至 ' + date(range.until - 1)) + ' · UTC' + (zone >= 0 ? '+' : '') + zone,
    rows: [],
    buttons: []
  };
  const add = (label: string, value: string) => card.rows.push({ label, value });
  if (plan.summary) {
    add('收到消息', data.messages + ' 条');
    add('活跃成员', data.active + ' 人');
    add('人均发言', data.active ? (data.messages / data.active).toFixed(1) + ' 次' : '—');
  }
  if (plan.peak) {
    const peak = Math.max(...data.hourly);
    add('活跃时段', peak ? data.hourly.indexOf(peak) + ':00 · ' + peak + ' 条' : '—');
    if (!daily) {
      const best = data.days.reduce((a, b) => (a.messages >= b.messages ? a : b));
      add('最活跃的一天', best.messages ? date(best.date).slice(5) + ' · ' + best.messages + ' 条' : '—');
    }
  }
  if (plan.ranking && r.publicRanking) {
    for (const x of data.items) add('第 ' + x.rank + ' 名 · ' + x.name, x.messages + ' 次');
    if (!data.items.length) add('公开排行', '暂无公开排名');
  }
  if (plan.trend) {
    const counts = daily ? data.hourly : data.days.map(x => x.messages);
    card.trend = { label: daily ? '每小时消息量 · 00 至 23 时' : '每日消息量 · 按日期排列', counts };
    if (!card.rows.length) add('趋势峰值', Math.max(...counts) + ' 条');
  }
  for (const k of kinds) if (r[k].enabled && k !== kind) card.buttons.push({ type: 'command', title: titles[k], command: interactionCommand(titles[k]) });
  if (r.groupOverview) card.buttons.push({ type: 'command', title: '群概况', command: '/柠檬群概况' });
  if (r.publicRanking) card.buttons.push({ type: 'command', title: '发言榜', command: '/柠檬发言榜' });
  if (r.personalStats) card.buttons.push({ type: 'command', title: '我的发言', command: '/柠檬我的发言' });
  card.buttons.push({ type: 'command', title: '刷新', command: interactionCommand(titles[kind]) });
  return { kind, ...range, zone, revision, card };
}
export function getGroupReport(q: ReportQuery) {
  return build(q, Date.now());
}
// Only catch up briefly after a restart. The scheduled local date determines the reporting period.
export function due(kind: ReportKind, p: ReportPlan, zone: number, now: number) {
  const [h, m] = p.time.split(':').map(Number);
  let at = interval('today', zone, now).from + h * hour + m * 60000;
  if (at > now) at -= day;
  if (now - at >= 15 * 60000) return;
  const local = new Date(at + zone * hour);
  if (kind === 'weekly' && (local.getUTCDay() || 7) !== p.day) return;
  const last = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate();
  if (kind === 'monthly' && local.getUTCDate() !== Math.min(last, p.day)) return;
  return at;
}
export async function pruneReports(now: number) {
  const { groupReportRuns } = await sql();
  await write(() => groupReportRuns.destroy({ where: { started: { [Op.lt]: now - 90 * day } } }));
}
type Confirmation = { revision: number; confirm: boolean };
type Action = ReportQuery & Confirmation;
type Range = { from: number; until: number };
function validate(g: Group, kind: ReportKind, revision: number) {
  const snap = settings(g);
  if (snap.revision !== revision) throw Error('本群配置已变更，请刷新');
  if (!kinds.includes(kind) || !snap.rules.interaction || !snap.rules[kind].enabled) throw Error('本群未开启此报表');
  return snap.rules;
}
function historical(kind: ReportKind, date: string, zone: number, now: number) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('请选择报表所属日期');
  const stamp = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== date) throw Error('日期无效');
  const from = interval(kind === 'daily' ? 'today' : kind === 'weekly' ? 'week' : 'month', zone, stamp - zone * hour).from;
  const end = new Date(from + zone * hour);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const until = kind === 'monthly' ? end.getTime() - zone * hour : from + (kind === 'daily' ? 1 : 7) * day;
  if (until > now || from < now - 90 * day) throw Error('请选择已结束且在 90 天保留期内的完整周期');
  return { from, until };
}
async function deliver(
  g: Group,
  kind: ReportKind,
  revision: number,
  range: Range,
  source: ReportRun['source'],
  authorize: () => void,
  options: { id?: string; parent?: string; test?: boolean; now?: number } = {}
) {
  const check = () => {
    authorize();
    validate(g, kind, revision);
  };
  check();
  const r = settings(g).rules;
  const run: ReportRun = {
    kind,
    ...range,
    channelId: r.channelId,
    zone: r.interactionZone,
    revision,
    source,
    id: options.id ?? hash(randomUUID()),
    parent: options.parent ?? '',
    test: options.test ?? false,
    state: 'pending',
    started: options.now ?? Date.now(),
    finished: 0,
    mode: '',
    reason: ''
  };
  await claim(g, run, check);
  let sending = false,
    verified = true;
  try {
    if (!available(g)) {
      run.state = 'failed';
      run.reason = '机器人离线或无法确定发送账号';
    } else {
      const report = await build({ ...g, kind }, Date.now(), range);
      if (run.test) report.card.title = '【测试】' + report.card.title;
      const verify = () => {
        try {
          check();
        } catch (e) {
          verified = false;
          throw e;
        }
      };
      verify();
      let code: number | undefined;
      sending = true;
      const result = await transport.send(g, report.card, undefined, '', verify, true, value => {
        code = value;
      });
      run.mode = result.mode;
      if (result.state === 'confirmed') run.state = 'confirmed';
      else if (code === ResultCode.FailAuth || code === ResultCode.FailParams) {
        run.state = 'failed';
        run.reason = code === ResultCode.FailAuth ? '平台拒绝授权，请检查发言权限（4002）' : '平台拒绝参数，请检查目标与消息格式（4001）';
      } else {
        run.state = 'unconfirmed';
        run.reason = '未收到成功回执' + (Number.isInteger(code) ? '（返回码 ' + code + '）' : '') + '，请先核对群消息';
      }
    }
  } catch {
    run.state = sending && verified ? 'unconfirmed' : 'failed';
    run.reason =
      !verified || settings(g).revision !== revision
        ? '配置或授权已变更，发送已取消'
        : sending
        ? '发送中断，送达未知，请先核对群消息'
        : '生成报表失败，请检查统计数据库';
  }
  return finish(run);
}
function manual(q: Action, source: 'manual' | 'test' | 'resend', authorize: () => void, date?: string) {
  if (q.confirm !== true) throw Error('请确认向本群实际发送');
  const g = group(q),
    r = validate(g, q.kind, q.revision);
  const range =
    source === 'resend' ? historical(q.kind, date!, r.interactionZone, Date.now()) : reportRange(q.kind, r.interactionZone, Date.now());
  return deliver(g, q.kind, q.revision, range, source, authorize, { test: source === 'test' });
}
export async function sendGroupReport(q: Action, _caller?: string, authorize = () => {}) {
  return manual(q, 'manual', authorize);
}
export async function testGroupReport(q: Action, _caller?: string, authorize = () => {}) {
  return manual(q, 'test', authorize);
}
export async function resendGroupReport(q: Action & { date: string }, _caller?: string, authorize = () => {}) {
  return manual(q, 'resend', authorize, q.date);
}
export async function retryGroupReport(q: Group & Confirmation & { id: string }, _caller?: string, authorize = () => {}) {
  if (q.confirm !== true) throw Error('请确认重试');
  const g = group(q),
    prior = await readRun(g, q.id);
  if (!prior || prior.state !== 'failed' || !prior.from) throw Error('仅可重试本群明确失败的发送');
  const r = validate(g, prior.kind, q.revision);
  if (prior.zone !== r.interactionZone || prior.channelId !== r.channelId || prior.from < Date.now() - 90 * day)
    throw Error('原频道、时区已更改或数据已过期，请核对后按日期补发');
  return deliver(g, prior.kind, q.revision, { from: prior.from, until: prior.until }, 'retry', authorize, {
    id: childId(prior.id),
    parent: prior.id,
    test: prior.test
  });
}
export async function runReports(now: number, stopped = () => false) {
  for (const g of scheduledGroups()) {
    if (stopped()) return;
    const { rules: r, revision } = settings(g);
    for (const kind of kinds) {
      const p = r[kind];
      if (!r.interaction || !p.enabled || !p.automatic) continue;
      const at = due(kind, p, r.interactionZone, now);
      if (at === undefined) continue;
      const range = reportRange(kind, r.interactionZone, at),
        key = directory(g);
      let id = hash(key, r.channelId, kind, String(range.from + r.interactionZone * hour)),
        parent = '';
      const check = () => {
        if (stopped()) throw Error('调度已停止');
      };
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          const previous = await readRun(g, id);
          if (!previous) {
            const result = await deliver(g, kind, revision, range, attempt ? 'retry' : 'scheduled', check, { id, parent, now });
            if (result.state !== 'confirmed') console.warn('[alemonjs-console] 群报表未确认', kind, key, result.reason);
            break;
          }
          if (previous.state !== 'failed' || !available(g) || previous.zone !== r.interactionZone || now - previous.started < 60000) break;
          parent = id;
          id = childId(id);
        }
      } catch {
        console.warn('[alemonjs-console] 群报表未完成', kind, key);
      }
    }
  }
}
