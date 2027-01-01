import { historyDays } from '../../app/config.js';
import * as panel from '../../engine/workflow.js';
import {check} from 'alemonjs/panel';
import { Op } from 'sequelize';
import { sql, write } from '../../infrastructure/sql.js';
export type HistoryQuery = ({ flowId: string; all?: false } | { all: true; flowId?: never }) & { status?: 'success' | 'failed' | 'skipped'; page?: number };
const retention = () => historyDays('workflowDays') * 86400000;
export function archiveFlow(r: panel.FinishedFlow) {
  return write(async () => {
    const table = (await sql()).flowRuns;
    await table.bulkCreate([{ id: r.executionId, flowId: r.id, started: r.time, status: r.status, body: JSON.stringify(r) }], {
      ignoreDuplicates: true
    });
  });
}
let unsubscribe: (() => void) | undefined;
let timer: NodeJS.Timeout | undefined;
export function stopHistory() {
  unsubscribe?.();
  unsubscribe = undefined;
  clearInterval(timer);
}
export async function startHistory() {
  stopHistory();
  if (typeof panel.onWorkflowFinished !== 'function') return;
  const prune = () => write(async () => (await sql()).flowRuns.destroy({ where: { started: { [Op.lt]: Date.now() - retention() } } }));
  await prune();
  unsubscribe = panel.onWorkflowFinished(archiveFlow);
  timer = setInterval(() => void prune().catch(() => console.warn('[alemonjs-console] 执行记录清理失败')), 3600000).unref();
}
export async function workflowHistory({ flowId, all = false, status, page = 1 }: HistoryQuery, ids?: string[]) {
  check(typeof all === 'boolean', '无效归档范围');
  check(all ? flowId === undefined : typeof flowId === 'string' && flowId.length > 0 && flowId.length <= 256, '请选择工作流');
  check(status === undefined || ['success', 'failed', 'skipped'].includes(status), '无效执行状态');
  check(Number.isInteger(page) && page >= 1 && page <= 1000000, '无效页码');
  const limit = 20;
  const rows = await (
    await sql()
  ).flowRuns.findAll({
    where: { ...(ids ? { flowId: { [Op.in]: ids.filter(id => all || id === flowId) } } : all ? {} : { flowId }), started: { [Op.gte]: Date.now() - retention() }, ...(status ? { status } : {}) },
    order: [
      ['started', 'DESC'],
      ['id', 'DESC']
    ],
    offset: (page - 1) * limit,
    limit: limit + 1
  });
  return {
    page,
    more: rows.length > limit,
    retentionDays: historyDays('workflowDays'),
    active: !!unsubscribe,
    records: rows.slice(0, limit).map((row) => JSON.parse(String(row.get('body'))) as panel.FinishedFlow)
  };
}
