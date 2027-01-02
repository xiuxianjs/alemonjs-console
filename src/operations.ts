import { archive } from './features/contacts/archive.js';
import { continuity, parseAddress } from './features/contacts/continuity.js';
import { account as chatAccount } from './infrastructure/storage.js';
import { readerIdentity } from './features/contacts/chat.js';
import { collecting } from './app/config.js';
import { manageStorage } from './app/storage-manager.js';
import { pluginSettings } from './app/settings.js';
import {panelWriter} from './engine/writer.js';
import {recentFlows, previewFlow,timerPanel} from './engine/workflow.js';
import {capabilities, flows, hookFile} from './engine/workflow-store.js';
import {eventNames, eventReplies} from './engine/event-replies.js';
import {content} from './engine/storage.js';
import { diagnoseSavedGroup } from './features/groups/diagnosis.js';
import { group, activeGroupReplies } from './features/groups/rules.js';
import { variableList } from './engine/replies.js';
import { migrateReplies, migrationState, removeLegacy } from './reply-migration.js';
import { robotStatus } from './features/runtime-status.js';
import {workflowHistory} from './features/workflows/history.js';
import {messageStats,statisticsAccounts} from './features/statistics/messages.js';
import {config} from './app/config.js';
import { cardSources } from './panel-access.js';
import { manageDrafts } from './features/contacts/operation-drafts.js';
import { changeSeries, controlChat, pushCall } from './features/contacts/push.js';
import { randomUUID } from 'node:crypto';
import { platform } from './infrastructure/platform.js';
import type Router from 'koa-router';
import { randomBytes } from 'node:crypto';
import { appendFileSync, createReadStream, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  requirePanelSession,
  check,
  ConsoleError,
  hash,
  home,
  assetFile,
  assetPattern,
  catalog,
  policies,
  validateBlocks,
  validateSocialBlocks,
  validateCanvas,
  renderPreview
} from 'alemonjs/panel';
import { exportEvents, planEvents, commitEvents, exportRules, planImport, commitImport } from './rule-transfer.js';

type Context = Router.RouterContext;
async function body(ctx: Context, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;

  check((ctx.request.length ?? 0) <= limit, '请求过大', 413);
  for await (const chunk of ctx.req) {
    size += chunk.length;
    check(size <= limit, '请求过大', 413);
    chunks.push(chunk);
  }

  return Buffer.concat(chunks);
}
function state() {
  const migration = { commands: migrationState('commands'), events: migrationState('events') };
  const rules = migration.commands.pending ? [] : content(true).rules;
  const responses = migration.events.pending ? [] : [...eventReplies(true).values()];
  const dir = join(home(), 'assets');
  const permissions = policies(true);
  let workflowError = '';
  const workflows = (() => {
    try {
      return flows(true);
    } catch {
      workflowError = 'workflows.json 无法读取，任务已暂停。请检查文件后刷新。';

      return [];
    }
  })();

  return {
    migration,
    revision: hash(JSON.stringify([rules, permissions, workflows, workflowError, responses, migration])),
    rules,
    permissions,
    workflows,
    responses,
    workflowError,
    eventNames,
    configuredHooks: workflows.filter((w) => w.trigger.kind === 'webhook' && existsSync(hookFile(w.id))).map((w) => w.id),
    actions: capabilities().map(({ id, app, title, example }) => ({ id, app, title, example })),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    commands: catalog(),
    variables: variableList(),
    assets: existsSync(dir) ? readdirSync(dir).filter((x) => assetPattern.test(x)) : []
  };
}

