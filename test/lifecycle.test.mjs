import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, symlinkSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import Koa from 'koa';
import { runtime, consoleSession } from './session.mjs';

test('manual takeover sends once, stops on unload and resumes on remount', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'panel-runtime-'));
  const cwd = process.cwd();
  process.chdir(dir);
  process.env.CFG_PATH = join(dir, 'legacy.yaml');
  writeFileSync(process.env.CFG_PATH, 'apps: {}\n');
  const core = await import('alemonjs');
  const { default: router } = await import(new URL('http/routers/router.js', runtime));
  const { appsSession, appsCookie, authenticate } = await import(new URL('console/auth.js', runtime));
  const { setDirectSend } = await import(new URL('cbp/processor/transport.js', runtime));
  const { actionRequestResolves, actionRequestTimeouts } = await import(new URL('cbp/processor/request-registry.js', runtime));
  const { policies, home, hash } = await import('alemonjs/panel');
  const {hookFile} = await import('../lib/engine/workflow-store.js');
  const { atomic } = await import(new URL('console/storage.js', runtime));
  const name = 'alemonjs-console';
  const server = new Koa().use(router.routes()).listen(0, '127.0.0.1');
  t.after(async () => {
    setDirectSend(null);
    server.close();
    await core.unloadAppPackage(name);
    core.getConfig().dispose();
    await core.shutdownLogger();
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const auth = 'Bearer ' + (await consoleSession());
  const cookie = appsCookie(server.address().port) + '=' + appsSession(auth).value;
  const url = 'http://127.0.0.1:' + server.address().port + '/apps/' + name + '/api/state';
  const state = (headers = { cookie }) => fetch(url, { headers });
  // Seed the on-disk v1 format directly, independently of the current save API.
  const seed = (name, data) => atomic(join(home(), name + '.json'), JSON.stringify({ version: 1, ...data }));
  seed('rules', { rules: [{ trigger: '/历史', aliases: [], enabled: true, text: '原有回复', image: '', help: false, automatic: false }] });
  seed('event-replies', { rules: [{ event: 'member.add', enabled: true, forward: false, blocks: [{ type: 'text', text: '旧欢迎' }] }] });
  const key = JSON.stringify(['fixture', 'command', 'private']);
  seed('permissions', {
    commands: {
      [key]: {
        enabled: true,
        master: true,
        mention: false,
        scope: 'all',
        users: [],
        deniedUsers: [],
        bots: [],
        platforms: [],
        channels: [],
        deniedChannels: []
      }
    }
  });
  const target = { platform: 'qq-bot', scope: 'group', botId: 'b', targetId: 'g' };
  seed('workflows', {
    flows: [
      {
        id: 'daily',
        name: '每日',
        enabled: true,
        trigger: { kind: 'timer', at: '09:15', days: [1], target },
        steps: [{ kind: 'send', text: '历史定时任务' }]
      },
      { id: 'notify', name: '通知', enabled: true, trigger: { kind: 'webhook', target }, steps: [{ kind: 'send', text: '历史回调' }] }
    ]
  });
  const hookAuth = 'Bearer fixture-hook';
  atomic(hookFile('notify'), hash(hookAuth));
  const snapshot = () =>
    ['rules.json', 'event-replies.json', 'permissions.json', 'workflows.json', hookFile('notify')].map((f) =>
      readFileSync(f.endsWith('.json') ? join(home(), f) : f, 'utf8')
    );
  const before = snapshot();
  const mount = async (migrated = false) => {
    await core.loadChildren(fileURLToPath(new URL('../lib/index.js', import.meta.url)), name);
    assert.equal(core.getRuntimeApp(name).capabilities.panelTitle, '运营控制台');
    assert.equal((await state({})).status, 401);
    assert.equal((await state({ cookie, 'X-Panel-Session': 'other' })).status, 401);
    const res = await state();
    assert.equal(res.status, 200);
    if (migrated) assert.match(await res.text(), /原有回复/);
    else assert.doesNotMatch(await res.text(), /原有回复|旧欢迎/);
  };
  assert.equal((await state()).status, 404);
  await mount();
  const post = (path, authorization, data = {}, revision = '') =>
    fetch(new URL(path, url), {
      method: 'POST',
      headers: { authorization, 'Content-Type': 'application/json', 'X-Console-Revision': revision },
      body: JSON.stringify(data)
    });
  const grant = async (actions = []) => {
    const response = await post('/api/console/auth-delegate', auth, { app: name, actions });
    assert.equal(response.status, 200);
    assert.equal(response.headers.has('set-cookie'), false);
    return 'Bearer ' + (await response.json()).data.token;
  };
  const sent = [];
  setDirectSend((envelope) => {
    sent.push(envelope.payload.input);
    queueMicrotask(() => {
      clearTimeout(actionRequestTimeouts.get(envelope.id));
      actionRequestTimeouts.delete(envelope.id);
      actionRequestResolves.get(envelope.id)?.([{ code: 2000, data: {} }]);
      actionRequestResolves.delete(envelope.id);
    });
    return true;
  });

  let sequence = 0;
  async function verifySingleReplies(command = '原有回复', welcome = '旧欢迎') {
    for (const [name, reply] of [['message.create', command], ['member.add', welcome]]) {
      const start = sent.length;
      core.onProcessor(name, {
        Platform: 'qq-bot', BotId: 'b', GuildId: 'room', ChannelId: 'room', SpaceId: 'GROUP:room',
        UserId: 'tester-' + ++sequence, MessageText: '/历史', MessageId: 'migration-' + sequence,
        Target: { scope: 'group', targetId: 'room' }
      });
      await new Promise(resolve => setTimeout(resolve, 120));
      const replies = sent.slice(start).filter(row => row?.params?.format);
      if (reply === null) { assert.equal(replies.length, 0); continue; }
      assert.ok(JSON.stringify(replies).includes(reply), 'unexpected reply: ' + name);
      assert.equal(replies.length, 1, name + ' must reply once');
    }
  }
  await verifySingleReplies(null,null);
  const initial = (await (await state()).json()).data;
  assert.deepEqual(initial.legacyPending, {commands:true, events:true});
  assert.deepEqual(initial.rules, []);
  assert.deepEqual(initial.responses, []);
  const restricted = await grant(['rules','event-reply']);
  assert.equal((await post('reply-migrate', restricted, {kind:'commands'}, initial.revision)).status,403);
  assert.equal((await post('rules', auth, [], initial.revision)).status,409);
  const eventsReader=await grant(['view.events']);
  const targetGroup={platform:'onebot',botId:'101',groupId:'201'};
  assert.equal((await post('reply-diagnose',auth,targetGroup)).status,200);
  assert.equal((await post('timer-ledger',auth,{})).status,200);
  for(const route of ['timer-recover','timer-ledger','reply-diagnose'])
    assert.equal((await post(route,eventsReader,targetGroup)).status,403);
  const historian=await grant(['view.workflows','flow-history']);
  assert.equal((await post('timer-recover',historian,{})).status,403);
  assert.equal((await (await state({authorization:eventsReader})).json()).data.groupReplies,undefined);
  assert.deepEqual(initial.groupReplies,{welcome:0,leave:0,verify:0});
  const sourceRules = join(home(), 'rules.json');
  writeFileSync(sourceRules, '{');
  assert.equal((await post('reply-migrate', auth, {kind:'commands'}, initial.revision)).status, 409);
  assert.equal(readFileSync(sourceRules, 'utf8'), '{');
  assert.throws(() => readFileSync(join(home(),'operations','commands','rules.json')), {code:'ENOENT'});
  writeFileSync(sourceRules, before[0]);
  mkdirSync(join(home(),'operations','commands'),{recursive:true});
  const first = await post('reply-migrate', auth, {kind:'commands'}, initial.revision);
  assert.equal(first.status,200);
  const partial = (await first.json()).data;
  assert.equal(partial.rules[0].text,'原有回复');
  assert.deepEqual(partial.responses,[]);
  assert.equal((await post('reply-migrate', auth, {kind:'commands'}, partial.revision)).status,409);
  assert.equal((await post('reply-migrate', auth, {kind:'events'}, initial.revision)).status,409);
  const second = await post('reply-migrate', auth, {kind:'events'}, partial.revision);
  assert.equal(second.status,200);
  const migrated = (await second.json()).data;
  assert.equal(migrated.responses[0].blocks[0].text,'旧欢迎');
  assert.equal(migrated.migration.events.record.count,1);
  assert.deepEqual(snapshot(),before);
  await verifySingleReplies();
  const manifest = await authenticate('auth-roles', auth, {});
  const entries = manifest.apps.find((a) => a.name === name).permissions;
  for (const id of ['rules', 'contacts.sync', 'social.decide', 'push.createPush', 'groups.updateGroupRules']) {
    assert.ok(
      entries.some((item) => item.id === id && item.label !== id && item.group),
      id
    );
  }
  const roleState = await authenticate('auth-roles', auth, {
    op: 'role',
    revision: manifest.revision,
    name: '申请查看',
    access: [{ app: name, actions: ['rules-export'] }]
  });
  await authenticate('auth-roles', auth, {
    op: 'account',
    revision: roleState.revision,
    name: 'tester',
    enabled: true,
    password: 'temporary-fixture',
    role: roleState.roles[0].id
  });
  const member = 'Bearer ' + (await authenticate('auth-login', '', { method: 'member', name: 'tester', value: 'temporary-fixture' })).token;
  const memberState = await state({ authorization: member });
  assert.equal(memberState.status, 200);
  const memberRevision = (await memberState.json()).data.revision;
  assert.equal((await post('rules-export', member, { triggers: ['/历史'] }, memberRevision)).status, 200);
  assert.equal((await post('social', member, { op: 'decide' })).status, 403);
  assert.equal((await post('push', member, { method: 'createPush' })).status, 403);
  assert.equal((await post('groups/updateGroupRules', member, {})).status, 403);
  const reader = await grant();
  const scoped = await state({ authorization: reader });
  assert.equal(scoped.status, 200);
  const filtered = (await scoped.json()).data;
  const { revision } = filtered;
  for (const key of ['rules', 'commands', 'assets', 'responses', 'workflows', 'configuredHooks', 'actions', 'eventNames', 'variables'])
    assert.deepEqual(filtered[key], [], key);
  assert.deepEqual(filtered.permissions, {});
  for (const op of ['requests', 'friends', 'members', 'bots', 'channels', 'groups', 'mediaInfo'])
    assert.equal((await post('social', reader, { op })).status, 403, op);
  for (const method of ['getPush', 'listPushes', 'getPushCapabilities'])
    assert.equal((await post('push', reader, { method })).status, 403, method);
  for (const path of ['flow-history', 'flow-preview', 'preview', 'rules-preview', 'groups/knownGroups'])
    assert.equal((await post(path, reader, {}, revision)).status, 403, path);
  const sessionOf = async (token) => (await (await fetch(new URL('session', url), { headers: { authorization: token } })).json()).data;
  assert.deepEqual((await sessionOf(reader)).actions, []);
  assert.equal((await sessionOf(reader)).administrator, false);
  for (const path of [
    'contacts?kind=accounts',
    ...['friends', 'groups', 'members', 'recent'].map((kind) => 'contacts?platform=onebot&botId=1&groupId=1&kind=' + kind),
    'assets/' + 'a'.repeat(64) + '.png'
  ]) {
    assert.equal((await fetch(new URL(path, url), { headers: { authorization: reader } })).status, 403, path);
  }
  const moderator = await grant(['view.moderation']);
  const { groupActions } = await import('../lib/features/groups/api.js');
  for (const [method, spec] of Object.entries(groupActions)) {
    if (method === 'getGroupCapabilities') continue;
    assert.ok(
      entries.some((item) => item.id === 'groups.' + method),
      method
    );
    for (const action of spec.inputSchema.properties.action?.enum ?? [undefined]) {
      assert.equal((await post('groups/' + method, moderator, { action })).status, 403, method + ' ' + action);
    }
  }
  const limitedModerator = await grant(['view.moderation', 'groups.platformAction.rename', 'groups.getGroupCard']);
  assert.equal((await post('groups/platformAction', limitedModerator, { action: 'ban' })).status, 403);
  for (const method of ['getGroupCard', 'previewCard'])
    assert.equal((await post('groups/' + method, limitedModerator, { view: 'requests' })).status, 403);
  for (const path of ['events-import', 'events-export', 'events-preview', 'rules-import', 'rules-export', 'event-reply'])
    assert.equal((await post(path, reader, {}, revision)).status, 403, path);
  // API-only grants can read runs without exposing workflow definitions.
  // Event migration still requires both the view and operation grants.
  const eventWriter = await grant(['events-export', 'events-import', 'event-reply']);
  for (const action of ['events-export', 'events-preview', 'events-import'])
    assert.equal((await post(action, eventWriter, {}, revision)).status, 403, action);
  const historyOnly = await grant(['flow-history']);
  assert.deepEqual((await (await state({authorization:historyOnly})).json()).data.workflows,[]);
  const flowOnly = await grant(['view.workflows']);
  const historyViewer = await grant(['view.workflows', 'flow-history']);
  for (const query of [{}, {archive:true, flowId:'daily'}]) {
    assert.equal((await post('flow-history',historyOnly,query)).status,200,'delegated history API');
    assert.equal((await post('flow-history',flowOnly,query)).status,403,'workflow without history access');
    assert.equal((await post('flow-history',historyViewer,query)).status,200);
  }
  const commandReader = await grant(['view.commands']);
  assert.deepEqual((await sessionOf(commandReader)).actions, ['view.commands']);
  const limited = (await (await state({ authorization: commandReader })).json()).data;
  assert.ok(limited.rules.length);
  assert.deepEqual(limited.workflows, []);
  assert.equal((await post('rules', commandReader, [], revision)).status, 403);
  assert.equal((await state({ authorization: 'Bearer invalid', cookie })).status, 401);
  for (const path of ['/api/system/state', '/apps/other/api/state', '/apps/' + name + '/api/unknown', '/apps/' + name + '/']) {
    assert.equal((await fetch(new URL(path, url), { headers: { authorization: reader } })).status, 403, path);
  }
  for (const path of [
    '/api/console/auth-delegate',
    '/api/console/auth-password',
    '/api/console/auth-session',
    'rules',
    'permission',
    'workflows',
    'rotate-hook',
    'upload',
    'contacts',
    'groups/updateGroupRules'
  ]) {
    assert.equal((await post(path, reader, {}, revision)).status, 403, path);
  }
  assert.equal((await post('social', reader, { op: 'mute' })).status, 403);
  assert.equal((await post('social', reader, { op: 'sendGroup' })).status, 403);
  assert.equal((await post('push', reader, { method: 'createPush' })).status, 403);
  // Through the real event processor, only the enabled plugin collects requests.
  const friendEvent = (id) =>
    core.onProcessor('private.friend.add', {
      Platform: 'onebot',
      BotId: '10001',
      UserId: '9',
      MessageId: id,
      tag: 'REQUEST_ADD_FRIEND'
    });
  const requests = async (token) => {
    const response = await post('social', token, { op: 'requests', bot: JSON.stringify(['onebot', '10001']) });
    assert.equal(response.status, 200);
    return (await response.json()).data;
  };
  const contactsOnly = await grant(['view.friends']);
  assert.equal((await post('statistics', contactsOnly, {accounts:true})).status,403);
  const observer = await grant(['view.runtime']);
  assert.equal((await post('runtime-status', observer, {})).status, 200);
  assert.equal((await post('statistics', observer, {accounts:true})).status, 403);
  assert.equal((await post('runtime-status', member, {})).status, 403);
  for (const op of ['overview','preview','apply']) {
    assert.equal((await post('storage', member, {op,action:'chat'})).status,403);
  }
  assert.equal((await post('plugin-settings', member, { op: 'read' })).status, 403);
  assert.equal((await post('plugin-settings', observer, { op: 'save', patch: { recent: false } })).status, 403);
  const analyst = await grant(['view.statistics']);
  assert.equal((await post('statistics', analyst, {accounts:true})).status,200);
  assert.equal((await post('statistics', analyst, {platform:'onebot',botId:'42',from:0,until:100})).status,200);
  assert.equal((await post('statistics',reader,{accounts:true})).status,403);
  assert.equal((await post('social',analyst,{op:'friends'})).status,403);
  const requestReader = await grant(['view.requests']);
  friendEvent('live-request');
  let applications = [];
  for (let attempt = 0; attempt < 20 && !applications.length; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 15));
    applications = await requests(requestReader);
  }
  assert.equal(applications.length, 1);
  assert.doesNotMatch(JSON.stringify(applications), /live-request/);
  assert.equal((await post('social', reader, { op: 'decide', id: applications[0].id, confirm: true, value: true })).status, 403);
  const exporter = await grant(['rules-export']);
  assert.equal((await post('rules-export', exporter, { triggers: ['/历史'] }, revision)).status, 200);
  assert.equal((await post('rules', exporter, [], revision)).status, 403);
  assert.deepEqual(snapshot(), before);
  await core.unloadAppPackage(name);
  assert.equal((await state({ authorization: reader })).status, 401);
  assert.equal((await state()).status, 410);
  friendEvent('while-unloaded');
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(policies(true)[key].master, true);
  await verifySingleReplies(null,null);
  const hook = (authorization) => fetch(new URL('/api/console/hooks/notify', url), { method: 'POST', headers: { authorization }, body: '{}' });
  assert.equal((await hook(auth)).status, 403);
  assert.equal((await hook(hookAuth)).status, 403);
  await mount(true);
  assert.equal((await hook(auth)).status, 401);
  assert.equal((await hook(hookAuth)).status, 202);
  await verifySingleReplies();
  assert.deepEqual(snapshot(), before);
  assert.deepEqual(await requests(auth), applications);
  assert.equal((await state({ authorization: reader })).status, 401);
  const editor = await grant(['rules']);
  const oldRules = JSON.parse(before[0]).rules;
  assert.equal((await post('rules', editor, oldRules, 'outdated')).status, 409);
  assert.equal((await post('permission', editor, {}, revision)).status, 403);
  const written = await post('rules', editor, oldRules, revision);
  assert.equal(written.status, 200);
  const afterWrite = (await written.json()).data;
  for (const key of ['rules', 'responses', 'workflows', 'assets']) assert.deepEqual(afterWrite[key], [], key);
  const cleanup = {kind:'commands',id:migrated.migration.commands.record.id,confirm:true};
  const oldFile = sourceRules;
  assert.equal((await post('reply-remove-legacy', editor, cleanup, revision)).status,403);
  assert.equal((await post('reply-remove-legacy', auth, {...cleanup,confirm:false}, revision)).status,400);
  writeFileSync(oldFile,before[0]+' ');
  assert.equal((await post('reply-remove-legacy', auth, cleanup, revision)).status,409);
  assert.equal(readFileSync(oldFile,'utf8'),before[0]+' ');
  writeFileSync(oldFile,before[0]);
  const commandFile = join(home(), 'operations', 'commands', 'rules.json');
  const savedTarget = readFileSync(commandFile);
  rmSync(commandFile);
  assert.equal((await post('rules', auth, [], revision)).status,409);
  assert.equal((await post('reply-remove-legacy', auth, cleanup, revision)).status,409);
  assert.equal(readFileSync(oldFile,'utf8'),before[0]);
  writeFileSync(commandFile,savedTarget);
  const deleted = await post('reply-remove-legacy', auth, cleanup, revision);
  assert.equal(deleted.status,200);
  const removed = (await deleted.json()).data;
  assert.equal(removed.migration.commands.record.removed,true);
  assert.throws(()=>readFileSync(oldFile),{code:'ENOENT'});
  assert.deepEqual(JSON.parse(before[0]),JSON.parse(readFileSync(join(home(),'operations','commands','rules.json'))));
  await verifySingleReplies();
  assert.equal(readFileSync(join(home(),'event-replies.json'),'utf8'),before[1]);
  const edited = await post('rules', auth, [{ ...oldRules[0], text: '新回复' }], removed.revision);
  assert.equal(edited.status, 200);
  const editedEvent = await post('event-reply', auth, {
    ...migrated.responses[0], blocks: [{ type:'text', text:'新欢迎' }]
  }, (await edited.json()).data.revision);
  assert.equal(editedEvent.status, 200);
  await verifySingleReplies('新回复', '新欢迎');
  assert.equal(readFileSync(join(home(), 'event-replies.json'), 'utf8'), before[1]);
  const listManager = await grant(['contacts.sync', 'contacts.import', 'push.manageLists', 'view.friends']);
  for (const method of ['listContactSyncSenders', 'getContactSyncNotifications', 'setContactSyncNotifications','listContactSyncNotifications','getContactSyncNotification','testContactSyncNotification','retryContactSyncNotification']) {
    assert.equal((await post('push', listManager, { method, input: { platform: 'icqq', botId: '42', kind: 'friends' } })).status, 403);
  }
  const notificationSender=await grant(['contacts.sync','contacts.import','push.manageLists','view.friends','push.createPush'])
  for (const method of ['listContactSyncNotifications','getContactSyncNotification','retryContactSyncNotification','getContactSyncNotificationStats','exportContactSyncNotificationReport','retryContactSyncNotifications','exportContactSyncNotifications','setContactSyncNotificationRetention','getContactSyncNotificationRetention']) {
    assert.equal((await post('push', notificationSender, { method, input: { platform: 'icqq', botId: '42', kind: 'friends' } })).status, 403);
  }
  const notificationReviewer=await grant(['contacts.sync','contacts.import','push.manageLists','view.friends','push.createPush','push.history'])
  assert.equal((await post('push', notificationReviewer, {method:'exportContactSyncNotifications',input:{platform:'icqq',botId:'42',kind:'friends'}})).status,403)
  assert.equal((await post('push', notificationReviewer, {method:'exportContactSyncNotificationReport',input:{platform:'icqq',botId:'42',kind:'friends',format:'xlsx'}})).status,403)
  for (const method of ['getContactSyncReportRetention','setContactSyncReportRetention','exportContactSyncReportArchive','cleanContactSyncReports','getContactSyncReportSchedule','setContactSyncReportSchedule','listContactSyncReports','getContactSyncReport','retryContactSyncReport']) {
    assert.equal((await post('push',notificationReviewer,{method,input:{platform:'icqq',botId:'42',kind:'friends',period:'day'}})).status,403)
  }
  for (const method of ['retryPush','cancelPush']){
    const onlyChange=await grant(['push.'+method]);
    assert.equal((await post('push',onlyChange,{method,input:{}})).status,403);
    const onlyRead=await grant(['push.history']);
    assert.equal((await post('push',onlyRead,{method,input:{}})).status,403);
  }
  const sender = await grant(['push.createPush']);
  const single = await grant(['push.createPush', 'view.friends']);
  const allFriends = await grant(['push.createPush', 'view.friends', 'push.createDirectoryPush']);
  for (const method of ['previewDirectoryPush', 'createDirectoryPush']) {
    assert.equal((await post('push', single, { method, input: { kind: 'friends' } })).status, 403);
    assert.equal((await post('push', allFriends, { method, input: { kind: 'groups' } })).status, 403);
  }
  const { platform } = await import('../lib/infrastructure/platform.js');
  const { promise: entered, resolve: enter } = Promise.withResolvers();
  const { promise: resume, resolve: release } = Promise.withResolvers();
  const real = platform.social;
  const mocked = t.mock.method(platform, 'social', async (input, ...args) => {
    if (input.op !== 'bots') return real(input, ...args);
    enter();
    await resume;
    return [{ key: 'fixture', Platform: 'onebot', BotId: '42', features: ['sendGroup'] }];
  });
  const { sets, flowRuns } = await (await import('../lib/infrastructure/sql.js')).sql();
  const readingRuns = Promise.withResolvers();
  const readRuns = flowRuns.findAll.bind(flowRuns);
  const archiveFind = t.mock.method(flowRuns, 'findAll', async options => {
    const rows = await readRuns(options);
    readingRuns.resolve();
    await resume;
    return rows;
  });
  const archive = post('flow-history', await grant(['flow-history']), {archive:true,flowId:'daily'});
  const reading = Promise.withResolvers();
  const originalFind = sets.findAll.bind(sets);
  const find = t.mock.method(sets, 'findAll', async options => {
    const rows = await originalFind(options);
    if (options?.group?.includes('botId')) {
      reading.resolve();
      await resume;
    }
    return rows;
  });
  const accounts = fetch(new URL('contacts?kind=accounts', url), { headers: { authorization: single } });
  const pending = post('social', sender, { op: 'sendGroup', bot: 'fixture', group: '9', value: '不能发出', confirm: true });
  try {
    await Promise.race([readingRuns.promise, archive.then(r => assert.fail('归档查询提前返回 ' + r.status))]);
    await Promise.race([entered, pending.then((r) => assert.fail('提前返回 ' + r.status))]);
    await Promise.race([reading.promise, accounts.then(r => assert.fail('账号查询提前返回 ' + r.status))]);
    await authenticate('auth-logout', auth, {});
  } finally {
    release();
    mocked.mock.restore();
    find.mock.restore();
    archiveFind.mock.restore();
  }
  assert.equal((await archive).status, 401);
  assert.equal((await accounts).status, 401);
  assert.equal((await pending).status, 401);
  assert.equal((await state({ authorization: sender })).status, 401);
  assert.doesNotMatch(JSON.stringify(sent), /不能发出/);
  assert.equal((await state()).status, 401);

  // Exercise the real ESM generation switch, not just a second load of a cached module.
  const packages = join(home(), 'packages');
  mkdirSync(packages, {recursive:true});
  symlinkSync(fileURLToPath(new URL('../', import.meta.url)), join(packages, 'release-test'), 'dir');
  atomic(join(packages,'installed.json'), JSON.stringify([{name,active:{dir:'release-test'}}]));
  const redelivery = async (BotId, expected) => {
    const offset = sent.length;
    core.onProcessor('message.create', {
      Platform:'qq-bot', BotId, GuildId:'room', ChannelId:'room', SpaceId:'GROUP:room',
      UserId:'platform-retry', MessageText:'/历史', MessageId:'same-delivery',
      Target:{scope:'group',targetId:'room'}
    });
    await new Promise(resolve=>setTimeout(resolve,120));
    const replies = sent.slice(offset).filter(row => row?.params?.format);
    assert.equal(replies.length,expected,'duplicate delivery limit is scoped by account');
    if (expected) assert.match(JSON.stringify(replies),/新回复/);
  };
  await redelivery('b', 1);
  for (let i=0; i<2; i++) {
    const loaded = await core.reloadAppPackage(name);
    assert.equal(loaded.status, 'ready');
    await redelivery('b', 0);
    await verifySingleReplies('新回复', '新欢迎');
  }
  await redelivery('another-bot', 1);
  const baseline = sent.length;
  for (const sender of [{UserId:'b'}, {UserId:'other-bot',IsBot:true}]) {
    core.onProcessor('message.create', {
      Platform:'qq-bot', BotId:'b', GuildId:'room', ChannelId:'room', SpaceId:'GROUP:room',
      ...sender, MessageText:'/历史', MessageId:'echo-'+ ++sequence, Target:{scope:'group',targetId:'room'}
    });
  }
  await new Promise(resolve=>setTimeout(resolve,150));
  assert.equal(sent.slice(baseline).filter(row=>row?.params?.format).length,0, 'robot echoes must not invoke custom commands');
});
