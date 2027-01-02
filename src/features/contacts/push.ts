import { socialContacts } from '../../infrastructure/social-contacts.js';
import { observingSends, sendWithHistory } from './outgoing.js';
import { recordChat, roomKey } from './chat.js';
import { collecting } from '../../app/config.js';
import { liveRoute, routable, type BotRoute } from '../../infrastructure/routing.js';
import {
  dispatchReports,
  reportAllowed,
  getContactSyncReportRetention,
  setContactSyncReportRetention,
  exportContactSyncReportArchive,
  cleanContactSyncReports,
  getContactSyncReportSchedule,
  setContactSyncReportSchedule,
  listContactSyncReports,
  getContactSyncReport,
  retryContactSyncReport
} from './report-schedule.js';
import { notificationReportTables } from './notification-report.js';
import {
  listContactSyncNotifications,
  getContactSyncNotificationStats,
  exportContactSyncNotifications,
  retryContactSyncNotifications,
  getContactSyncNotificationRetention,
  setContactSyncNotificationRetention
} from './notification-history.js';
import {
  getContactSyncNotification,
  sendNotification,
  type Submit,
  listContactSyncSenders,
  getContactSyncNotifications,
  setContactSyncNotifications,
  dispatchNotifications,
  noticeAllowed,
  type NoticeRef
} from './notifications.js';
import { getContactSyncPolicy, setContactSyncPolicy, getContactSyncStatus, controlSync, listContactSyncAlerts } from './policy.js';
import { listContactSyncRecords, getContactSyncDetails, undoContactSync } from './sync-log.js';
import { resolveContactConflicts, listContactConflicts, getContactProfile, updateContactProfile } from './profile.js';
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
import { Op, fn, col, type Model } from 'sequelize';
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
import { knownDirectory, previewContactIds, importContactIds, listManualContacts, removeManualContacts } from './manual.js';
import { isPluginCaller, account, owner, hash, validId, type Account } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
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
import { applyEvidence, receiptSignal } from './relationship.js';
import { available, verifyDirectory, wakeSync } from './worker.js';

export type PushPlan = { name: string; days: number; times: number };
export type PushInput = Account & {
  replyKey?:string;
  plan?: PushPlan;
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
  inFlight?: boolean;
  waitingForBot?: boolean;
  attempts: number;
  automatic: number;
  confirmed: number;
  total: number;
  nextAt: number;
  error: string;
  history: { at: number; state: State; detail: string }[];
};
type Job = Account & {
  replyKey?:string;
  replyId?:string;
  source?: 'chat';
  paused?: boolean;
  controlVersion?: number;
  recoveredAt?: number;
  plan?: PushPlan & { root: string; occurrence: number };
  notice?: NoticeRef;
  requestId: string;
  app?: string;
  createdAt: number;
  scheduleAt: number;
  maxRetries: number;
  types: string[];
  audience?: { kind: DirectoryQuery['kind']; labels: string[]; excluded: number; tagMode: 'all' | 'any'; batch: number; batches: number };
  blocks?: ReplyBlock[];
  savedMessage?: ReplyBlock[];
  revision: number;
  items: Delivery[];
};
export type PushRecord = Omit<Job, 'blocks' | 'savedMessage'> & { state: string };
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
  | 'exportContactSyncNotificationReport'
  | 'getContactSyncReportRetention'
  | 'setContactSyncReportRetention'
  | 'exportContactSyncReportArchive'
  | 'cleanContactSyncReports'
  | 'getContactSyncReportSchedule'
  | 'setContactSyncReportSchedule'
  | 'listContactSyncReports'
  | 'getContactSyncReport'
  | 'retryContactSyncReport'
  | 'getContactSyncNotificationStats'
  | 'exportContactSyncNotifications'
  | 'retryContactSyncNotifications'
  | 'getContactSyncNotificationRetention'
  | 'setContactSyncNotificationRetention'
  | 'listContactSyncNotifications'
  | 'getContactSyncNotification'
  | 'testContactSyncNotification'
  | 'retryContactSyncNotification'
  | 'listContactSyncSenders'
  | 'getContactSyncNotifications'
  | 'setContactSyncNotifications'
  | 'getContactSyncPolicy'
  | 'setContactSyncPolicy'
  | 'getContactSyncStatus'
  | 'retryContactSync'
  | 'acknowledgeContactSyncAlert'
  | 'listContactSyncAlerts'
  | 'resolveContactConflicts'
  | 'listContactSyncRecords'
  | 'getContactSyncDetails'
  | 'undoContactSync'
  | 'listContactConflicts'
  | 'getContactProfile'
  | 'updateContactProfile'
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
  | 'deletePushHistory'
  | 'listPushes'
  | 'retryPush'
  | 'cancelPush';
const jobs = new Set<Promise<unknown>>();
let startedAt = 0;
let active = false,
  timer: NodeJS.Timeout | undefined,
  running: Promise<void> | undefined;
