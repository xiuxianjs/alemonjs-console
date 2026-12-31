import {
  socialCapabilities,
  getPushFormats,
  checkPushFormats,
  ResultCode,
  socialTarget,
  useSocial,
  type SocialDestination
} from 'alemonjs';
import { validateSocialBlocks, check, ConsoleError, type ReplyBlock } from 'alemonjs/panel';
import { Op, type Model } from 'sequelize';
import {
  previewContactCorrections,
  importContactCorrections,
  listContactTemplates,
  changeContactTemplate,
  listContactImports,
  getContactFailures,
  reportContactFailures,
  undoContactImport
} from './migrations.js';
import {
  changeContactJobState,
  previewContactJobRetry,
  retryContactImportJob,
  startContactImports,
  stopContactImports,
  createContactImportJob,
  listContactImportJobs,
  getContactImportJob,
  cancelContactImportJob
} from './import-jobs.js';
import { inspectContactImport, exportContactBundle, previewContactImport, importContactBundle } from './transfer.js';
import { mergedDirectory, previewContactIds, importContactIds, listManualContacts, removeManualContacts } from './manual.js';
import { account, owner, hash, validId, type Account } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { config } from '../../app/config.js';
import { platform } from '../../infrastructure/platform.js';
import {
  listContactLists,
  changeContactList,
  getPushRate,
  setPushRate,
  filterAudience,
  normalizeFilter,
  reserveBubble,
  delayedAccounts,
  type AudienceFilter
} from './audience.js';
import { available } from './worker.js';

export type PushInput = Account & {
  requestId: string;
  targets: SocialDestination[];
  blocks: ReplyBlock[];
  scheduleAt?: number;
  maxRetries?: number;
  confirm: boolean;
};
export type PushQuery = Account & { requestId: string };
export type PushChange = PushQuery & { revision: number; index?: number; confirm: boolean; acceptDuplicateRisk?: boolean };
export type PushList = Partial<Account> & { offset?: number; limit?: number };
type State = 'waiting' | 'sending' | 'confirmed' | 'failed' | 'unconfirmed' | 'cancelled';
type Delivery = {
  target: SocialDestination;
  state: State;
  attempts: number;
  automatic: number;
  confirmed: number;
  total: number;
  nextAt: number;
  error: string;
  history: { at: number; state: State; detail: string }[];
};
type Job = Account & {
  requestId: string;
  app?: string;
  createdAt: number;
  scheduleAt: number;
  maxRetries: number;
  types: string[];
  audience?: { kind: DirectoryQuery['kind']; labels: string[]; excluded: number; tagMode: 'all' | 'any'; batch: number; batches: number };
  blocks?: ReplyBlock[];
  revision: number;
  items: Delivery[];
};
export type PushRecord = Omit<Job, 'blocks'> & { state: string };
type Method =
  | 'listContactTemplates'
  | 'changeContactTemplate'
  | 'listContactImports'
  | 'pauseContactImportJob'
  | 'resumeContactImportJob'
  | 'previewContactJobRetry'
  | 'retryContactImportJob'
  | 'previewContactCorrections'
  | 'importContactCorrections'
  | 'createContactImportJob'
  | 'listContactImportJobs'
  | 'getContactImportJob'
  | 'cancelContactImportJob'
  | 'getContactFailures'
  | 'reportContactFailures'
  | 'undoContactImport'
  | 'exportContactBundle'
  | 'inspectContactImport'
  | 'previewContactImport'
  | 'importContactBundle'
  | 'previewContactIds'
  | 'importContactIds'
  | 'listManualContacts'
  | 'removeManualContacts'
  | 'listContactLists'
  | 'changeContactList'
  | 'getPushRate'
  | 'setPushRate'
  | 'previewDirectoryPush'
  | 'createDirectoryPush'
  | 'getPushCapabilities'
  | 'createPush'
  | 'getPush'
  | 'listPushes'
  | 'retryPush'
  | 'cancelPush';
const jobs = new Set<Promise<unknown>>();
let active = false,
  timer: NodeJS.Timeout | undefined,
  running: Promise<void> | undefined;
