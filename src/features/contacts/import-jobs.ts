import { Op, type Model } from 'sequelize';
import { check } from 'alemonjs/panel';
import { config } from '../../app/config.js';
import { sql, write, importCaller as caller } from '../../infrastructure/sql.js';
import { hash, validId } from '../../infrastructure/storage.js';
import { directory, logImport, importScope as scope, type ImportHistory, type ImportQuery } from './import-log.js';
import { plan, commitPlan, type ContactCommit } from './transfer.js';
import type { ContactIssue } from './sheets.js';

export type ContactJobInput = ContactCommit & { requestId: string };
export type ContactJobRetry = ImportQuery & { digest: string; confirm: boolean };
export type ContactJobCancel = ImportQuery & { confirm: boolean };
export type ContactJob = {
  id: string;
  state: 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  retries: number;
  retryable: boolean;
  failedRows?: number;
  total: number;
  processed: number;
  createdAt: number;
  updatedAt: number;
  fileName: string;
  importId?: string;
  accepted?: number;
  skipped?: number;
  error?: string;
};
const attrs = ['id', 'createdAt', 'updatedAt', 'state', 'total', 'processed', 'receipt'];
function view(row: Model): ContactJob {
  const v = row.get();
  const { invalid: _, retryable = false, retries = 0, ...receipt } = JSON.parse(String(v.receipt));
  return {
    ...receipt,
    retries,
    retryable: v.state === 'failed' && retryable,
    id: v.id,
    state: v.state,
    total: Number(v.total),
    processed: Number(v.processed),
    createdAt: Number(v.createdAt),
    updatedAt: Number(v.updatedAt)
  };
}
export async function getContactImportJob(q: ImportQuery, app?: string) {
  check(validId(q.id), '无效的任务编号');
  const row = await (await sql()).contactJobs.findOne({ attributes: attrs, where: { ...scope(q, app), id: q.id } });
  check(row, '找不到导入任务', 404);
  return view(row);
}
export async function listContactImportJobs(q: ImportHistory, app?: string) {
  const { limit = 20, offset = 0 } = q;
  check(Number.isSafeInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit > 0 && limit <= 100, '分页参数无效');
  const { count, rows } = await (
    await sql()
  ).contactJobs.findAndCountAll({
    where: scope(q, app),
    attributes: attrs,
    limit,
    offset,
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC']
    ]
  });
  return { total: count, items: rows.map(view) };
}
export function createContactImportJob(input: ContactJobInput, authorize: () => void, app?: string) {
  return write(async () => {
    check(input.confirm === true && validId(input.requestId) && validId(input.digest), '请确认导入，提供请求编号和预览摘要');
    check(
      Array.isArray(input.bundle?.contacts) && input.bundle.contacts.length <= 100000 && Array.isArray(input.bundle.lists),
      '无效的后台名单'
    );
    const id = hash(directory(input), caller(app), input.requestId);
    const payload = JSON.stringify({ input, app });
    check(Buffer.byteLength(payload) <= 17 * 1024 * 1024, '导入数据过大，请分批处理');
    const fingerprint = hash(payload);
    const { contactJobs } = await sql();
    const previous = await contactJobs.findByPk(id, { attributes: [...attrs, 'fingerprint'] });
    authorize();
    if (previous) {
      check(previous.get('fingerprint') === fingerprint, '请求编号已用于其他导入', 409);
      return view(previous);
    }
    const now = Date.now();
    return view(
      await contactJobs.create({
        id,
        directory: directory(input),
        caller: caller(app),
        payload,
        fingerprint,
        createdAt: now,
        updatedAt: now,
        state: 'queued',
        total: input.bundle.contacts.length,
        processed: 0,
        receipt: JSON.stringify({ fileName: typeof input.fileName === 'string' ? input.fileName.slice(0, 256) : '' })
      })
    );
  });
}
export function changeContactJobState(q: ImportQuery, pause: boolean, authorize: () => void, app?: string) {
  return write(async () => {
    check(validId(q.id), '无效的任务编号');
    const { contactJobs } = await sql();
    authorize();
    const [n] = await contactJobs.update(
      { state: pause ? 'paused' : 'queued', updatedAt: Date.now() },
      { where: { ...scope(q, app), id: q.id, state: { [Op.in]: pause ? ['running', 'queued'] : ['paused'] } } }
    );
    const job = await getContactImportJob(q, app);
    check(n === 1 || (pause ? job.state === 'paused' : ['queued', 'running'].includes(job.state)), '任务状态已改变，请刷新后重试', 409);
    return job;
  });
}
async function prepareRetry(q: ImportQuery, app?: string) {
  check(validId(q.id), '无效的任务编号');
  const row = await (await sql()).contactJobs.findOne({ where: { ...scope(q, app), id: q.id, state: 'failed' } });
  check(row && row.get('payload'), '仅保留原始数据的失败任务可以重试', 409);
  const { input, app: original } = JSON.parse(String(row.get('payload'))) as { input: ContactJobInput; app?: string };
  check(view(row).retryable, '请修正失败行后重新导入', 409);
  if (original) check(config().pushers?.includes(original) && config().moderators?.includes(original), '原插件未获名单管理权限', 403);
  const { summary } = await plan(input);
  const job = view(row);
  const digest = hash(job.id, job.retries, summary.digest);
  return { row, input, original, job, summary, digest };
}
export function previewContactJobRetry(q: ImportQuery, app?: string) {
  return write(async () => {
    const { summary, digest, input } = await prepareRetry(q, app);
    return { ...summary, digest, overwrite: !!input.overwrite };
  });
}
export function retryContactImportJob(q: ContactJobRetry, authorize: () => void, app?: string) {
  return write(async () => {
    check(q.confirm === true, '请先确认重试');
    const { row, input, original, job, summary, digest } = await prepareRetry(q, app);
    check(q.digest === digest, '目标名单或任务已变化，请重新预览', 409);
    authorize();
    const payload = JSON.stringify({ input: { ...input, digest: summary.digest }, app: original });
    await row.update({
      payload,
      processed: 0,
      state: 'queued',
      updatedAt: Date.now(),
      receipt: JSON.stringify({ fileName: job.fileName, retries: job.retries + 1 })
    });
    return view(row);
  });
}
export function cancelContactImportJob(q: ContactJobCancel, authorize: () => void, app?: string) {
  return write(async () => {
    check(q.confirm === true && validId(q.id), '请确认取消导入');
    const { contactJobs } = await sql();
    authorize();
    const [n] = await contactJobs.update(
      { state: 'cancelled', payload: null, updatedAt: Date.now() },
      { where: { ...scope(q, app), id: q.id, state: { [Op.in]: ['queued', 'running', 'paused', 'failed'] } } }
    );
    const job = await getContactImportJob(q, app);
    check(n === 1 || job.state === 'cancelled', '任务已结束，成功的导入请在记录中撤销', 409);
    return job;
  });
}
let enabled = false,
  running: Promise<void> | undefined,
  timer: NodeJS.Timeout | undefined;