// Chat uses the durable delivery queue. Filter before pagination using the indexed caller column.
const chatCaller = hash('console-chat');
const pushHistory = { caller: { [Op.ne]: chatCaller } };
const callerKey = (app?: string) => (app ? hash('plugin', app) : hash('panel'));
const jobId = (a: Account, app: string | undefined, requestId: string) => hash(owner(a), callerKey(app), requestId);
function decode(row: Model): Job {
  return JSON.parse(String(row.get('payload')));
}
function view(j: Job): PushRecord {
  const { blocks, savedMessage, ...data } = j;
  const states = new Set(j.items.map((i) => i.state));
  const state = j.paused && (states.has('waiting') || states.has('sending')) ? 'paused' : states.has('sending')
    ? 'sending'
    : states.has('waiting')
    ? j.scheduleAt > Date.now()
      ? 'scheduled'
      : 'pending'
    : states.size === 1
    ? j.items[0].state
    : 'partial';
  return { ...data, state, recoveredAt: j.recoveredAt ?? (j.createdAt < startedAt && j.scheduleAt < startedAt && states.has('waiting') && !j.paused ? startedAt : undefined) };
}
function fields(j: Job) {
  const waiting = j.items.filter((i) => i.state === 'waiting');
  const state = j.items.some((i) => i.state === 'sending') ? 'sending' : waiting.length ? (j.paused ? 'paused' : 'waiting') : 'done';
  if (j.items.every(i => i.state === 'confirmed' || i.state === 'cancelled')) {
    if (!j.notice && (!j.audience || j.audience.batch === 1) && j.blocks) j.savedMessage = j.blocks;
    delete j.blocks;
  }
  return { revision: j.revision, state, dueAt: waiting.length ? Math.min(...waiting.map((i) => i.nextAt)) : 0, payload: JSON.stringify(j) };
}
function mark(item: Delivery, state: State, detail = '') {
  item.state = state;
  delete item.waitingForBot;
  if (state !== 'sending') delete item.inFlight;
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
class DeliveryRefused extends Error {}
export const delivery = {
  async online(j: Job, refresh = true, strict = false) {
    if (j.app && !available(j)) return false;
    let bots: BotRoute[];
    try {
      bots = (await platform.social({ op: 'bots', refresh })) as BotRoute[];
    } catch (error) {
      if (strict && !j.app && !j.notice) return false;
      throw error;
    }
    // Event-only adapters may have no connection snapshot for an observed plugin account.
    if (j.app && !bots.some((b) => b.Platform === j.platform)) return true;
    const ok = routable(bots, j.platform, j.botId);
    if (strict && refresh && !ok && bots.some(b => b.Platform === j.platform && String(b.BotId) === j.botId && liveRoute(b))) {
      throw new Error('账号路由不唯一');
    }
    return ok;
  },
  interpret(j: Account & { replyId?: string }, target: SocialDestination, receipt: { code: number }, started: number) {
    if (receipt.code === ResultCode.Ok) return true;
    if (j.replyId) return false;
    const signal = receiptSignal(j, target, receipt);
    if (!signal) return false;
    const detail = signal === 'denied' ? '目标禁止主动消息' : target.scope === 'user' ? '已不是好友' : '机器人已不在群内';
    try {
      applyEvidence(j, target, signal, started);
    } catch {
      console.warn('[alemonjs-console] 目标关系回执写入失败');
    }
    throw new DeliveryRefused(detail);
  },
  async prepare(j: Job, target: SocialDestination) {
    const api = useSocial({ Platform: j.platform, BotId: j.botId })[0];
    const parts = await api.prepare(target, j.blocks!);
    return parts.map((part,index) => async () => {
      const started = Date.now();
      const receipt = await (j.replyId && index===0 ? Reflect.apply(api.send, api, [target, part, { replyId: j.replyId }]) : api.send(target, part));
      return delivery.interpret(j, target, receipt, started);
    });
  }
};
const offlineUntil = new Map<string, number>();
const connectionWait = 15000;
async function deliver(id: string) {
  if (!active) return;
  let index = -1;
  const claimed = await mutate(id, (j) => {
    if (!active || j.paused || j.items.some((i) => i.state === 'sending')) return false;
    index = j.items.findIndex((i) => i.state === 'waiting' && i.nextAt <= Date.now());
    if (index < 0) return false;
    const item = j.items[index];
    item.attempts++;
    mark(item, 'sending');
    item.inFlight = false;
    return true;
  });
  if (!claimed) return;
  const item = claimed.items[index];
  const authorized = () => claimed.app === undefined || isPluginCaller(claimed.app);
  let denied = '';
  const allowed = async () => {
    denied = socialContacts.reason(claimed,item.target);
    if(denied)throw Error(denied);
  };
  let offline = false, interrupted = false;
  const ensureOnline = async (cached = false) => {
    if (cached && await delivery.online(claimed, false, true)) return;
    if (await delivery.online(claimed, true, true)) {
      offlineUntil.delete(owner(claimed));
      return;
    }
    // Keep plugin callers' bounded retries and system notifications' failover semantics.
    offline = !claimed.app && !claimed.notice;
    throw Error();
  };
  let attempted = false,
    error = '账号离线或无法唯一定位';
  try {
    if (!authorized()) {
      error = '调用来源无效';
      throw Error();
    }
    await allowed();
    // Only local text preparation may use an observed connection. Each actual
    // bubble below always refreshes, including after a wait or account change.
    const cached = claimed.items.length > 1 && claimed.types.every((type) => type === 'text');
    await ensureOnline(cached);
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
        error = '服务停止或调用来源无效';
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
      // Media preparation and earlier bubbles can outlive a connection.
      error = '账号离线或无法唯一定位';
      await ensureOnline();
      if (claimed.notice && !(await (claimed.notice.report ? reportAllowed : noticeAllowed)(claimed.notice, claimed.requestId))) {
        error = claimed.notice.report ? '报表计划已变化或已停用' : '同步通知已失效';
        throw Error();
      }
      if (!active || !authorized()) {
        error = '服务停止或调用来源无效';
        throw Error();
      }
      await allowed();
      // Persist the uncertainty boundary before handing a bubble to the adapter.
      const checkpoint = await mutate(id, j => {
        const live = j.items[index];
        check(live.state === 'sending' && live.attempts === item.attempts, '推送状态不匹配');
        if (j.paused || !active) { interrupted = true; return false; }
        live.inFlight = true;
        return true;
      });
      if (!checkpoint || !active || !authorized()) throw Error();
      await allowed();
      attempted = true;
      const sent = await sendWithHistory(claimed.source === 'chat' ? 'console:' + id : undefined,
        parts.length === 1 ? claimed.blocks!.flatMap(block => block.type === 'image' ? [block.image] : []) : [], parts[k]);
      if (!sent) throw Error();
      // Acknowledge each bubble separately. Do not repeat a confirmed prefix.
      await mutate(id, (j) => {
        const live = j.items[index];
        check(live.state === 'sending' && live.attempts === item.attempts, '推送状态不匹配');
        live.inFlight = false;
        live.confirmed = k + 1;
        if (live.confirmed === parts.length) mark(live, 'confirmed');
        return true;
      });
      attempted = false;
    }
  } catch (cause) {
    if (attempted && !claimed.replyId && !item.target.topic) {
      try {
        verifyDirectory(claimed, item.target.scope);
      } catch {
        console.warn('[alemonjs-console] 联系人核实排队失败');
      }
    }
    await mutate(id, (j) => {
      const live = j.items[index];
      if (live.state !== 'sending') return false;
      if (cause instanceof DeliveryRefused) mark(live, 'failed', cause.message);
      else if (attempted) mark(live, 'unconfirmed', '平台未完整确认，重试可能重复发送');
      else if (denied) mark(live,'failed',denied);
      else if (authorized() && (!active || j.paused || offline || interrupted)) {
        if (live.confirmed === item.confirmed) live.attempts--;
        live.nextAt = Date.now() + (offline ? connectionWait : 0);
        mark(live, 'waiting', offline ? '等待机器人上线' : j.paused ? '任务已暂停' : '服务重载，等待续发');
        if (offline) {
          live.waitingForBot = true;
          offlineUntil.set(owner(j), live.nextAt);
        }
      } else if (authorized() && live.automatic < j.maxRetries) {
        live.nextAt = Date.now() + 30000 * 2 ** live.automatic++;
        mark(live, 'waiting', error);
      } else mark(live, 'failed', error);
      return true;
    });
  }
  try {
    const result=(await load(id)).items[index];
    if(result.state==='confirmed'||result.state==='failed'||result.state==='unconfirmed'){
      if (!observingSends() && claimed.source !== 'chat' && result.state === 'confirmed' && collecting('recent') && claimed.items.length === 1 && claimed.blocks && !claimed.notice) {
        await archiveOutgoing(claimed, id).catch(() => console.warn('[alemonjs-console] 发件记录写入失败'));
      }
      socialContacts.recordDelivery(claimed,item.target,{at:Date.now(),state:result.state,detail:result.error||''});
    }
  } catch {console.warn('[alemonjs-console] 推送结果同步失败')}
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
    list.some((t) => t.scope === 'user'||t.scope==='direct')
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
  const data = await knownDirectory(a, input.kind, transaction);
  const candidates=data.items.filter(x=>!x.server);
  const targets=candidates.filter(x=>!socialContacts.blocked(x.reach));
  check(!candidates.length||targets.length,'所有目标均已解除关系或禁止主动消息');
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
    excluded: excluded+candidates.length-targets.length,
    partial,
    count: items.length,
    updatedAt: data.updatedAt,
    snapshot: hash(a, input.kind, partial, items.map((x) => x.id).sort(), ...filterKey(filter))
  };
}
function readPlan(input: Options, app?: string) {
  const plan = input.plan;
  if (plan === undefined) return;
  check(!app && plan && typeof plan.name === 'string' && plan.name.trim().length <= 80, '任务名称最多 80 字');
  const { days, times } = plan;
  check(Number.isInteger(times) && times >= 1 && times <= 52 && (times === 1 ? days === 0 : [1, 7].includes(days)), '请选择单次、每天或每周，最多 52 次');
  check(times === 1 || (!!input.scheduleAt && input.scheduleAt + (times-1)*days*86400000 <= 8640000000000000), '周期推送需要首次发送时间');
  return { name: plan.name.trim(), days, times };
}