type Actor = ReturnType<typeof requirePanelSession>;
function can(actor: Actor, action: string) {
  return actor.administrator || actor.actions.includes(action);
}
export function directoryAccess(ctx: Context, accounts = false) {
  const actor = requirePanelSession(ctx);
  const pages = accounts ? ['friends', 'groups', 'recent', 'push'] : ['friends', 'groups', 'recent', 'push', 'requests'];
  check(
    pages.some((page) => can(actor, 'view.' + page)),
    '未授权通讯录',
    403
  );
  return actor;
}
function visibleState(actor: Actor) {
  const all = state();
  const view = (page: string) => can(actor, 'view.' + page);
  const flow = view('workflows');
  return {
    revision: all.revision,
    groupReplies: view('events') && view('moderation') && can(actor, 'groups.getGroupRules') ? activeGroupReplies() : undefined,
    migration: actor.administrator ? all.migration : undefined,
    legacyPending: {
      commands: view('commands') && all.migration.commands.pending,
      events: view('events') && all.migration.events.pending
    },
    rules: view('commands') ? all.rules : [],
    commands: view('app-commands') ? all.commands : [],
    permissions: view('app-commands') ? all.permissions : {},
    eventNames: view('events') ? all.eventNames : [],
    responses: view('events') ? all.responses : [],
    workflows: flow ? all.workflows : [],
    configuredHooks: flow ? all.configuredHooks : [],
    workflowError: flow ? all.workflowError : '',
    actions: flow ? all.actions : [],
    timezone: flow ? all.timezone : '',
    variables: flow || view('commands') || view('events') ? all.variables : [],
    assets: view('assets') ? all.assets : []
  };
}
function featureScope(op: string) {
  switch (op) {
    case 'sendUser':
    case 'sendGroup':
    case 'mediaInfo':
      return 'push.createPush';
    case 'friends':
    case 'requests':
      return 'view.' + op;
    case 'groups':
    case 'members':
    case 'channels':
      return 'view.groups';
    default:
      return 'social.' + op;
  }
}