async function processNext() {
  const { contactJobs, db } = await sql();
  const job = await write(async () => {
    if (!enabled) return;
    const row = await contactJobs.findOne({
      // Give panel users time to cancel before a short job reaches its atomic commit.
      where: { state: 'queued', [Op.or]: [{ caller: { [Op.ne]: caller() } }, { createdAt: { [Op.lte]: Date.now() - 5000 } }] },
      order: [
        ['createdAt', 'ASC'],
        ['id', 'ASC']
      ]
    });
    if (!row) return;
    const [claimed] = await contactJobs.update(
      { state: 'running', updatedAt: Date.now() },
      { where: { id: row.get('id'), state: 'queued' } }
    );
    if (claimed) return row;
  });
  if (!job) return;
  const { id, fileName, total, retries, processed } = view(job);
  const { invalid } = JSON.parse(String(job.get('receipt')));
  const { input, app } = JSON.parse(String(job.get('payload'))) as { input: ContactJobInput; app?: string };
  const where = { id, state: 'running' };
  const authorize = () => {
    if (!enabled) throw Error('导入服务正在停止');
    if (app) check(config().pushers?.includes(app) && config().moderators?.includes(app), '插件导入授权已失效', 403);
  };
  const issues: ContactIssue[] = [];
  try {
    authorize();
    const prepared = await plan(
      input,
      issues,
      async (done, bad) => {
        authorize();
        if (!done) return;
        const [n] = await write(() =>
          contactJobs.update(
            { processed: done, receipt: JSON.stringify({ fileName, retries, invalid: bad }), updatedAt: Date.now() },
            { where }
          )
        );
        if (!n) throw Error('任务已暂停或取消');
      },
      Array.isArray(invalid) ? { processed, invalid } : undefined
    );
    await write(async () => {
      authorize();
      if (!(await contactJobs.count({ where }))) return;
      await commitPlan(input, prepared, authorize, app, async (transaction, importId) => {
        const receipt = {
          retries,
          fileName,
          importId,
          accepted: prepared.summary.added + prepared.summary.existing,
          skipped: issues.length
        };
        const [n] = await contactJobs.update(
          { state: 'completed', processed: total, payload: null, updatedAt: Date.now(), receipt: JSON.stringify(receipt) },
          { where, transaction }
        );
        check(n === 1, '导入已取消', 409);
      });
    });
  } catch (e) {
    if (!enabled) return;
    const retryable = (e as { status?: number } | null)?.status !== 400;
    const failedRows = retryable ? 0 : issues.length;
    const error = e instanceof Error && !e.name.startsWith('Sequelize') ? e.message.slice(0, 512) : '导入事务失败';
    await write(() =>
      db.transaction(async (transaction) => {
        const [n] = await contactJobs.update(
          {
            state: 'failed',
            ...(!retryable ? { payload: null } : {}),
            updatedAt: Date.now(),
            receipt: JSON.stringify({ fileName, error, retries, retryable })
          },
          { where, transaction }
        );
        if (!n) return;
        const record = await logImport(
          input,
          input,
          app,
          { count: 0, added: 0 },
          failedRows ? issues : [{ line: 0, id: '', reason: error }],
          undefined,
          transaction
        );
        await contactJobs.update(
          { receipt: JSON.stringify({ fileName, error, retries, retryable, failedRows, importId: record.id }) },
          { where: { id }, transaction }
        );
      })
    );
  }
}
export function tickContactImports() {
  if (!enabled || running) return running;
  running = processNext().finally(() => {
    running = undefined;
  });
  return running;
}
export async function startContactImports() {
  if (enabled) return;
  const { contactJobs } = await sql();
  await contactJobs.update({ state: 'queued', updatedAt: Date.now() }, { where: { state: 'running' } });
  enabled = true;
  timer = setInterval(() => void tickContactImports()?.catch(() => console.warn('[alemonjs-console] 后台导入队列异常')), 1000);
  timer.unref();
}
export async function stopContactImports() {
  enabled = false;
  clearInterval(timer);
  await Promise.allSettled([running]);
}