const occurrenceId = (root:string, n:number) => n ? 'repeat-' + hash(root,n) : root;
const partId = (root:string, n:number) => n ? 'batch-' + hash(root,n) : root;

// Every occurrence uses the regular durable queue. Roll back the entire series on any conflict.
async function insertRuns(j: Job, root: string, plan: PushPlan | undefined, fingerprint: string, authorize:()=>void, transaction: import('sequelize').Transaction) {
  const { campaigns } = await sql();
  const times = plan?.times ?? 1;
  const batches = j.audience?.batches ?? 1;
  if (plan && times > 1) {
    check(j.scheduleAt > Date.now(), '首次发送时间必须晚于当前时间');
    check(times * batches <= 1000 && Buffer.byteLength(JSON.stringify(j)) * batches * times <= 64*1024*1024, '周期计划过大，请减少重复次数或分组发送');
  }
  for (let n=0;n<times;n++) {
    const scheduleAt = j.scheduleAt + n*(plan?.days ?? 0)*86400000;
    const requestId = partId(occurrenceId(root,n), (j.audience?.batch ?? 1)-1);
    const run: Job = {...j, requestId, scheduleAt,
      ...(plan && {plan:{...plan,root,occurrence:n+1}}),
      items:j.items.map(item=>({...item,nextAt:scheduleAt || j.createdAt}))
    };
    authorize();
    await campaigns.create({ id:jobId(j,j.app,requestId), owner:owner(j), caller:j.source === 'chat' ? chatCaller : callerKey(j.app),
      createdAt:j.createdAt, fingerprint:n ? 'run:'+fingerprint.slice(0,56)+':'+n : fingerprint, ...fields(run) },{transaction});
    if (run.source === 'chat' && collecting('recent')) {
      await archiveOutgoing(run, jobId(j, j.app, requestId), transaction);
    }
  }
  authorize();
}

export async function cancelSeries(input: PushChange, authorize:()=>void) {
  return changeSeries(input, authorize, 'cancelSeries');
}