const mutations = [
  'reply-migrate',
  'reply-remove-legacy',
  'rules',
  'rules-export',
  'rules-preview',
  'rules-import',
  'workflows',
  'rotate-hook',
  'event-reply',
  'events-export',
  'events-preview',
  'events-import',
  'permission',
  'upload'
];
export const panelEndpoints: Record<string, string> = {
  'GET /api/session': 'read',
  'GET /api/state': 'read',
  'GET /api/contacts': 'read',
  'POST /api/contacts': 'contacts.sync',
  'POST /api/chat-read': 'view.chat',
  'POST /api/chat-state': 'view.chat',
  'POST /api/flow-preview': 'flow-preview',
  'POST /api/message-preview': 'read',
  'POST /api/plugin-settings': 'read',
  'POST /api/storage': 'read',
  'POST /api/runtime-status': 'view.runtime',
  'POST /api/statistics': 'view.statistics',
  'POST /api/reply-diagnose': 'groups.getGroupRules',
  'POST /api/timer-ledger': 'flow-history',
  'POST /api/timer-recover': 'workflows',
  'POST /api/flow-history': 'flow-history',
  'POST /api/preview': 'view.assets',
  // Mixed endpoints authorize the parsed operation separately before dispatch.
  'POST /api/push': 'read',
  'POST /api/social': 'read',
  ...Object.fromEntries(
    mutations.map((action) => [
      'POST /api/' + action,
      action === 'reply-migrate' || action === 'reply-remove-legacy' ? 'read' : action === 'events-preview' ? 'events-import' : action === 'rules-preview' ? 'rules-import' : action
    ])
  )
};
async function change(ctx: Context, action: string) {
  const importingEvents = action === 'events-preview' || action === 'events-import';
  const limit = importingEvents || action === 'rules-preview' || action === 'rules-import' ? 33 : action === 'upload' ? 5 : 1;
  const input = await body(ctx, limit * 1024 * 1024);
  const actor = requirePanelSession(ctx, panelEndpoints['POST /api/' + action]);
  if (action === 'rules-preview' || action === 'rules-import') requirePanelSession(ctx, 'rules');
  if (importingEvents) requirePanelSession(ctx, 'event-reply');
  if (importingEvents || action === 'events-export') requirePanelSession(ctx, 'view.events');
  if (action === 'reply-migrate' || action === 'reply-remove-legacy') check(actor.administrator, '仅管理员可以迁移或删除旧文件', 403);
  const writer = panelWriter(ctx);
  // Revision check and commit run synchronously after the last await.
  const view = state();
  check(ctx.get('X-Console-Revision') === view.revision, '数据已更新，请刷新后重试', 409);
  if (action === 'rules' || action.startsWith('rules-')) check(!view.migration.commands.pending, '请先由管理员识别并迁移历史指令', 409);
  if (action === 'event-reply' || action.startsWith('events-')) check(!view.migration.events.pending, '请先由管理员识别并迁移历史事件', 409);
  const data = action === 'upload' ? {} : parse(input);
  if (data?.single === true && action === 'events-preview') {
    const bundle = data.bundle;
    check(Array.isArray(bundle?.responses) && bundle.responses.length === 1 && !('rules' in bundle), '请粘贴单条事件响应');
    const { responses, files } = planEvents(view.responses, {
      ...bundle, responses: [{ ...bundle.responses[0], event: data.event }]
    });
    return { item: responses[0], missing: [...files.keys()] };
  }
  if (data?.single === true && action === 'rules-preview') {
    check(Array.isArray(data.bundle?.rules) && data.bundle.rules.length === 1 && !('responses' in data.bundle), '请粘贴单条指令');
    const { rules, files } = planImport(view.rules, data.bundle);
    return { item: rules[0], missing: [...files.keys()] };
  }
  if (action === 'events-preview') return planEvents(view.responses, data.bundle).entries;
  if (action === 'rules-preview') return planImport(view.rules, data.bundle).entries;

  mkdirSync(home(), { recursive: true, mode: 0o700 });
  const audit = (status: string) =>
    appendFileSync(
      join(home(), 'audit.jsonl'),
      JSON.stringify({ time: new Date().toISOString(), action, status, actor: actor.id.slice(0, 24) }) + '\n',
      { mode: 0o600 }
    );
  audit('start');
  let uploaded: string | undefined;
  try {
    if (action === 'rotate-hook') {
      check(
        view.workflows.some((w) => w.id === data.id && w.trigger.kind === 'webhook'),
        '请先保存 Webhook 任务'
      );
      const secret = randomBytes(32).toString('base64url');

      writer.setHook(data.id, secret);
      audit('ok');

      return { secret };
    }
    if (action === 'reply-migrate') {
      migrateReplies(data.kind);
    } else if (action === 'reply-remove-legacy') {
      check(data.confirm === true, '请确认删除旧文件');
      removeLegacy(data.kind, data.id);
    } else if (action === 'upload') {
      uploaded = writer.upload(input);
    } else if (action === 'workflows') {
      check(!view.workflowError, view.workflowError, 409);
      writer.saveFlows(data);
    } else if (action === 'permission') {
      check(
        view.commands.some((c) => c.id === data.id) || (data.permission === null && Object.hasOwn(view.permissions, data.id)),
        '指令已经变化，请刷新'
      );
      writer.setPolicy(data.id, data.permission);
    } else if (action === 'event-reply') {
      writer.saveEventReply(data);
    } else if (action === 'events-export') {
      const bundle = exportEvents(view.responses, data.events);
      audit('ok');
      return bundle;
    } else if (action === 'events-import') {
      commitEvents(view.responses, data.bundle, data.replace, writer);
    } else if (action === 'rules-export') {
      const bundle = exportRules(view.rules, data.triggers);
      audit('ok');
      return bundle;
    } else if (action === 'rules-import') {
      commitImport(view.rules, data.bundle, data.replace, writer);
    } else if (action === 'rules') {
      writer.saveRules(data);
    } else {
      throw new ConsoleError('未知操作');
    }
    audit('ok');
  } catch (error) {
    audit('failed');
    throw error;
  }
  return { ...visibleState(actor), uploaded };
}

function parse(input: Buffer) {
  try {
    const data = JSON.parse(input.toString());
    if (data && typeof data === 'object') return data;
  } catch {}
  throw new ConsoleError('请求格式无效');
}