const permitted = (app: string) => {
  const apps = config().pushers;
  return !!app && Array.isArray(apps) && apps.includes(app);
};
const callerKey = (app?: string) => (app ? hash('plugin', app) : hash('panel'));
const jobId = (a: Account, app: string | undefined, requestId: string) => hash(owner(a), callerKey(app), requestId);
function decode(row: Model): Job {
  return JSON.parse(String(row.get('payload')));
}
function view(j: Job): PushRecord {
  const { blocks, ...data } = j;
  const states = new Set(j.items.map((i) => i.state));
  const state = states.has('sending')
    ? 'sending'
    : states.has('waiting')
    ? j.scheduleAt > Date.now()
      ? 'scheduled'
      : 'pending'
    : states.size === 1
    ? j.items[0].state
    : 'partial';
  return { ...data, state };
}
function fields(j: Job) {
  const waiting = j.items.filter((i) => i.state === 'waiting');
  const state = j.items.some((i) => i.state === 'sending') ? 'sending' : waiting.length ? 'waiting' : 'done';
  if (j.items.every((i) => i.state === 'confirmed' || i.state === 'cancelled')) delete j.blocks;
  return { revision: j.revision, state, dueAt: waiting.length ? Math.min(...waiting.map((i) => i.nextAt)) : 0, payload: JSON.stringify(j) };
}
function mark(item: Delivery, state: State, detail = '') {
  item.state = state;
  item.error = detail;
  item.history.push({ at: Date.now(), state, detail });
  item.history = item.history.slice(-24);
}
async function load(id: string) {
  const row = await (await sql()).campaigns.findByPk(id);
  check(row, '推送记录不存在', 404);
  return decode(row);
}
// Only hold the SQL write lock for state transitions, never for uploads or network calls.
async function mutate(id: string, change: (j: Job) => boolean) {
  const { campaigns } = await sql();
  return write(async () => {
    const j = await load(id);
    if (!change(j)) return;
    const revision = j.revision++;
    const [n] = await campaigns.update(fields(j), { where: { id, revision } });
    check(n === 1, '推送状态已变化，请刷新', 409);
    return j;
  });
}
function normalizeTarget(a: Account, t: SocialDestination) {
  check(t && typeof t === 'object', '无效目标');
  const { scope, id, guildId, topic } = t;
  const to = { scope, id, guildId, topic };
  try {
    socialTarget(a.platform, a.botId, to);
  } catch {
    throw new ConsoleError('平台不支持该目标或目标 ID 不正确');
  }
  return to;
}
export const delivery = {
  async online(j: Job) {
    if (j.app) return available(j);
    const bots = (await platform.social({ op: 'bots' })) as { Platform: string; BotId: string; state: string }[];
    const matches = bots.filter(
      (b) => b.Platform === j.platform && !['offline', 'stopped', 'connecting', 'reconnecting'].includes(b.state)
    );
    return matches.some((b) => String(b.BotId) === j.botId) && (!['onebot', 'milky'].includes(j.platform) || matches.length === 1);
  },
  async prepare(j: Job, target: SocialDestination) {
    const api = useSocial({ Platform: j.platform, BotId: j.botId })[0];
    const parts = await api.prepare(target, j.blocks!);
    return parts.map((part) => async () => (await api.send(target, part)).code === ResultCode.Ok);
  }
};
async function deliver(id: string) {
  if (!active) return;
  let index = -1;
  const claimed = await mutate(id, (j) => {
    if (j.items.some((i) => i.state === 'sending')) return false;
    index = j.items.findIndex((i) => i.state === 'waiting' && i.nextAt <= Date.now());
    if (index < 0) return false;
    const item = j.items[index];
    item.attempts++;
    mark(item, 'sending');
    return true;
  });
  if (!claimed) return;
  const item = claimed.items[index];
  const authorized = () => !claimed.app || permitted(claimed.app);
  let attempted = false,
    error = '账号离线或无法唯一定位';
  try {
    if (!authorized()) {
      error = '插件推送权限已撤销';
      throw Error();
    }
    if (!(await delivery.online(claimed))) throw Error();
    error = '无法准备消息，请检查素材、内容及平台能力';
    const parts = await delivery.prepare(claimed, item.target);
    if (!parts.length || (item.total && item.total !== parts.length)) {
      error = '消息拆分发生变化，请重新创建任务';
      throw Error();
    }
    if (!item.total)
      await mutate(id, (j) => {
        const live = j.items[index];
        check(live.state === 'sending' && live.attempts === item.attempts, '推送状态不匹配');
        live.total = parts.length;
        return true;
      });
    for (let k = item.confirmed; k < parts.length; k++) {
      if (!active || !authorized()) {
        error = '服务停止或推送权限已撤销';
        throw Error();
      }
      const due = await reserveBubble(claimed);
      if (due) {
        await mutate(id, (j) => {
          const live = j.items[index];
          check(live.state === 'sending' && live.attempts === item.attempts, '推送状态不匹配');
          if (k === item.confirmed) live.attempts--;
          live.nextAt = due;
          mark(live, 'waiting', '等待账号发送额度');
          return true;
        });
        return;
      }
      if (!active || !authorized()) {
        error = '服务停止或推送权限已撤销';
        throw Error();
      }
      attempted = true;
      if (!(await parts[k]())) throw Error();
      // Acknowledge each bubble separately. Do not repeat a confirmed prefix.
      await mutate(id, (j) => {
        const live = j.items[index];
        check(live.state === 'sending' && live.attempts === item.attempts, '推送状态不匹配');
        live.confirmed = k + 1;
        if (live.confirmed === parts.length) mark(live, 'confirmed');
        return true;
      });
      attempted = false;
    }
  } catch {
    await mutate(id, (j) => {
      const live = j.items[index];
      if (live.state !== 'sending') return false;
      if (attempted) mark(live, 'unconfirmed', '平台未完整确认，重试可能重复发送');
      else if (authorized() && live.automatic < j.maxRetries) {
        live.nextAt = Date.now() + 30000 * 2 ** live.automatic++;
        mark(live, 'waiting', error);
      } else mark(live, 'failed', error);
      return true;
    });
  }
}
type Options = Omit<PushInput, 'targets'>;
export type DirectoryQuery = Account & AudienceFilter & { kind: 'friends' | 'groups' };
export type DirectoryInput = Options & DirectoryQuery & { snapshot: string; count: number; topic?: string };
export type DirectoryPreview = {
  filter: Required<AudienceFilter>;
  labels: string[];
  excluded: number;
  snapshot: string;
  count: number;
  partial: boolean;
  updatedAt: number;
  items: { id: string; name: string }[];
};
export type DirectoryReceipt = { requestId: string; count: number; batchIds: string[]; duplicate: boolean };
function options(input: Options) {
  const { requestId, blocks, scheduleAt = 0, maxRetries = 0 } = input;
  check(input.confirm === true && validId(requestId), '请确认推送并提供请求编号');
  check(Number.isSafeInteger(scheduleAt) && scheduleAt >= 0 && scheduleAt <= 8640000000000000, '定时时间无效');
  check(Number.isInteger(maxRetries) && maxRetries >= 0 && maxRetries <= 5, '自动重试次数为 0 至 5');
  return { requestId, blocks, scheduleAt, maxRetries };
}
function prepareContent(blocks: ReplyBlock[], list: SocialDestination[], formats: Awaited<ReturnType<typeof getPushFormats>>[]) {
  const content = validateSocialBlocks(
    blocks,
    list.some((t) => t.scope === 'user')
  );
  try {
    for (const f of formats) checkPushFormats(f, content);
  } catch (e) {
    throw new ConsoleError(e instanceof Error ? e.message : '平台不支持此内容');
  }
  check(Buffer.byteLength(JSON.stringify(content)) <= 512 * 1024, '消息内容过大');
  return content;
}
function makeJob(
  a: Account,
  app: string | undefined,
  requestId: string,
  createdAt: number,
  scheduleAt: number,
  maxRetries: number,
  content: ReplyBlock[],
  list: SocialDestination[]
): Job {
  return {
    ...a,
    app,
    createdAt,
    requestId,
    revision: 0,
    scheduleAt,
    maxRetries,
    blocks: content,
    types: content.map((x) => x.type),
    items: list.map((target) => ({
      target,
      attempts: 0,
      automatic: 0,
      confirmed: 0,
      total: 0,
      state: 'waiting',
      nextAt: scheduleAt || createdAt,
      error: '',
      history: []
    }))
  };
}
function directoryScope(input: DirectoryQuery) {
  const { platform } = account(input);
  const c = socialCapabilities(platform);
  check(
    input.kind === 'friends' ? c.sendUser : input.kind === 'groups' && c.sendGroup && !['discord', 'kook', 'heybox'].includes(platform),
    '该目录不能直接全选推送，请指定具体收件账号或文字频道'
  );
  return input.kind === 'friends' ? ('user' as const) : ('group' as const);
}
function filterKey(input: AudienceFilter) {
  const f = normalizeFilter(input);
  return f.groupIds.length || f.tagIds.length || f.excludeIds.length ? [f] : [];
}
async function audience(input: DirectoryQuery, transaction?: import('sequelize').Transaction): Promise<DirectoryPreview> {
  const a = account(input);
  const scope = directoryScope(input);
  const data = await mergedDirectory(a, input.kind, transaction);
  const targets = a.platform === 'qq-bot' && scope === 'group' ? data.items.filter((x) => x.manual && !x.server) : data.items;
  const all = [...new Map(targets.map(({ id, name }) => [id, { id, name }])).values()];
  check(all.length, '没有已同步的推送对象，请先同步列表或导入 ID');
  const { items, filter, labels, excluded } = await filterAudience(input, all, transaction);
  check(items.length, '筛选和排除后没有推送对象，请调整范围');
  for (const t of items) normalizeTarget(a, { scope, id: t.id });
  const partial = !!data.partial;
  return {
    items,
    filter,
    labels,
    excluded,
    partial,
    count: items.length,
    updatedAt: data.updatedAt,
    snapshot: hash(a, input.kind, partial, items.map((x) => x.id).sort(), ...filterKey(filter))
  };
}
async function createDirectory(input: DirectoryInput, app: string | undefined, authorize: () => void): Promise<DirectoryReceipt> {
  const a = account(input),
    scope = directoryScope(input);
  const { requestId, blocks, scheduleAt, maxRetries } = options(input);
  const { snapshot, count, topic } = input;
  check(
    typeof snapshot === 'string' && /^[a-f0-9]{64}$/.test(snapshot) && Number.isSafeInteger(count) && count > 0,
    '请先预览并确认推送数量'
  );
  const fingerprint = hash('directory', requestId, input.kind, snapshot, count, topic, blocks, scheduleAt, maxRetries, ...filterKey(input));
  const formats = [await getPushFormats(a.platform, a.botId, scope)];
  const { db, campaigns, pushes } = await sql();
  return write(() =>
    db.transaction(async (transaction) => {
      authorize();
      const first = await campaigns.findByPk(jobId(a, app, requestId), { transaction });
      if (first) check(first.get('fingerprint') === fingerprint, '请求编号已用于其他内容', 409);
      if (app) check(!(await pushes.findByPk(hash(owner(a), app, requestId), { transaction })), '请求编号已由旧版使用', 409);
      const batchId = (i: number) => (i === 0 ? requestId : 'batch-' + hash(requestId, i));
      if (!first) {
        const data = await audience(input, transaction);
        check(data.count === count && snapshot === data.snapshot, '名单已变化，请关闭编辑器并重新选择全部', 409);
        const targets = data.items.map((t) => normalizeTarget(a, { scope, id: t.id, topic }));
        const content = prepareContent(blocks, targets, formats);
        const createdAt = Date.now();
        for (let offset = 0; offset < count; offset += 100) {
          const key = batchId(offset / 100);
          const j = makeJob(a, app, key, createdAt, scheduleAt, maxRetries, content, targets.slice(offset, offset + 100));
          j.audience = {
            kind: input.kind,
            labels: data.labels,
            excluded: data.excluded,
            tagMode: data.filter.tagMode,
            batch: offset / 100 + 1,
            batches: Math.ceil(count / 100)
          };
          authorize();
          await campaigns.create(
            { id: jobId(a, app, key), owner: owner(a), caller: callerKey(app), createdAt, fingerprint, ...fields(j) },
            { transaction }
          );
        }
      }
      authorize();
      return { requestId, count, batchIds: Array.from({ length: Math.ceil(count / 100) }, (_, i) => batchId(i)), duplicate: !!first };
    })
  );
}
async function create(input: PushInput, app?: string, authorize: () => void = () => {}) {
  const a = account(input);
  const { requestId, blocks, scheduleAt, maxRetries } = options(input);
  const { targets } = input;
  check(Array.isArray(targets) && targets.length > 0 && targets.length <= 100, '每批需要 1 至 100 个目标');
  const unique = new Map<string, SocialDestination>();
  for (const target of targets) {
    const to = normalizeTarget(a, target);
    unique.set(JSON.stringify(to), to);
  }
  const list = [...unique.values()];
  const id = jobId(a, app, requestId);
  const fingerprint = hash(list, blocks, scheduleAt, maxRetries);
  const { campaigns, pushes } = await sql();
  const scopes = [...new Set(list.map((t) => t.scope))];
  const formats = await Promise.all(scopes.map((scope) => getPushFormats(a.platform, a.botId, scope)));
  const inserted = await write(async () => {
    const old = await campaigns.findByPk(id);
    if (old) {
      check(old.get('fingerprint') === fingerprint, '请求编号已用于其他内容', 409);
      return false;
    }
    if (app) check(!(await pushes.findByPk(hash(owner(a), app, requestId))), '请求编号已由旧版使用', 409);
    const content = prepareContent(blocks, list, formats);
    const createdAt = Date.now();
    const j = makeJob(a, app, requestId, createdAt, scheduleAt, maxRetries, content, list);
    authorize();
    await campaigns.create({ id, owner: owner(a), caller: callerKey(app), createdAt, fingerprint, ...fields(j) });
    return true;
  });
  if (inserted && list.length === 1 && scheduleAt <= Date.now()) await deliver(id);
  return view(await load(id));
}
async function update(method: 'retryPush' | 'cancelPush', input: PushChange, app?: string, authorize: () => void = () => {}) {
  const a = account(input);
  check(validId(input.requestId) && input.confirm === true && Number.isInteger(input.revision), '需要当前记录版本和确认');
  const j = await mutate(jobId(a, app ?? (input as { app?: string }).app, input.requestId), (job) => {
    authorize();
    check(job.revision === input.revision, '推送状态已变化，请刷新', 409);
    let count = 0;
    job.items.forEach((item, i) => {
      if (input.index !== undefined && i !== input.index) return;
      if (method === 'cancelPush' && ['waiting', 'failed', 'unconfirmed'].includes(item.state)) {
        mark(item, 'cancelled');
        count++;
      } else if (
        method === 'retryPush' &&
        (item.state === 'failed' || (item.state === 'unconfirmed' && input.acceptDuplicateRisk === true && input.index === i))
      ) {
        item.nextAt = Date.now();
        item.automatic = 0;
        mark(item, 'waiting');
        count++;
      }
    });
    check(count, '没有可操作的目标或尚未确认重复发送风险', 409);
    return true;
  });
  return view(j!);
}
export async function pushPage(input: PushList, app?: string) {
  const { limit = 15, offset = 0 } = input;
  check(Number.isInteger(limit) && limit >= 1 && limit <= 50 && Number.isSafeInteger(offset) && offset >= 0, '分页参数无效');
  const where = {
    ...(app ? { caller: callerKey(app) } : {}),
    ...(input.platform !== undefined || input.botId !== undefined ? { owner: owner(account(input)) } : {})
  };
  const { count, rows } = await (
    await sql()
  ).campaigns.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['createdAt', 'DESC'],
      ['id', 'ASC']
    ]
  });
  return { total: count, items: rows.map((row) => view(decode(row))) };
}
export async function getPush(input: PushQuery, app?: string) {
  check(validId(input.requestId), '无效的推送编号');
  return view(await load(jobId(account(input), app ?? (input as { app?: string }).app, input.requestId)));
}
export function pushCall(method: Method, input: any, app?: string, authorize: () => void = () => {}) {
  check(active, '推送服务尚未启动', 503);
  check(input && typeof input === 'object', '参数无效');
  if (app !== undefined) check(permitted(app), '插件未获推送权限', 403);
  const task = Promise.resolve()
    .then(async () => {
      authorize();
      const manage = () => {
        authorize();
        if (app) check(permitted(app) && config().moderators?.includes(app), '修改名单或频率还需要 moderators 授权', 403);
      };
      switch (method) {
        case 'getPushRate':
          return getPushRate(input);
        case 'setPushRate':
          manage();
          return setPushRate(input, manage);
        case 'listContactTemplates':
          manage();
          return listContactTemplates(input);
        case 'changeContactTemplate':
          manage();
          return changeContactTemplate(input, manage);
        case 'listContactImports':
          manage();
          return listContactImports(input,app);
        case 'pauseContactImportJob':
          manage();
          return changeContactJobState(input, true, manage, app);
        case 'resumeContactImportJob':
          manage();
          return changeContactJobState(input, false, manage, app);
        case 'previewContactJobRetry':
          manage();
          return previewContactJobRetry(input, app);
        case 'retryContactImportJob':
          manage();
          return retryContactImportJob(input, manage, app);
        case 'previewContactCorrections':
          manage();
          return previewContactCorrections(input,app);
        case 'importContactCorrections':
          manage();
          return importContactCorrections(input, manage, app);
        case 'createContactImportJob':
          manage();
          return createContactImportJob(input, manage, app);
        case 'listContactImportJobs':
          manage();
          return listContactImportJobs(input, app);
        case 'getContactImportJob':
          manage();
          return getContactImportJob(input, app);
        case 'cancelContactImportJob':
          manage();
          return cancelContactImportJob(input, manage, app);
        case 'getContactFailures':
          manage();
          return getContactFailures(input,app);
        case 'reportContactFailures':
          manage();
          return reportContactFailures(input, manage, app);
        case 'undoContactImport':
          manage();
          return undoContactImport(input, manage, app);
        case 'exportContactBundle':
          return exportContactBundle(input);
        case 'inspectContactImport':
          return inspectContactImport(input);
        case 'previewContactImport':
          return previewContactImport(input);
        case 'importContactBundle':
          manage();
          return importContactBundle(input, manage, app);
        case 'previewContactIds':
          return previewContactIds(input);
        case 'importContactIds':
          manage();
          return importContactIds(input, manage, app);
        case 'listManualContacts':
          return listManualContacts(input);
        case 'removeManualContacts':
          manage();
          return removeManualContacts(input, manage);
        case 'listContactLists':
          return listContactLists(input);
        case 'changeContactList':
          manage();
          return changeContactList(input, manage);
        case 'previewDirectoryPush':
          return write(async () => {
            const data = await audience(input);
            authorize();
            return data;
          });
        case 'createDirectoryPush':
          return createDirectory(input, app, authorize);
        case 'getPushCapabilities': {
          const a = account(input);
          check(['user', 'group', 'channel'].includes(input.scope), '无效推送范围');
          return getPushFormats(a.platform, a.botId, input.scope);
        }
        case 'createPush':
          return create(input, app, authorize);
        case 'getPush':
          return getPush(input, app);
        case 'listPushes':
          return pushPage(input, app);
        case 'cancelPush':
        case 'retryPush':
          return update(method, input, app, authorize);
        default:
          throw new ConsoleError('未知推送操作');
      }
    })
    .finally(() => jobs.delete(task));
  jobs.add(task);
  return task;
}
export function tickPushes() {
  if (!active || running) return running;
  running = (async () => {
    const { campaigns } = await sql();
    const paused = delayedAccounts();
    const row = await campaigns.findOne({
      attributes: ['id'],
      where: { ...(paused.length ? { owner: { [Op.notIn]: paused } } : {}), state: 'waiting', dueAt: { [Op.lte]: Date.now() } },
      order: [
        ['dueAt', 'ASC'],
        ['createdAt', 'ASC']
      ]
    });
    if (row) await deliver(String(row.get('id')));
  })().finally(() => {
    running = undefined;
  });
  return running;
}
export async function startPushes() {
  if (active) return;
  const { campaigns } = await sql();
  const interrupted = await campaigns.findAll({ attributes: ['id'], where: { state: 'sending' } });
  for (const row of interrupted)
    await mutate(String(row.get('id')), (job) => {
      for (const item of job.items) if (item.state === 'sending') mark(item, 'unconfirmed', '上次发送被中断，请核实后重试');
      return true;
    });
  await startContactImports();
  active = true;
  timer = setInterval(() => void tickPushes()?.catch(() => console.warn('[alemonjs-console] 推送队列处理失败')), 1000);
  timer.unref();
}
export async function stopPushes() {
  active = false;
  clearInterval(timer);
  await Promise.allSettled([...jobs, running, stopContactImports()]);
}
const descriptions = {
  listContactTemplates: '读取映射模板',
  changeContactTemplate: '保存或删除映射模板',
  listContactImports: '查询导入记录',
  pauseContactImportJob: '暂停导入任务',
  resumeContactImportJob: '继续导入任务',
  previewContactJobRetry: '预览失败任务重试',
  retryContactImportJob: '重试失败的后台导入',
  previewContactCorrections: '校验失败行修正',
  importContactCorrections: '重新导入所选失败行',
  createContactImportJob: '提交后台导入',
  listContactImportJobs: '查询后台导入列表',
  getContactImportJob: '查看后台导入进度',
  cancelContactImportJob: '取消后台导入',
  getContactFailures: '查询导入失败明细',
  reportContactFailures: '记录表格校验失败',
  undoContactImport: '撤销名单导入',
  exportContactBundle: '导出通讯录、分组与标签',
  inspectContactImport: '逐项检查导入数据',
  previewContactImport: '预览名单迁移',
  importContactBundle: '导入通讯录、分组与标签',
  previewContactIds: '批量识别好友和群 ID',
  importContactIds: '导入人工名单',
  listManualContacts: '查询人工名单',
  removeManualContacts: '移除人工名单条目',
  listContactLists: '读取通讯录分组和标签',
  changeContactList: '管理通讯录分组、标签及成员',
  getPushRate: '查询机器人推送频率',
  setPushRate: '设置机器人推送间隔及每分钟上限',
  previewDirectoryPush: '预览全部已同步好友或群聊',
  createDirectoryPush: '按已确认的完整名单分批创建推送',
  getPushCapabilities: '查询账号及目标范围支持的推送格式',
  createPush: '创建单发、批量或定时推送',
  getPush: '查询推送进度和目标回执',
  listPushes: '分页读取本插件推送记录',
  retryPush: '重试失败的推送目标',
  cancelPush: '取消尚未发送的推送目标'
};
const data = { type: 'string' as const, maxLength: 1048576 };
export const pushActions = Object.fromEntries(
  Object.entries(descriptions).map(([method, description]) => [
    method,
    {
      description,
      effect:
        method === 'getPushRate' ||
        method === 'listContactTemplates' ||
        method === 'listContactImports' ||
        method === 'previewContactJobRetry' ||
        method === 'previewContactCorrections' ||
        method === 'getContactImportJob' ||
        method === 'listContactImportJobs' ||
        method === 'getContactFailures' ||
        method === 'exportContactBundle' ||
        method === 'inspectContactImport' ||
        method === 'previewContactImport' ||
        method === 'previewContactIds' ||
        method === 'listManualContacts' ||
        method === 'listContactLists' ||
        method === 'previewDirectoryPush' ||
        method === 'getPushCapabilities' ||
        method === 'getPush' ||
        method === 'listPushes'
          ? ('read' as const)
          : ('write' as const),
      inputSchema: {
        type: 'object' as const,
        properties: {
          json:
            method === 'previewContactCorrections' ||
            method === 'importContactCorrections' ||
            method === 'createContactImportJob' ||
            method === 'reportContactFailures' ||
            method === 'inspectContactImport' ||
            method === 'previewContactImport' ||
            method === 'importContactBundle'
              ? { ...data, maxLength: 17 * 1024 * 1024 }
              : data
        },
        additionalProperties: false as const,
        required: ['json']
      },
      outputSchema: { type: 'string' as const },
      authorize: (_: unknown, c: { callerApp?: string }) => !!c.callerApp && permitted(c.callerApp),
      handler: async (input: unknown, c: { callerApp?: string }) =>
        JSON.stringify(await pushCall(method as Method, JSON.parse((input as { json: string }).json), c.callerApp ?? ''))
    }
  ])
);