// A single transaction covers every directory batch and every scheduled occurrence.
// Progress writes do not invalidate a pause click, but stale controls cannot undo newer ones.
export async function changeSeries(input: PushChange & { controlVersion?: number }, authorize:()=>void,
  action: 'cancelSeries' | 'pausePush' | 'resumePush') {
  const control = action !== 'cancelSeries';
  const pause = action === 'pausePush';
  const a=account(input);
  check(input.confirm===true && validId(input.requestId) && Number.isInteger(control ? input.controlVersion : input.revision), '需要确认当前推送任务');
  const {db,campaigns}=await sql();
  return write(()=>db.transaction(async transaction=>{
    const selected=await campaigns.findByPk(jobId(a,undefined,input.requestId),{transaction});
    check(selected,'任务不存在',404);
    const current=decode(selected);
    const plan=current.plan;
    check(!current.notice && !current.app && (current.audience?.batch ?? 1) === 1, '不支持操作此任务');
    if (control) {
      check((current.controlVersion ?? 0) === input.controlVersion && !!current.paused !== pause, '任务状态已变化，请刷新', 409);
    } else check(plan && plan.times>1 && current.revision===input.revision,'计划已变化，请刷新',409);
    const ids:string[]=[];
    for(let n=0;n<(plan?.times ?? 1);n++) for(let i=0;i<(current.audience?.batches ?? 1);i++)
      ids.push(jobId(a,undefined,partId(occurrenceId(plan?.root ?? current.requestId,n),i)));
    let stopped=0;
    for(let i=0;i<ids.length;i+=100){
      const rows=await campaigns.findAll({where:{id:ids.slice(i,i+100)},transaction});
      for (const row of rows) {
        const job=decode(row);
        check(job.plan?.root === plan?.root && !job.notice && !job.app, '任务批次不匹配', 409);
        authorize();
        if (control) {
          job.paused = pause;
          job.controlVersion = (job.controlVersion ?? 0) + 1;
          for (const item of job.items) {
            if (item.state === 'sending' || item.state === 'waiting') stopped++;
            if (!pause && item.state === 'waiting' && item.error === '任务已暂停') item.error = '';
          }
        } else {
          if (!job.items.some(x=>x.state==='waiting')) continue;
          for(const item of job.items) if(item.state==='waiting'){mark(item,'cancelled','已停止周期计划'); stopped++;}
        }
        const revision=job.revision++;
        const [changed]=await campaigns.update(fields(job),{where:{id:row.get('id'), revision}, transaction});
        check(changed===1,'发送进度已变化，请刷新',409);
      }
    }
    authorize();
    if (control) check(stopped > 0 || !pause, '任务已经结束', 409);
    return {stopped};
  }));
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
  const plan = readPlan(input,app);
  const fingerprint = hash('directory', requestId, input.kind, snapshot, count, topic, blocks, scheduleAt, maxRetries, ...filterKey(input), ...(plan ? [plan] : []));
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
          await insertRuns(j, requestId, plan, fingerprint, authorize, transaction);
        }
      }
      authorize();
      return { requestId, count, batchIds: Array.from({ length: Math.ceil(count / 100) }, (_, i) => batchId(i)), duplicate: !!first };
    })
  );
}
function archiveOutgoing(job: Job, id: string, transaction?: import('sequelize').Transaction) {
  const destination = job.items[0].target;
  const scope = destination.scope === 'user' || destination.scope === 'direct' ? 'user' : 'group';
  const buttonGroups: import('./chat.js').ButtonPreview[] = [];
  let text = '';
  for (const block of job.blocks!) {
    if (block.type === 'buttons') {
      let start = 0;
      const rows = (block.rowSizes ?? [block.items.length]).map(size => {
        const row = block.items.slice(start, start + size).map(item => item.label + (item.kind === 'link' ? ' ↗' : ''));
        start += size;
        return row;
      });
      buttonGroups.push({ offset: text.length, rows });
    }
    text += summary(block);
  }
  function summary(block: ReplyBlock) {
    switch (block.type) {
      case 'text': return block.text;
      case 'image': return '';
      case 'mention': return '@' + (block.userId || '成员') + ' ';
      case 'link': return block.text + ' ' + block.url;
      case 'markdown': return block.text || '[Markdown]';
      case 'audio': return '[语音]';
      case 'video': return '[视频]';
      case 'attachment': return '[文件]';
      case 'buttons': return '[按钮]';
      case 'canvas': return '[设计图]';
      default: return '[消息卡片]';
    }
  }
  return recordChat({
    platform: job.platform, botId: job.botId, scope, id: destination.id, destination
  }, {
    ConsoleMulti:job.blocks!.some(b=>b.newBubble), ConsoleQuote:job.replyKey, IsBot: true, UserId: job.botId, MessageId: 'console:' + id, MessageText: text,
    MessageMedia: job.blocks!.flatMap(block => block.type === 'image' ? [{ Type: 'image', Asset: block.image }] : [])
  }, job.source === 'chat' ? { transaction, jobId: id } : undefined, undefined, buttonGroups);
}