export function registerOperations(router: Router) {
  router.use(async (ctx, next) => {
    ctx.set('Cache-Control', 'no-store');
    ctx.set('X-Content-Type-Options', 'nosniff');
    try {
      requirePanelSession(ctx);
      await next();
    } catch (error) {
      ctx.status = error instanceof ConsoleError ? error.status : 500;
      ctx.body = {
        code: ctx.status,
        message: error instanceof ConsoleError ? error.message : '操作失败，请检查配置和服务日志',
        data: null
      };
    }
  });
  const ok = (ctx: Context, data: unknown) => {
    ctx.body = { code: 200, message: 'OK', data };
  };
  router.get('/api/session', (ctx) => {
    const actor = requirePanelSession(ctx);
    const cardViews =
      can(actor, 'view.moderation') && can(actor, 'groups.getGroupCard')
        ? Object.keys(cardSources).filter((view) => cardSources[view].every((key) => can(actor, 'groups.' + key)))
        : [];
    ok(ctx, { ...actor, cardViews });
  });
  for(const action of ['timer-ledger','timer-recover']){
    router.post('/api/'+action,async ctx=>{
      const write=action==='timer-recover';
      const authorize=()=>{
        const actor=requirePanelSession(ctx,'view.workflows');
        requirePanelSession(ctx,'flow-history');
        if(write)check(actor.administrator,'仅管理员可处理异常任务',403);
        return actor.id;
      };
      authorize();
      const data=parse(await body(ctx,16384));
      const result=await timerPanel(data,write,authorize);
      authorize();
      return ok(ctx,result);
    });
  }
  router.post('/api/chat-state', async ctx=>{
    const authorize = () => {
      requirePanelSession(ctx,'view.recent');
      return requirePanelSession(ctx,'view.chat');
    };
    const operator=await readerIdentity(authorize());
    const input=parse(await body(ctx, 128*1024));
    if (input.patch?.draft?.image) requirePanelSession(ctx,'view.assets');
    if(['erase','recall','edit'].includes(input.mode)) {
      const verify=()=>{
        check(authorize().administrator,'仅管理员可管理共享记录',403);
        if(input.mode!=='erase')requirePanelSession(ctx,'push.createPush');
      };
      verify();
      const {manageChat}=await import('./features/contacts/manage-chat.js');
      return ok(ctx,await manageChat(parseAddress(chatAccount(input),input.room),input,verify));
    }
    if(input.retry) check(authorize().administrator,'仅管理员可补写',403);
    if(input.mode==='archive') {
      const preferences=['stars','later'].includes(input.filter)
        ? await continuity(operator,{...input,mode:'load'},authorize,false) : undefined;
      const result=await archive(input,authorize,preferences && 'rows' in preferences ? preferences : undefined);
      authorize();
      return ok(ctx,result);
    }
    const result=await continuity(operator,input,authorize,can(authorize(),'view.assets'));
    authorize();
    return ok(ctx,result);
  });
  router.post('/api/reply-diagnose', async ctx => {
    const data=parse(await body(ctx,16384));
    for(const action of ['view.commands','view.events','view.moderation','groups.getGroupRules'])requirePanelSession(ctx,action);
    check(data && typeof data==='object','请选择群');
    for(const key of ['userId','channelId'])check(data[key]===undefined || (typeof data[key]==='string' && data[key].length<=256),'无效 ID');
    for(const key of ['master','mention'])check(data[key]===undefined||typeof data[key]==='boolean','无效条件');
    const g=group(data);
    const view=state();
    return ok(ctx,{...diagnoseSavedGroup({...g,channelId:data.channelId,userId:data.userId,master:data.master,mention:data.mention},
      view.responses,view.rules),pending:view.migration.events.pending||view.migration.commands.pending});
  });
  router.get('/api/state', (ctx) => ok(ctx, visibleState(requirePanelSession(ctx))));
  router.get('/api/assets/:id', (ctx) => {
    requirePanelSession(ctx, 'view.assets');
    const id = ctx.params.id;
    const file = assetFile(id);
    check(existsSync(file), '素材不存在', 404);
    ctx.type = id.split('.').pop()!;
    ctx.body = createReadStream(file);
  });
  for (const action of mutations) {
    router.post('/api/' + action, async (ctx) => ok(ctx, await change(ctx, action)));
  }
  for (const action of ['message-preview', 'plugin-settings', 'storage', 'runtime-status', 'statistics', 'push', 'social', 'flow-preview', 'flow-history', 'preview']) {
    router.post('/api/' + action, async (ctx) => {
      const raw = await body(
        ctx,
        action === 'flow-history' ? 16384 : action === 'preview' ? 524288 : action === 'push' ? 17 * 1024 * 1024 : 1048576
      );
      const data = parse(raw);
      const transfer =
        action === 'push' &&
        [
          'resolveContactConflicts',
          'listContactSyncRecords',
          'getContactSyncDetails',
          'undoContactSync',
          'listContactConflicts',
          'getContactProfile',
          'updateContactProfile',
          'listContactTemplates',
          'changeContactTemplate',
          'listContactImports',
          'pauseContactImportJob',
          'resumeContactImportJob',
          'previewContactJobRetry',
          'retryContactImportJob',
          'previewContactCorrections',
          'importContactCorrections',
          'createContactImportJob',
          'listContactImportJobs',
          'getContactImportJob',
          'cancelContactImportJob',
          'getContactFailures',
          'reportContactFailures',
          'undoContactImport',
          'exportContactBundle',
          'inspectContactImport',
          'previewContactImport',
          'importContactBundle'
        ].includes(data.method);
      check(raw.length <= 1048576 || transfer, '请求过大', 413);
      const send = action === 'social' && ['sendUser', 'sendGroup'].includes(data.op);
      const scope =
        action === 'push'
          ? data.method === 'cancelSeries' || data.method === 'pausePush' ? 'push.cancelPush'
            : data.method === 'resumePush' ? 'push.retryPush'
            : ['listPushDrafts','savePushDraft','deletePushDraft'].includes(data.method) ? 'push.createPush'
            : data.method === 'changeContactList'
            ? 'push.manageLists'
            : data.method === 'setPushRate'
            ? 'push.manageRate'
            : ['getPushRate', 'listContactLists', 'getPushCapabilities', 'createDirectoryPush', 'previewDirectoryPush'].includes(
                data.method
              )
            ? 'push.createPush'
            : ['getPush', 'listPushes'].includes(data.method)
            ? 'push.history'
            : 'push.' + data.method
          : action === 'social'
          ? featureScope(data.op)
          : panelEndpoints['POST /api/' + action];
      const authorize = () => {
        const scheduledReport = [
          'getContactSyncReportRetention',
          'setContactSyncReportRetention',
          'exportContactSyncReportArchive',
          'cleanContactSyncReports',
          'getContactSyncReportSchedule',
          'setContactSyncReportSchedule',
          'listContactSyncReports',
          'getContactSyncReport',
          'retryContactSyncReport'
        ].includes(data.method);
        const noticeHistory =
          scheduledReport ||
          [
            'exportContactSyncNotificationReport',
            'getContactSyncNotificationStats',
            'exportContactSyncNotifications',
            'retryContactSyncNotifications',
            'getContactSyncNotificationRetention',
            'setContactSyncNotificationRetention',
            'listContactSyncNotifications',
            'getContactSyncNotification',
            'retryContactSyncNotification'
          ].includes(data.method);
        const notice =
          noticeHistory ||
          ['testContactSyncNotification', 'listContactSyncSenders', 'getContactSyncNotifications', 'setContactSyncNotifications'].includes(
            data.method
          );
        if (
          action === 'push' &&
          (notice ||
            [
              'getContactSyncPolicy',
              'setContactSyncPolicy',
              'getContactSyncStatus',
              'retryContactSync',
              'acknowledgeContactSyncAlert',
              'listContactSyncAlerts'
            ].includes(data.method))
        ) {
          if (notice) requirePanelSession(ctx, 'push.createPush');
          if (noticeHistory) requirePanelSession(ctx, 'push.history');
          if (scheduledReport || data.method === 'exportContactSyncNotifications' || data.method === 'exportContactSyncNotificationReport')
            requirePanelSession(ctx, 'contacts.export');
          const all = data.method === 'listContactSyncAlerts';
          if (!all) {
            check(['friends', 'groups'].includes(data.input?.kind), '请选择通讯录类型');
            requirePanelSession(ctx, 'view.' + data.input.kind);
          }
          if (all || (data.method === 'setContactSyncPolicy' && ['global', 'platform', 'bot'].includes(data.input.layer))) {
            requirePanelSession(ctx, 'view.friends');
            requirePanelSession(ctx, 'view.groups');
          }
          requirePanelSession(ctx, 'contacts.sync');
          requirePanelSession(ctx, 'push.manageLists');
          return requirePanelSession(ctx, 'contacts.import');
        }
        if (transfer) {
          check(['friends', 'groups'].includes(data.input?.kind), '请选择通讯录类型');
          requirePanelSession(ctx, 'view.' + data.input.kind);
          if (data.method === 'undoContactSync' && data.input.snapshot === true) requirePanelSession(ctx, 'contacts.sync');
          if (data.method === 'exportContactBundle') return requirePanelSession(ctx, 'contacts.export');
          requirePanelSession(ctx, 'push.manageLists');
          return requirePanelSession(ctx, 'contacts.import');
        }
        if (
          action === 'push' &&
          ['previewContactIds', 'importContactIds', 'listManualContacts', 'removeManualContacts'].includes(data.method)
        ) {
          requirePanelSession(ctx, 'view.friends');
          requirePanelSession(ctx, 'view.groups');
          if (data.input?.recent === true) requirePanelSession(ctx, 'view.recent');
          return requirePanelSession(ctx, 'contacts.import');
        }
        if (action === 'push' && (data.method === 'deletePushHistory' || data.method === 'retryPush' || data.method === 'cancelPush' || data.method === 'cancelSeries' || data.method === 'pausePush' || data.method === 'resumePush')) {
          requirePanelSession(ctx, 'push.history');
        }
        if (action === 'push' && data.method === 'getPushRate') {
          const viewer = requirePanelSession(ctx);
          if (can(viewer, 'push.manageRate')) return viewer;
        }
        if (action === 'push' && ['listContactLists', 'changeContactList'].includes(data.method)) {
          check(['friends', 'groups'].includes(data.input?.kind), '无效的推送范围');
          const viewer = requirePanelSession(ctx, 'view.' + data.input.kind);
          if (data.method === 'listContactLists' && can(viewer, 'push.manageLists')) return viewer;
        }
        if (action === 'push' && ['previewDirectoryPush', 'createDirectoryPush'].includes(data.method)) {
          requirePanelSession(ctx, 'push.createDirectoryPush');
          check(['friends', 'groups'].includes(data.input?.kind), '无效的推送范围');
          requirePanelSession(ctx, 'view.' + data.input.kind);
        }
        return action === 'social' && data.op === 'bots' ? directoryAccess(ctx) : requirePanelSession(ctx, scope);
      };
      const actor = authorize();
      if (action === 'message-preview') {
        const blocks = data.proactive === true ? validateSocialBlocks(data.blocks, data.privateChat === true) : validateBlocks(data.blocks);
        return ok(ctx, { blocks });
      }
      if (action === 'storage') {
        const guard = () => check(authorize().administrator, '仅管理员可管理存储', 403);
        guard();
        const result = await manageStorage(data, JSON.stringify([actor.id,ctx.get('X-Panel-Session')]), guard);
        guard();
        return ok(ctx, result);
      }
      if (action === 'plugin-settings') {
        check(actor.administrator, '仅管理员可管理插件配置', 403);
        return ok(ctx, pluginSettings(data, ctx.get('X-Console-Revision')));
      }
      if (action === 'runtime-status') {
        const result = await robotStatus();
        authorize();
        return ok(ctx, result);
      }
      if(action==='statistics'){
        const result=data.accounts===true?{enabled:collecting('statistics'),accounts:await statisticsAccounts()}:await messageStats(data);
        authorize();
        return ok(ctx,result);
      }
      if (action === 'push') {
        const result = ['cancelSeries', 'pausePush', 'resumePush'].includes(data.method) ? await changeSeries(data.input, authorize, data.method)
          : ['listPushDrafts','savePushDraft','deletePushDraft'].includes(data.method)
          ? await manageDrafts(actor.administrator ? 'admin' : actor.id, data.method, data.input, authorize)
          : await pushCall(data.method, data.input, undefined, authorize);
        authorize();
        return ok(ctx, result);
      }
      if (send) {
        const bots = (await platform.social({ op: 'bots', refresh: true })) as { key: string; Platform: string; BotId: string; features: string[] }[];
        authorize();
        const bot = bots.find((b) => b.key === data.bot);
        check(bot && bot.features.includes(data.op), '账号不可用或平台不支持此推送');
        const user = data.op === 'sendUser';
        const dest = {
          id: user ? data.user : data.group,
          scope: user ? (data.directSession===true?'direct':'user') : data.channel ? 'channel' : 'group',
          guildId: data.guildId,
          topic: data.topic
        };
        if (data.chatAction === 'retry' || data.chatAction === 'cancel') {
          requirePanelSession(ctx, 'view.chat');
          requirePanelSession(ctx, 'view.recent');
          const result = await controlChat({
            platform: bot.Platform, botId: String(bot.BotId), requestId: data.requestId,
            revision: data.revision, confirm: data.confirm, acceptDuplicateRisk: data.acceptDuplicateRisk
          }, dest as import('alemonjs').SocialDestination, data.chatAction === 'retry', () => {
            authorize();
            requirePanelSession(ctx, 'view.chat');
            requirePanelSession(ctx, 'view.recent');
          });
          return ok(ctx, result);
        }
        check(!data.chatAction, '无效消息操作');
        const chat = data.source === 'chat' && !data.scheduleAt && !data.plan && (data.targets ?? [dest]).length === 1;
        if (chat) {
          requirePanelSession(ctx, 'view.recent');
          requirePanelSession(ctx, 'view.chat');
        }
        const result = await pushCall(
          'createPush',
          {
            platform: bot.Platform,
            botId: String(bot.BotId),
            requestId: data.requestId ?? randomUUID(),
            replyKey:chat?data.replyKey:undefined,
            targets: data.targets ?? [dest],
            plan: data.plan,
            scheduleAt: data.scheduleAt,
            maxRetries: data.maxRetries,
            confirm: data.confirm,
            blocks: data.blocks ?? [{ type: 'text', text: data.value }]
          },
          undefined,
          () => {
            authorize();
            if (chat) {
              requirePanelSession(ctx, 'view.recent');
              requirePanelSession(ctx, 'view.chat');
            }
          },
          chat ? 'chat' : undefined
        );
        authorize();
        return ok(ctx, result);
      }
      if (action === 'social') {
        const result = await platform.social(data, authorize, actor.id.slice(0, 24));
        const current = authorize();
        if (data.op === 'bots' && Array.isArray(result))
          return ok(
            ctx,
            result.map((bot) => ({
              ...bot,
              features: ('features' in bot ? bot.features : []).filter((op: string) => can(current, featureScope(op)))
            }))
          );
        return ok(ctx, result);
      }
      if (action === 'flow-preview') {
        const result = await previewFlow(data);
        authorize();
        return ok(ctx, result);
      }
      if (action === 'flow-history') {
        const ids = data.account ? flows(true).filter(({trigger:{target}}) =>
          JSON.stringify([target.platform, String(target.botId)]) === data.account
        ).map(flow => flow.id) : undefined;
        const result = data.archive === true ? await workflowHistory(data, ids) : recentFlows().filter(row => !ids || ids.includes(row.id));
        authorize();
        return ok(ctx,result);
      }
      const canvas = validateCanvas(data?.canvas);
      const samples = data.workflow === true ? Object.keys(data.values ?? {}).map((key) => ({ key, example: '' })) : variableList();
      const values = Object.fromEntries(
        samples.map(({ key, example }) => {
          const value = data.values?.[key] ?? example;

          check(typeof value === 'string' && value.length <= 16000, '示例值无效');

          return [key, value];
        })
      );
      const { png, clipped } = await renderPreview(canvas, values);
      authorize();
      ctx.set('X-Console-Clipped', String(clipped));
      ctx.type = 'image/png';
      ctx.body = png;
    });
  }
}
