import { Op, type Model } from 'sequelize';
import { sql, write } from '../../infrastructure/sql.js';
import { directory, group, type Group } from './rules.js';
import { kinds, type ReportKind } from './report-settings.js';
import { hash } from '../../infrastructure/storage.js';

export const states = ['pending', 'confirmed', 'failed', 'unconfirmed'] as const;
export type ReportRun = {
  id: string;
  kind: ReportKind;
  started: number;
  state: (typeof states)[number];
  source: 'scheduled' | 'manual' | 'test' | 'retry' | 'resend' | 'legacy';
  from: number;
  until: number;
  zone: number;
  channelId: string;
  revision: number;
  mode: string;
  reason: string;
  parent: string;
  test: boolean;
  finished: number;
};
export type ReportHistoryQuery = Group & {
  kind?: ReportKind;
  state?: ReportRun['state'];
  from?: number;
  until?: number;
  offset?: number;
  limit?: number;
};
export function childId(id: string) {
  return hash('group-report-retry', id);
}
function decode(row: Model): ReportRun {
  const legacy = {
    source: 'legacy',
    from: 0,
    until: 0,
    zone: 0,
    channelId: '',
    revision: 0,
    mode: '',
    reason: '',
    parent: '',
    test: false,
    finished: 0
  };
  const value: ReportRun = {
    ...legacy,
    ...JSON.parse(String(row.get('detail') || '{}')),
    id: String(row.get('id')),
    started: Number(row.get('started')),
    kind: row.get('kind'),
    state: row.get('state')
  };
  if (value.state === 'unconfirmed' && !value.reason) value.reason = '缺少最终回执，请先核对群消息';
  return value;
}
export async function readRun(g: Group, id: string) {
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) throw Error('记录编号无效');
  const { groupReportRuns: runs } = await sql();
  const row = await runs.findOne({ where: { id, directory: directory(g) } });
  return row ? decode(row) : undefined;
}
export async function listGroupReportRuns(q: ReportHistoryQuery) {
  const g = group(q),
    { from = 0, until = 8640000000000000, limit = 20, offset = 0, kind, state } = q;
  if (
    ![from, until, limit, offset].every(Number.isSafeInteger) ||
    from < 0 ||
    until <= from ||
    until > 8640000000000000 ||
    limit < 1 ||
    limit > 100 ||
    offset < 0 ||
    (kind !== undefined && !kinds.includes(kind)) ||
    (state !== undefined && !states.includes(state))
  )
    throw Error('报表筛选条件无效');
  const { groupReportRuns: runs } = await sql();
  const where = {
    directory: directory(g),
    started: { [Op.gte]: from, [Op.lt]: until },
    ...(kind ? { kind } : {}),
    ...(state ? { state } : {})
  };
  const { rows, count } = await runs.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['started', 'DESC'],
      ['id', 'DESC']
    ]
  });
  const data = rows.map(decode);
  const ids = data.filter(r => r.state === 'failed').map(r => childId(r.id));
  const used = new Set(ids.length ? (await runs.findAll({ attributes: ['id'], where: { id: ids } })).map(r => r.get('id')) : []);
  return { total: count, items: data.map(r => ({ ...r, retryable: r.state === 'failed' && !!r.from && !used.has(childId(r.id)) })) };
}
export async function claim(g: Group, r: ReportRun, check: () => void) {
  const { groupReportRuns: runs } = await sql();
  await write(async () => {
    check();
    if (await runs.findByPk(r.id)) throw Error('该任务已经处理，请刷新记录');
    await runs.create({ directory: directory(g), id: r.id, started: r.started, kind: r.kind, state: r.state, detail: JSON.stringify(r) });
  });
}
export async function finish(r: ReportRun) {
  const { groupReportRuns: runs } = await sql();
  r.finished = Date.now();
  await write(() => runs.update({ state: r.state, detail: JSON.stringify(r) }, { where: { id: r.id, state: 'pending' } }));
  return r;
}