async function create(input: PushInput, app?: string, authorize: () => void = () => {}, notice?: NoticeRef, source?: 'chat') {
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
  const plan = readPlan(input,app);
  const replyKey=source==='chat'?input.replyKey:undefined;
  const fingerprint = hash(list, blocks, ...(replyKey?[replyKey]:[]), scheduleAt, maxRetries, ...(source ? [source] : []), ...(plan ? [plan,requestId] : []));
  const { campaigns, pushes, db } = await sql();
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
    if(replyKey) {
      check(typeof replyKey==='string' && /^\d{13}-[a-f0-9]{64}$/.test(replyKey) && list.length===1,'无效引用');
      const destination=list[0];
      const scope=['user','direct'].includes(destination.scope)?'user':'group';
      const [at,eventId]=replyKey.split('-');
      const original=await (await sql()).chatMessages.findOne({where:{id:eventId,at:Number(at),room:roomKey({...a,scope,id:destination.id,destination})}});
      check(original,'原消息不存在或已过期');
      j.replyKey=replyKey;
      const {platformId}=JSON.parse(String(original.get('body')));
      if(platformId && ['icqq','feishu','slack','matrix','mattermost','whatsapp','teams','onebot','qq-bot'].includes(a.platform)) {
        // Older hosts still send the visible quotation included by the editor.
        const social=useSocial({Platform:a.platform,BotId:a.botId})[0];
        if(Reflect.get(social,'supportsReply')===true) j.replyId=platformId;
      }
    }
    authorize();
    for(const item of j.items){
      const denial=socialContacts.reason(a,item.target);
      if(denial)mark(item,'failed',denial);
    }
    authorize();
    if (source) {
      check(!plan && !scheduleAt && !app && !notice && list.length === 1, '聊天仅支持即时单目标发送');
      j.source = source;
    }
    if (notice) j.notice = notice;
    await db.transaction(transaction=>insertRuns(j,requestId,plan,fingerprint,authorize,transaction));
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
    check(!job.paused || method !== 'retryPush', '请先继续推送再重试');
    check(!job.notice || method !== 'retryPush', job.notice?.report ? '请在定时报表记录中重试' : '请在同步通知记录中重试');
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
// The panel groups directory batches. Plugin APIs keep their original per-job revisions.
export type PushMail = PushRecord & {
  message?: ReplyBlock[];
  batches: PushRecord[];
  runs?: { id:string; number: number; state: string; due: number }[];
};
type MailQuery = PushList & { after?:string; tasks?: boolean; category?:string; search?:string; selectedRun?:string };
async function mailGroups(input: MailQuery, transaction?: import('sequelize').Transaction) {
  const { campaigns } = await sql();
  const where = {
    ...pushHistory,
    ...(input.platform !== undefined || input.botId !== undefined ? { owner: owner(account(input)) } : {})
  };
  // The directory fingerprint includes the original request ID. Independent sends can
  // share a fingerprint, so verify their batch metadata before combining them.
  const rows = await campaigns.findAll({
    where, transaction,
    attributes: ['id', 'owner', 'caller', 'createdAt', 'fingerprint', 'state','dueAt'],
    order: [['createdAt', 'DESC'], ['id', 'ASC']]
  });
  const candidates = new Map<string, string[]>();
  for (const row of rows) {
    const key = JSON.stringify(['owner', 'caller', 'createdAt', 'fingerprint'].map(field => row.get(field)));
    const ids = candidates.get(key) ?? [];
    ids.push(String(row.get('id')));
    candidates.set(key, ids);
  }
  const groups: string[][] = [];
  for (const ids of candidates.values()) {
    if (ids.length === 1) {
      groups.push(ids);
      continue;
    }
    const batches: string[] = [];
    for (const row of await campaigns.findAll({ transaction, where: { id: ids } })) {
      const job = decode(row);
      if (job.audience) batches[job.audience.batch - 1] = String(row.get('id'));
      else groups.push([String(row.get('id'))]);
    }
    if (batches.length) groups.push(batches.filter(Boolean));
  }
  const completed = new Map<string,string[]>();
  const runs = new Map<string,NonNullable<PushMail['runs']>>();
  let filtered = groups;
  if(input.tasks===true){
    // The first run keeps the original idempotency fingerprint. Subsequent runs
    // use its prefix and run number, so task pagination only reads queue metadata.
    const meta=new Map(rows.map(row=>[String(row.get('id')),row]));
    const series=new Map<string,{number:number;ids:string[];state:string;due:number}[]>();
    const now=Date.now();
    for(const ids of groups){
      const row=meta.get(ids[0])!;
      const fp=String(row.get('fingerprint'));
      const marker=/^run:([0-9a-f]{56}):(\d+)$/.exec(fp);
      const key=JSON.stringify([row.get('owner'),row.get('caller'),row.get('createdAt'),marker?.[1] ?? fp.slice(0,56)]);
      const items=ids.map(id=>meta.get(id)!);
      const due=Math.min(...items.filter(x=>x.get('state')==='waiting').map(x=>Number(x.get('dueAt'))));
      const state=items.some(x=>x.get('state')==='paused')?'paused':items.some(x=>x.get('state')==='sending')?'sending':!Number.isFinite(due)?'done':due>now?'scheduled':'pending';
      const entries=series.get(key)??[];
      entries.push({number:marker?Number(marker[2])+1:1,ids,state,due:Number.isFinite(due)?due:0});
      series.set(key,entries);
    }
    filtered=[];
    const term=typeof input.search==='string'?input.search.trim().toLowerCase().slice(0,120):'';
    for(const entries of series.values()){
      entries.sort((x,y)=>x.number-y.number);
      if (transaction && entries.every(e=>e.state==='done')) {
        if (entries.every(e=>e.number===1)) {
          for (const entry of entries) completed.set(entry.ids[0],entry.ids);
        } else {
          const ids = entries.flatMap(entry=>entry.ids);
          for (const entry of entries) completed.set(entry.ids[0],ids);
        }
      }
      if(input.category==='planned' && !entries.some(e=>e.state!=='done'))continue;
      if(input.category==='done' && entries.some(e=>e.state!=='done'))continue;
      if(entries.length===1 || entries.every(e=>e.number===1)){
        filtered.push(...entries.map(e=>e.ids));continue;
      }
      const selected=entries.find(e=>e.ids[0]===input.selectedRun) ?? entries.find(e=>e.state!=='done') ?? entries[entries.length-1];
      runs.set(selected.ids[0],entries.map(({number,state,due,ids})=>({number,state,due,id:ids[0]})));
      filtered.push(selected.ids);
    }
    if(term){
      const matching=new Set<string>();
      for(let i=0;i<filtered.length;i+=100){
        const part=filtered.slice(i,i+100).map(ids=>ids[0]);
        for(const row of await campaigns.findAll({where:{id:part}})){
          const j=decode(row);
          if([j.plan?.name,j.botId,j.platform,j.requestId,JSON.stringify(j.blocks??j.savedMessage??[])].join(' ').toLowerCase().includes(term))
            matching.add(String(row.get('id')));
        }
      }
      filtered=filtered.filter(ids=>matching.has(ids[0]));
    }
  }
  return { filtered, runs, completed };
}

async function deletePushHistory(input: Account & { confirm:boolean; records:{app?:string;requestId:string;createdAt:number}[] }, authorize:()=>void) {
  const a = account(input);
  check(input.confirm===true && Array.isArray(input.records) && input.records.length>0 && input.records.length<=50,'请选择 1 至 50 条已结束记录并确认删除');
  const {db,campaigns}=await sql();
  return write(()=>db.transaction(async transaction=>{
    const {completed}=await mailGroups({...a,tasks:true,category:'done'},transaction);
    const ids = new Set<string>();
    for (const record of input.records) {
      check(record && validId(record.requestId) && (record.app===undefined || typeof record.app==='string'),'记录参数无效');
      const id=jobId(a,record.app,record.requestId);
      const group=completed.get(id);
      check(group && !ids.has(id),'记录已变化或任务尚未结束，请刷新后重试');
      const row=await campaigns.findByPk(id,{transaction,attributes:['createdAt']});
      check(row && Number(row.get('createdAt'))===record.createdAt,'记录已变化，请刷新后重试');
      for(const key of group) ids.add(key);
    }
    authorize();
    const keys=[...ids];
    for(let i=0;i<keys.length;i+=200){
      const batch=keys.slice(i,i+200);
      const removed=await campaigns.destroy({transaction,where:{...pushHistory,owner:owner(a),state:'done',id:batch}});
      check(removed===batch.length,'发送状态已变化，请刷新后重试');
    }
    return {deleted:input.records.length};
  }));
}

export async function mailPage(input: PushList & { after?:string; tasks?: boolean; category?:string; search?:string; selectedRun?:string }) {
  const { limit = 10, offset = 0 } = input;
  check(Number.isInteger(limit) && limit >= 1 && limit <= 50 && Number.isSafeInteger(offset) && offset >= 0, '分页参数无效');
  const { campaigns } = await sql();
  const {filtered,runs}=await mailGroups(input);
  // Resolve the boundary inside this account's filtered series, never across owners.
  // Offset callers retain their original response shape.
  const { after } = input;
  const streaming = after !== undefined;
  check(!streaming || (typeof after === 'string' && after.length <= 256), '无效的推送游标');
  const boundary = after ? filtered.findIndex(ids => ids[0] === after || runs.get(ids[0])?.some(run => run.id === after)) : -1;
  const reset = !!after && boundary < 0;
  const start = streaming ? boundary + 1 : offset;
  const page = filtered.slice(start, start + limit);
  const records = new Map<string, Job>();
  const ids = page.flat();
  for (let i = 0; i < ids.length; i += 200) {
    for (const row of await campaigns.findAll({ where: { id: ids.slice(i, i + 200) } })) records.set(String(row.get('id')), decode(row));
  }
  const items = page.map(keys => {
    const jobs = keys.map(key => records.get(key)!);
    const root = jobs[0];
    const message = jobs.map(job => job.savedMessage ?? job.blocks).find(Boolean);
    return { ...view({ ...root, recoveredAt: Math.max(...jobs.map(job => job.recoveredAt ?? 0)) || undefined, items: jobs.flatMap(job => job.items) }), message, runs:runs.get(keys[0]), batches: jobs.map(view) };
  });
  const cursor = start + page.length < filtered.length ? page.at(-1)?.[0] : undefined;
  return { total: filtered.length, items, ...(streaming ? { cursor: cursor ?? '', reset } : {}) };
}

export async function pushPage(input: PushList, app?: string) {
  const { limit = 15, offset = 0 } = input;
  check(Number.isInteger(limit) && limit >= 1 && limit <= 50 && Number.isSafeInteger(offset) && offset >= 0, '分页参数无效');
  const where = {
    ...(app ? { caller: callerKey(app) } : pushHistory),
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
export async function controlChat(input: PushChange, destination: SocialDestination, retry: boolean, authorize: () => void) {
  const job = await load(jobId(account(input), undefined, input.requestId));
  const target = job.items[0]?.target;
  check(job.source === 'chat' && !job.app && job.items.length === 1 &&
    target.scope === destination.scope && target.id === destination.id &&
    target.guildId === destination.guildId && target.topic === destination.topic, '找不到该会话的消息', 404);
  return update(retry ? 'retryPush' : 'cancelPush', {
    platform: job.platform, botId: job.botId, requestId: job.requestId, revision: input.revision, index: 0,
    confirm: input.confirm, acceptDuplicateRisk: input.acceptDuplicateRisk
  }, undefined, authorize);
}
export function pushCall(method: Method, input: any, app?: string, authorize: () => void = () => {}, source?: 'chat') {
  check(active, '推送服务尚未启动', 503);
  check(input && typeof input === 'object', '参数无效');
  if (app !== undefined) check(isPluginCaller(app), '缺少插件调用来源', 403);
  const task = Promise.resolve()
    .then(async () => {
      authorize();
      switch (method) {
        case 'getPushRate':
          return getPushRate(input);
        case 'setPushRate':
          return setPushRate(input, authorize);
        case 'listContactTemplates':
          return listContactTemplates(input);
        case 'changeContactTemplate':
          return changeContactTemplate(input, authorize);
        case 'listContactImports':
          return listContactImports(input, app);
        case 'pauseContactImportJob':
          return changeContactJobState(input, true, authorize, app);
        case 'resumeContactImportJob':
          return changeContactJobState(input, false, authorize, app);
        case 'previewContactJobRetry':
          return previewContactJobRetry(input, app);
        case 'retryContactImportJob':
          return retryContactImportJob(input, authorize, app);
        case 'previewContactCorrections':
          return previewContactCorrections(input, app);
        case 'importContactCorrections':
          return importContactCorrections(input, authorize, app);
        case 'createContactImportJob':
          return createContactImportJob(input, authorize, app);
        case 'listContactImportJobs':
          return listContactImportJobs(input, app);
        case 'getContactImportJob':
          return getContactImportJob(input, app);
        case 'cancelContactImportJob':
          return cancelContactImportJob(input, authorize, app);
        case 'getContactFailures':
          return getContactFailures(input, app);
        case 'reportContactFailures':
          return reportContactFailures(input, authorize, app);
        case 'undoContactImport':
          return undoContactImport(input, authorize, app);
        case 'exportContactBundle':
          return exportContactBundle(input);
        case 'inspectContactImport':
          return inspectContactImport(input);
        case 'previewContactImport':
          return previewContactImport(input);
        case 'importContactBundle':
          return importContactBundle(input, authorize, app);
        case 'previewContactIds':
          return previewContactIds(input);
        case 'importContactIds':
          return importContactIds(input, authorize, app);
        case 'getContactSyncReportRetention':
          return getContactSyncReportRetention(input);
        case 'setContactSyncReportRetention':
          return setContactSyncReportRetention(input, authorize, app);
        case 'exportContactSyncReportArchive':
          return exportContactSyncReportArchive(input);
        case 'cleanContactSyncReports':
          return cleanContactSyncReports(input, authorize);
        case 'getContactSyncReportSchedule':
          return getContactSyncReportSchedule(input);
        case 'setContactSyncReportSchedule':
          return setContactSyncReportSchedule(input, authorize, app);
        case 'listContactSyncReports':
          return listContactSyncReports(input);
        case 'getContactSyncReport':
          return getContactSyncReport(input);
        case 'retryContactSyncReport':
          return retryContactSyncReport(input, authorize, app);
        case 'exportContactSyncNotificationReport':
          check(input.format === 'xlsx' || input.format === 'csv', '报表格式请选择 xlsx 或 csv');
          return notificationReportTables(input, await getContactSyncNotificationStats(input));
        case 'getContactSyncNotificationStats':
          return getContactSyncNotificationStats(input);
        case 'exportContactSyncNotifications':
          return exportContactSyncNotifications(input);
        case 'retryContactSyncNotifications':
          return retryContactSyncNotifications(input, submitNotification, authorize, app);
        case 'getContactSyncNotificationRetention':
          return getContactSyncNotificationRetention(input);
        case 'setContactSyncNotificationRetention':
          return setContactSyncNotificationRetention(input, authorize);
        case 'listContactSyncNotifications':
          return listContactSyncNotifications(input);
        case 'getContactSyncNotification':
          return getContactSyncNotification(input);
        case 'testContactSyncNotification':
        case 'retryContactSyncNotification':
          check('id' in input === (method === 'retryContactSyncNotification'), '通知操作参数无效');
          return sendNotification(input, submitNotification, authorize, app);
        case 'listContactSyncSenders':
          return listContactSyncSenders(input);
        case 'getContactSyncNotifications':
          return getContactSyncNotifications(input);
        case 'setContactSyncNotifications':
          return setContactSyncNotifications(input, authorize, app);
        case 'getContactSyncPolicy':
          return getContactSyncPolicy(input);
        case 'setContactSyncPolicy':
          return setContactSyncPolicy(input, authorize);
        case 'getContactSyncStatus':
          return getContactSyncStatus(input);
        case 'retryContactSync':
          return controlSync(input, true, authorize).then((s) => {
            wakeSync();
            return s;
          });
        case 'acknowledgeContactSyncAlert':
          return controlSync(input, false, authorize);
        case 'listContactSyncAlerts':
          return (await listContactSyncAlerts()).filter(row =>
            !input?.account || JSON.stringify([row.platform, String(row.botId)]) === input.account
          );
        case 'resolveContactConflicts':
          return resolveContactConflicts(input, authorize, app);
        case 'listContactSyncRecords':
          return listContactSyncRecords(input, app);
        case 'getContactSyncDetails':
          return getContactSyncDetails(input, app);
        case 'undoContactSync':
          return undoContactSync(input, authorize, app);
        case 'listContactConflicts':
          return listContactConflicts(input);
        case 'getContactProfile':
          return getContactProfile(input);
        case 'updateContactProfile':
          return updateContactProfile(input, authorize);
        case 'listManualContacts':
          return listManualContacts(input);
        case 'removeManualContacts':
          return removeManualContacts(input, authorize);
        case 'listContactLists':
          return listContactLists(input);
        case 'changeContactList':
          return changeContactList(input, authorize);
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
          check(['user', 'group', 'channel','direct'].includes(input.scope), '无效推送范围');
          return getPushFormats(a.platform, a.botId, input.scope);
        }
        case 'createPush':
          return create(input, app, authorize, undefined, source);
        case 'getPush':
          return getPush(input, app);
        case 'deletePushHistory':
          check(app === undefined,'仅控制台可删除记录',403);
          return deletePushHistory(input,authorize);
        case 'listPushes':
          if (!app && input.accountsOnly === true) {
            // Only fetch one payload per distinct owner, including offline robots.
            const { campaigns } = await sql();
            const owners = await campaigns.findAll({ attributes: [[fn('MIN', col('id')), 'id']], where: pushHistory, group: ['owner'] });
            const rows = await campaigns.findAll({ attributes: ['payload'], where: { id: owners.map(row => String(row.get('id'))) } });
            return rows.map(row => {
              const { platform, botId } = decode(row);
              return { platform, botId };
            });
          }
          return !app && input.grouped === true ? mailPage(input) : pushPage(input, app);
        case 'cancelPush':
        case 'retryPush':
          return update(method, input, app, authorize);
        default:
          throw new ConsoleError('未知推送操作');
      }
    })
    .then(result => {
      if (app !== undefined) authorize();
      return result;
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
    for (const [key, until] of offlineUntil) {
      if (until <= Date.now()) offlineUntil.delete(key);
      else paused.push(key);
    }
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
let noticeTimer: ReturnType<typeof setInterval> | undefined;
let notifying: Promise<void> | undefined;
const submitNotification: Submit = async (input, ref) => {
  check(active, '推送服务已停止');
  // Panel campaigns share the request ID namespace. Never reconcile a foreign receipt.
  const reconcile = (job: Job | PushRecord) => {
    const n = job.notice;
    if (
      !n ||
      n.directory !== ref.directory ||
      n.target !== ref.target ||
      n.incident !== ref.incident ||
      n.recovery !== ref.recovery ||
      n.report !== ref.report ||
      (n.job && n.job !== ref.job)
    )
      return null;
    return 'state' in job ? job : view(job);
  };
  const existing = await (await sql()).campaigns.findByPk(jobId(input, undefined, input.requestId));
  if (existing) return reconcile(decode(existing));
  try {
    return reconcile(await create(input, undefined, () => check(active, '推送服务已停止'), ref));
  } catch (error) {
    // A submission error may follow a successful enqueue. Verify the durable job first.
    if (!active) throw error;
    const saved = await (await sql()).campaigns.findByPk(jobId(input, undefined, input.requestId));
    return saved ? reconcile(decode(saved)) : null;
  }
};
export function tickNotifications(now = Date.now()) {
  if (!active || notifying) return notifying;
  notifying = dispatchNotifications(submitNotification, now).finally(() => {
    notifying = undefined;
  });
  return notifying;
}
let reporting: Promise<void> | undefined;
let reportTimer: ReturnType<typeof setInterval> | undefined;
export function tickReports(now = Date.now()) {
  if (!active || reporting) return reporting;
  reporting = dispatchReports(submitNotification, now).finally(() => {
    reporting = undefined;
  });
  return reporting;
}
export async function startPushes() {
  if (active) return;
  const { campaigns } = await sql();
  const interrupted = await campaigns.findAll({ attributes: ['id'], where: { state: 'sending' } });
  for (const row of interrupted)
    await mutate(String(row.get('id')), (job) => {
      job.recoveredAt = Date.now();
      for (const item of job.items) {
        if (item.state !== 'sending') continue;
        // Older versions have no checkpoint. Treat their in-progress sends conservatively.
        if (item.inFlight !== false) mark(item, 'unconfirmed', '上次发送被中断，请核实后重试');
        else mark(item, 'waiting', '服务已恢复，等待续发');
      }
      return true;
    });
  offlineUntil.clear();
  await startContactImports();
  startedAt = Date.now();
  active = true;
  timer = setInterval(() => void tickPushes()?.catch(() => console.warn('[alemonjs-console] 推送队列处理失败')), 1000);
  timer.unref();
  reportTimer = setInterval(() => void tickReports()?.catch(() => console.warn('[alemonjs-console] 报表任务检查失败')), 5000).unref();
  noticeTimer = setInterval(() => void tickNotifications()?.catch(() => console.warn('[alemonjs-console] 同步提醒检查失败')), 5000).unref();
}
export async function stopPushes() {
  active = false;
  clearInterval(timer);
  clearInterval(noticeTimer);
  clearInterval(reportTimer);
  await Promise.allSettled([...jobs, running, notifying, reporting, stopContactImports()]);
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
  exportContactSyncNotificationReport: '导出同步通知统计报表',
  getContactSyncReportRetention: '查询报表保留期',
  setContactSyncReportRetention: '设置报表保留期',
  exportContactSyncReportArchive: '分页归档报表和投递记录',
  cleanContactSyncReports: '清理过期报表',
  getContactSyncReportSchedule: '读取定时报表计划',
  setContactSyncReportSchedule: '保存定时报表计划',
  listContactSyncReports: '查询定时报表发送记录',
  getContactSyncReport: '读取定时报表快照',
  retryContactSyncReport: '重试定时报表失败对象',
  getContactSyncNotificationStats: '查询同步通知发送统计',
  exportContactSyncNotifications: '分页导出通知尝试明细',
  retryContactSyncNotifications: '批量重试失败通知',
  getContactSyncNotificationRetention: '读取通知记录保留期',
  setContactSyncNotificationRetention: '配置通知记录自动清理',
  listContactSyncNotifications: '分页查询同步通知记录',
  getContactSyncNotification: '查看通知投递及主备切换记录',
  testContactSyncNotification: '测试指定对象的通知通道',
  retryContactSyncNotification: '重试明确失败的通知',
  listContactSyncSenders: '查询通知发送账号及平台能力',
  getContactSyncNotifications: '查询同步通知配置',
  setContactSyncNotifications: '配置同步异常和恢复通知',
  getContactSyncPolicy: '查询自动同步策略',
  setContactSyncPolicy: '保存自动同步策略',
  getContactSyncStatus: '查询同步状态与重试排期',
  retryContactSync: '重新排期失败的目录',
  acknowledgeContactSyncAlert: '确认同步异常提醒',
  listContactSyncAlerts: '查询未确认同步告警',
  resolveContactConflicts: '批量核对平台与本地字段',
  listContactSyncRecords: '分页查询同步记录',
  getContactSyncDetails: '查询同步变更明细',
  undoContactSync: '撤销本地同步或批量核对',
  listContactConflicts: '分页查询通讯录本地字段与平台差异',
  getContactProfile: '读取平台和本地资料差异、分组和标签',
  updateContactProfile: '修改本地联系人资料、分组和标签',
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
        method === 'getContactSyncNotification' ||
        method === 'exportContactSyncNotificationReport' ||
        method === 'getContactSyncReportRetention' ||
        method === 'exportContactSyncReportArchive' ||
        method === 'getContactSyncReportSchedule' ||
        method === 'listContactSyncReports' ||
        method === 'getContactSyncReport' ||
        method === 'getContactSyncNotificationStats' ||
        method === 'exportContactSyncNotifications' ||
        method === 'getContactSyncNotificationRetention' ||
        method === 'listContactSyncNotifications' ||
        method === 'listContactSyncSenders' ||
        method === 'getContactSyncNotifications' ||
        method === 'getContactSyncPolicy' ||
        method === 'getContactSyncStatus' ||
        method === 'listContactSyncAlerts' ||
        method === 'listContactSyncRecords' ||
        method === 'getContactSyncDetails' ||
        method === 'listContactConflicts' ||
        method === 'getContactProfile' ||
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
            method === 'resolveContactConflicts' ||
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
      authorize: (_: unknown, c: { callerApp?: string }) => isPluginCaller(c.callerApp),
      handler: async (input: unknown, c: { callerApp?: string }) =>
        JSON.stringify(await pushCall(method as Method, JSON.parse((input as { json: string }).json), c.callerApp ?? ''))
    }
  ])
);
