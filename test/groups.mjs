import { imageSize } from 'image-size';
import assert from 'node:assert/strict';
export async function groupsTest(t, { emit, plugin, withAppContext, runtimeScope, db }) {
  const { getConfigValue: hostConfig } = await import('alemonjs');
  const fixtureOptions = hostConfig()['alemonjs-console'];
  // The adapter fixtures run callbacks inside a separate framework scope. Mirror the live authorization list there.
  function runAdapter(scope, fn) {
    return runtimeScope.run(scope, () => {
      hostConfig()['alemonjs-console'] = fixtureOptions;
      return fn();
    });
  }
  const api = await import('alemonjs-console/client');
  const { groupPlatform } = await import('../lib/features/groups/platform.js');
  const { tick } = await import('../lib/features/groups/engine.js');
  const { observe } = await import('../lib/features/contacts/worker.js');
  const group = { platform: 'onebot', botId: '42', groupId: '901' };
  const admin = (action, data = {}) => withAppContext('example-admin', () => api[action]({ ...group, ...data }));
  const reader = (action, data = {}) => withAppContext('reader', () => api[action]({ ...group, ...data }));
  const calls = [],
    sent = [];
  const rawInfo = groupPlatform.info;
  const actualSay = groupPlatform.say;
  let delivered = true,
    role = 'member',
    count = 0;
  const scope = {
    resources: new Map(),
    now: Date.now,
    async action({ action, payload }) {
      calls.push({ action, payload });
      return [
        { code: 2000, data: action === 'member.info' ? { role } : action === 'member.blacklist.list' ? { Items: [{ userId: 'bad' }] } : {} }
      ];
    }
  };
  for (const k of ['decide', 'info', 'role', 'punish']) {
    const fn = groupPlatform[k];
    groupPlatform[k] = (...args) => runAdapter(scope, () => fn(...args));
  }
  groupPlatform.say = async (g, text, event, quiz, welcomeUser) => {
    sent.push({ g, text });
    return delivered && runtimeScope.run(scope, () => actualSay(g, text, event, quiz, welcomeUser));
  };
  const { responseRouter } = plugin.register();
  const event = async (name, user, extra = {}) => {
    let passed = 0;
    const message = { name, UserId: user, UserName: '成员' + user, Platform: 'onebot', BotId: '42', GuildId: '901', MessageId: 'm' + ++count, ...extra };
    await emit(message, async () => {
      passed++;
      const route = responseRouter.current.find(r => r.selects.includes(name) && r.regular.test(message.MessageText ?? ''));
      if (route) await (await route.handler())(message, async () => {});
    });
    assert.equal(passed, 1);
  };
  const patch = async (values) =>
    admin('updateGroupRules', { patch: values, confirm: true, revision: (await admin('getGroupRules')).revision });
  const join = (u, id) => event('member.add', u, { MessageId: id });
  const records = async () => (await admin('listVerifications')).items;
  const verify = async (id) => (await records()).find((r) => r.userId === id);
  const answer = () => sent.at(-1).text.match(/入群验证 ([A-Z0-9]+)/)[1];
  await t.test('群管操作通过入口后撤销授权，执行前再次校验', async () => {
    const { groupActions } = await import('../lib/features/groups/api.js');
    const { config } = await import('../lib/app/config.js');
    const moderators = config().moderators;
    const actor = { callerApp: 'temporary-moderator' };
    moderators.push(actor.callerApp);
    const action = groupActions.updateGroupRules;
    const input = { ...group, groupId: 'revoked', confirm: true, revision: 0, patch: { guard: true } };
    assert.equal(action.authorize(input, actor), true);
    const pending = action.handler(input, actor);
    moderators.pop();
    await assert.rejects(pending, /群管授权已失效/);
    assert.equal((await reader('getGroupRules', { groupId: input.groupId })).revision, 0);
  });
  await t.test('分群授权写入事务中撤权时回滚，群管调用落库后撤权时不发动作', async t => {
    const { groupActions } = await import('../lib/features/groups/api.js');
    const { config } = await import('../lib/app/config.js');
    const { rules, logs } = await db.sql();
    const { moderators } = config();
    const actor = { callerApp: 'mid-write' };
    const revoke = () => {
      if (moderators.includes(actor.callerApp)) moderators.splice(moderators.indexOf(actor.callerApp), 1);
    };
    const g = { ...group, groupId: '957' };
    for (const model of [rules, logs]) {
      const create = model.create;
      t.mock.method(model, 'create', async function (...args) {
        const row = await create.apply(this, args);
        if (row.get('groupId') === g.groupId) revoke();
        return row;
      });
    }
    try {
      moderators.push(actor.callerApp);
      await assert.rejects(groupActions.setGroupAccess.handler({
        ...g, list: 'admins', userId: '24', enabled: true, revision: 0, confirm: true
      }, actor), /群管授权已失效/);
      assert.equal(await rules.count({ where: g }), 0);
      assert.equal((await reader('getGroupRules', g)).revision, 0);
      moderators.push(actor.callerApp);
      const input = { ...g, action: 'muteAll', requestId: 'blocked', confirm: true };
      await assert.rejects(groupActions.platformAction.handler(input, actor), /群管授权已失效/);
      assert.equal((await logs.findOne({ where: { ...g, actor: actor.callerApp } })).get('state'), 'skipped');
    } finally {
      revoke();
    }
  });
  await t.test('分群配置隔离、读写授权与并发版本保护', async () => {
    await assert.rejects(api.getGroupRules(group));
    assert.equal((await reader('getGroupRules')).revision, 0);
    await assert.rejects(reader('updateGroupRules', { patch: { guard: true }, revision: 0, confirm: true }));
    const change = {
      patch: { welcomeMention:true, notify: true, verify: true, attempts: 2, timeout: 120, reminder: 30, welcome: '欢迎 {user}', leave: '离开 {id}' },
      revision: 0,
      confirm: true
    };
    const results = await Promise.allSettled([admin('updateGroupRules', change), admin('updateGroupRules', change)]);
    assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal((await reader('getGroupRules', { groupId: '902' })).rules.verify, false);
    assert.equal((await reader('getGroupRules', { botId: '43' })).rules.verify, false);
    await assert.rejects(patch({ timeout: 4 }));
    await assert.rejects(patch({requestTemplate:'{flag}'}));
    await patch({requestTemplate:'申请 {openid8}\n理由：{verify}\n风险：{risk}'});
  });
  await t.test('申请去重、重启恢复、敏感标识隐藏、并发反向审批', async () => {
    const request = { value: { flag: 'sensitive-flag', group_id: '901', comment: '申请加入' } };
    await event('private.guild.add', '101', request);
    await event('private.guild.add', '101', request);
    assert.equal(sent.filter(s=>s.text==='申请 101\n理由：申请加入').length,1);
    await join('102', 'join102');
    const code = answer();
    await plugin.onDispose();
    await plugin.onReady();
    observe(group, 'connection.ready');
    assert.equal((await reader('getGroupRules')).rules.verify, true);
    const result = await reader('listJoinRequests');
    assert.equal(result.total, 1);
    assert.equal(JSON.stringify(result).includes('sensitive-flag'), false);
    const managed = await withAppContext('reader', () => api.listManagedGroups({ platform: 'onebot', botId: '42' }));
    assert.equal(managed.items.find((x) => x.groupId === '901').pending, 1);
    const id = result.items[0].id;
    await assert.rejects(admin('decideJoinRequest', { groupId: 'other', id, approve: true, confirm: true }));
    const { requests } = await db.sql();
    const { config } = await import('../lib/app/config.js');
    const { moderators } = config();
    const { groupActions } = await import('../lib/features/groups/api.js');
    const actor = { callerApp: 'claim-revoked' };
    const update = requests.update;
    moderators.push(actor.callerApp);
    requests.update = async function (data, options) {
      const result = await update.call(this, data, options);
      if (data.actor === actor.callerApp && data.state === 'processing') moderators.splice(moderators.indexOf(actor.callerApp), 1);
      return result;
    };
    try {
      await assert.rejects(groupActions.decideJoinRequest.handler({ ...group, id, approve: true, confirm: true }, actor), /群管授权已失效/);
      assert.equal((await requests.findByPk(id)).get('state'), 'pending');
      assert.equal(calls.filter(r => r.action === 'request.guild').length, 0);
    } finally {
      requests.update = update;
      if (moderators.includes(actor.callerApp)) moderators.splice(moderators.indexOf(actor.callerApp), 1);
    }
    const res = await Promise.allSettled([true, false].map((approve) => admin('decideJoinRequest', { id, approve, confirm: true })));
    assert.equal(res.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal(calls.filter((r) => r.action === 'request.guild').length, 1);
    assert.equal(calls.find((r) => r.action === 'request.guild').payload.params.flag, 'sensitive-flag');
    await event('message.create', '102', { MessageText: '入群验证 ' + code });
    assert.equal((await verify('102')).state, 'passed');
    assert.equal(sent.at(-1).text, '欢迎 成员102');
    const welcome = calls.filter(c=>c.action==='message.send').at(-1).payload.params.format;
    assert.ok(welcome.some(f=>f.type==='Mention'&&f.value==='102'));
    await patch({welcomeMention:false});
    for (const [id,extra] of [['9001',{Role:'admin'}],['9002',{Role:'owner'}],['9003',{IsMaster:true}]]){
      await event('member.add',id,extra);
      assert.equal(await verify(id),undefined);
    }
  });
  await t.test('QQ 普通群申请指定群目标，过期与邀请排除', async () => {
    const a = { platform: 'qq-bot', botId: 'qq', groupId: 'open' };
    await event('notice.create', '103', {
      Platform: a.platform,
      BotId: a.botId,
      GuildId: a.groupId,
      value: { group_openid: 'open', member_openid: '103', join_request_id: 'req-7' }
    });
    const id = (await admin('listJoinRequests', a)).items[0].id;
    const r = await admin('decideJoinRequest', { ...a, id, approve: false, confirm: true, reason: '不符合群规' });
    assert.equal(r.state, 'rejected');
    const call = calls.find((r) => r.action === 'request.guild.decide');
    assert.equal(call.payload.target.scope, 'group');
    assert.equal(call.payload.target.targetId, 'open');
    assert.equal(call.payload.params.requestId, 'req-7');
    await event('private.guild.add', '104', { value: { flag: 'old', time: 1 } });
    await event('private.guild.add', '105', { value: { flag: 'invite', sub_type: 'invite' } });
    assert.equal((await admin('listJoinRequests')).total, 2);
    assert.equal((await admin('listJoinRequests', { state: 'expired' })).total, 1);
  });
  await t.test('仅本人答题，普通聊天与重复回执不扣次数，人工放行和退群', async () => {
    await join('106', 'join106');
    const code = answer();
    await event('message.create', '107', { MessageText: '入群验证 ' + code });
    await event('message.create', '106', { MessageText: '你好' });
    assert.equal((await verify('106')).remaining, 2);
    for (const mid of ['wrong1', 'wrong1', 'wrong2'])
      await event('message.create', '106', { MessageText: '入群验证 0000', MessageId: mid });
    const record = await verify('106');
    assert.equal(record.state, 'review');
    assert.ok(!Object.hasOwn(record, 'answer'));
    await admin('reviewVerification', { id: record.id, accept: true, confirm: true });
    assert.equal((await verify('106')).state, 'passed');
    await join('108', 'join108');
    await event('member.remove', '108');
    assert.equal((await verify('108')).state, 'left');
    assert.equal(sent.at(-1).text, '离开 108');
  });
  await t.test('提醒只发一次，超时处置、题目发送失败与重启保护', async () => {
    await patch({ penalty: 'kick' });
    const { challenges } = await db.sql();
    delivered = false;
    await join('109', 'join109');
    delivered = true;
    assert.equal((await verify('109')).state, 'review');
    await join('110', 'join110');
    const n = sent.length;
    await challenges.update({ remindAt: 1 }, { where: { userId: '110' } });
    await tick();
    await tick();
    assert.equal(sent.length, n + 1);
    await challenges.update({ expiresAt: Date.now() - 1 }, { where: { userId: '110' } });
    await tick();
    assert.equal((await verify('110')).state, 'removed');
    await join('111', 'join111');
    await challenges.update({ expiresAt: 1 }, { where: { userId: '111' } });
    await plugin.onDispose();
    await plugin.onReady();
    observe(group, 'connection.ready');
    assert.equal((await verify('111')).state, 'review');
    assert.equal(calls.filter((c) => c.action === 'member.kick').length, 1);
  });
  await t.test('QQ 验证按钮绑定本人、当前题目及顺序，重复回调只记一次', async () => {
    const a = { platform: 'qq-bot', botId: 'qq', groupId: 'open' };
    const identity = { Platform: 'qq-bot', BotId: 'qq', GuildId: 'open' };
    await admin('updateGroupRules', { ...a, revision: 0, patch: { verify: true }, confirm: true });
    groupPlatform.buttons = async () => true;
    await event('member.add', '777', identity);
    const code = answer();
    const read = async () => (await reader('listVerifications', a)).items[0];
    const row = await read();
    assert.equal(row.state, 'pending');
    const prefix = 'acv:' + row.id.slice(0, 16) + ':';
    const message = calls.filter((c) => c.action === 'message.send').at(-1);
    assert.equal(message.payload.target.targetId, 'open');
    const payload = JSON.stringify(message.payload.params.format);
    for (const letter of code) assert.ok(payload.includes(prefix + letter));
    const press = (user, key, mid) => event('interaction.create', user, { ...identity, MessageText: key, InteractionId: mid });
    await press('invalid', prefix + code[0], 'other');
    await press('777', 'acv:aaaaaaaaaaaaaaaa:A', 'stale');
    await press('777', prefix + code[0], 'first');
    await press('777', prefix + code[0], 'first');
    assert.equal((await read()).remaining, 3);
    for (let i = 1; i < 4; i++) await press('777', prefix + code[i], 'bit-' + i);
    assert.equal((await read()).state, 'passed');
    groupPlatform.buttons = async () => false;
  });
  await t.test('违禁词、刷屏阈值、冷却、角色复核、白名单及分群隔离', async () => {
    await patch({ guard: true, words: ['Spam'], exempt: ['113'], wordMute: 31, floodCount: 2, floodSeconds: 10, floodMute: 0 });
    for (const extra of [{ IsMaster: true }, { Role: 'owner' }, { IsBot: true }, { GuildId: '902' }])
      await event('message.create', '112', { MessageText: 'spam', ...extra });
    await event('message.create', '113', { MessageText: 'spam' });
    await event('message.create', '114', { MessageText: 'SPAM' });
    await event('message.create', '114', { MessageText: 'SPAM' });
    role = 'admin';
    await event('message.create', '115', { MessageText: 'spam' });
    role = 'member';
    for (let i = 0; i < 3; i++) await event('message.create', '116', { MessageText: 'text' });
    const logs = await reader('listGuardLogs');
    assert.equal(logs.total, 4);
    assert.equal(logs.items.filter((item) => item.action === 'kick').length, 1);
    assert.equal(logs.items.find((r) => r.userId === '115').state, 'skipped');
    assert.equal(logs.items.find((r) => r.userId === '116').action, 'warn');
    const mutes = calls.filter((c) => c.action === 'member.mute');
    assert.equal(mutes.length, 1);
    assert.equal(mutes[0].payload.params.duration, 31);
  });
  await t.test('关闭本群验证时注销未答题目', async () => {
    await patch({ verify: true });
    await join('199', 'join199');
    assert.equal((await verify('199')).state, 'pending');
    await patch({ verify: false });
    assert.equal((await verify('199')).state, 'cancelled');
  });
  await t.test('分群授权、拒绝提权、指令去重、黑名单申请和重启', async () => {
    await patch({ guard: false, chat: true });
    const access = await reader('getGroupAccess');
    const grant = { revision: access.revision, list: 'admins', userId: '300', enabled: true, confirm: true };
    await assert.rejects(reader('setGroupAccess', grant));
    await admin('setGroupAccess', grant);
    const permission = await reader('checkGroupPermission', { userId: '300' });
    assert.equal(permission.canManage, true);
    assert.equal(permission.canGrant, false);
    assert.equal((await reader('checkGroupPermission', { groupId: 'other', userId: '300' })).canManage, false);
    assert.deepEqual((await reader('getGroupAccess', { groupId: 'other' })).admins, []);
    await assert.rejects(admin('setGroupAccess', grant));
    const chat = (u, cmd, extra = {}) => event('message.create', u, { MessageText: '/管理' + cmd, ...extra });
    const mutes = () => calls.filter((x) => x.action === 'member.mute').length;
    const before = mutes();
    await chat('301', '禁言 302 10m');
    assert.equal(mutes(), before);
    await chat('300', '授权 301');
    assert.deepEqual((await reader('getGroupAccess')).admins, ['300']);
    await chat('300', '禁言 302 10m', { MessageId: 'once' });
    await chat('300', '禁言 302 10m', { MessageId: 'once' });
    assert.equal(mutes(), before + 1);
    assert.equal(calls.filter((x) => x.action === 'member.mute').at(-1).payload.params.duration, 600);
    await chat('303', '授权 301', { IsMaster: true });
    await chat('303', '撤权 300', { IsMaster: true });
    assert.deepEqual((await reader('getGroupAccess')).admins, ['301']);
    await chat('301', '禁言 #3');
    assert.equal(mutes(), before + 1);
    await chat('303', '禁言 302 10m', { IsMaster: true, Role: 'owner' });
    assert.equal(mutes(), before + 2);
    await chat('303', '禁言 301 10m', { IsMaster: true });
    assert.equal(mutes(), before + 2);
    const priorInfo = groupPlatform.info;
    let checks = 0;
    try {
      groupPlatform.info = async (g, id) => {
        if (id === '301' && ++checks > 1) throw Error('无法核实操作者身份');
        return priorInfo(g, id);
      };
      await chat('301', '禁言 302 10m');
      assert.equal(checks, 2);
      assert.equal(mutes(), before + 2);
    } finally {
      groupPlatform.info = priorInfo;
    }
    await event('private.guild.add', '9001', { value: { flag: 'approval-test', group_id: '901' } });
    await chat('301', '入群申请');
    await event('private.guild.add', '9002', { value: { flag: 'approval-second', group_id: '901' } });
    await chat('301', '同意 1');
    assert.equal((await reader('listJoinRequests')).items.find((x) => x.userId === '9001').state, 'approved');
    await chat('301', '拉黑 305');
    await plugin.onDispose();
    await plugin.onReady();
    observe(group, 'connection.ready');
    assert.deepEqual((await reader('getGroupAccess')).blacklist, ['305']);
    await event('private.guild.add', '305', { value: { flag: 'blocked', group_id: '901' } });
    assert.equal((await reader('listJoinRequests')).items.find((x) => x.userId === '305').state, 'rejected');
    const kicks = () => calls.filter((x) => x.action === 'member.kick').length;
    const start = kicks();
    await join('305', 'again');
    assert.equal(kicks(), start + 1);
    await chat('301', '解除拉黑 305');
    assert.deepEqual((await reader('getGroupAccess')).blacklist, []);
  });
  await t.test('QQ 平台黑名单独立于本地规则，限制平台、授权和重复提交', async () => {
    const a = { platform: 'qq-bot', botId: 'qq', groupId: 'open' };
    observe(a, 'connection.ready');
    const command = { ...a, requestId: 'op', userId: '305', action: 'ban', confirm: true };
    await assert.rejects(reader('platformAction', command));
    await assert.rejects(admin('platformAction', { ...command, platform: 'onebot' }));
    const { operations } = await import('../lib/features/groups/api.js');
    const saved = { platformAction: operations.platformAction, listPlatformBlacklist: operations.listPlatformBlacklist };
    for (const [name, fn] of Object.entries(saved)) operations[name] = (...args) => runAdapter(scope, () => fn(...args));
    try {
      assert.equal((await reader('listPlatformBlacklist', a)).items[0].userId, 'bad');
      assert.equal((await admin('platformAction', command)).state, 'confirmed');
      await assert.rejects(admin('platformAction', command));
      assert.equal((await admin('platformAction', { ...command, requestId: 'undo', action: 'unban' })).state, 'confirmed');
    } finally {
      Object.assign(operations, saved);
    }
  });
  await t.test('清理绑定发起人、群、有效期和原名单，复核发言、入群时间及身份', async () => {
    const { platform } = await import('../lib/infrastructure/platform.js');
    const { directory } = await import('../lib/features/groups/rules.js');
    const { coverage } = await db.sql();
    const day = 86400000,
      now = Date.now(),
      joinedAt = now - 40 * day;
    await coverage.upsert({ id: directory(group), since: now - 60 * day });
    const rows = ['401', '402', '403', '404', '405', '406', '407', '408', '301', '42'].map((id) => ({
      id,
      name: id,
      note: '',
      role: 'member',
      joinedAt
    }));
    rows[3].role = 'owner';
    rows[4].joinedAt = 0;
    rows[5].joinedAt = now - 90 * day;
    rows[6].protected = true;
    const orig = platform.fetchList,
      info = groupPlatform.info;
    let partial = false;
    platform.fetchList = async () => ({ rows, partial });
    groupPlatform.info = async (g, id) => ({ joinedAt, role: id === '408' ? 'admin' : 'member', protected: false });
    try {
      const preview = () => admin('previewCleanup', { days: 30 });
      const finish = (id, more = {}) => admin('resolveCleanup', { id, execute: true, confirm: true, ...more });
      await assert.rejects(reader('previewCleanup', { days: 30 }));
      let p = await preview();
      assert.deepEqual(
        p.items.map((x) => x.userId),
        ['401', '402', '403', '408']
      );
      await assert.rejects(finish(p.id, { groupId: 'other' }));
      assert.equal((await finish(p.id, { execute: false })).cancelled, true);
      await assert.rejects(finish(p.id));
      p = await preview();
      const { expirePlans } = await import('../lib/features/groups/cleanup.js');
      expirePlans(p.expiresAt);
      await assert.rejects(finish(p.id));
      p = await preview();
      partial = true;
      await assert.rejects(finish(p.id));
      partial = false;
      p = await preview();
      await event('message.create', '402', { MessageText: '回来啦' });
      rows[2].joinedAt = now - 35 * day;
      const result = await finish(p.id);
      assert.deepEqual(
        result.items.map((x) => x.state),
        ['confirmed', 'skipped', 'skipped', 'skipped']
      );
      await assert.rejects(finish(p.id));
      assert.equal(
        (await admin('previewCleanup', { days: 0 })).items.some((x) => x.userId === '402'),
        false
      );
    } finally {
      platform.fetchList = orig;
      groupPlatform.info = info;
    }
  });
  await t.test('统计去重、累计排序、潜水筛选、跨群隔离、昵称变更与重启', async () => {
    const g = { ...group, groupId: 'stats' };
    const say = (u, n, m) => event('message.create', u, { GuildId: g.groupId, UserName: n, MessageId: m, MessageText: 'hello' });
    await say('801', '旧名', 'a');
    await say('801', '旧名', 'a');
    await say('801', '新名', 'b');
    await say('802', '其他', 'c');
    const { captureNames } = await import('../lib/features/groups/stats.js');
    await captureNames(g, [{ id: '801', name: '同步昵称' }]);
    await captureNames(g, [{ id: '801', name: '同步昵称' }]);
    await plugin.onDispose();
    await plugin.onReady();
    observe(group, 'connection.ready');
    const ranked = await reader('listSpeakers', g);
    assert.deepEqual(
      ranked.items.map((x) => x.messages),
      [2, 1]
    );
    assert.equal((await reader('getGroupCard', { ...g, view: 'ranking' })).rows[0].value, '2 次');
    assert.deepEqual(
      (await reader('getNicknameHistory', { ...g, userId: '801' })).items.map((x) => x.name),
      ['同步昵称', '新名', '旧名']
    );
    assert.equal((await reader('getNicknameHistory', { userId: '801' })).items.length, 0);
    const { speakers } = await db.sql();
    const { directory } = await import('../lib/features/groups/rules.js');
    await speakers.update({ lastSeen: Date.now() - 8 * 86400000 }, { where: { directory: directory(g), userId: '801' } });
    assert.equal((await reader('listSpeakers', { ...g, inactive: true })).items[0].userId, '801');
    assert.equal((await reader('listSpeakers', g)).total, 1);
    await assert.rejects(reader('listSpeakers', { days: 0 }));
  });
  await t.test('本地审批白名单、风险留审、黑名单优先与重复上报', async () => {
    await patch({ notify: false, autoApprove: true, allow: ['701', '702', '703'], blacklist: ['703'] });
    const req = (u, risk_tips = '') => event('private.guild.add', u, { value: { risk_tips, flag: 'auto' + u, group_id: '901' } });
    const before = calls.filter((c) => c.action === 'request.guild').length;
    await req('701');
    await req('701');
    await req('702', '高风险');
    await req('703');
    await req('704');
    const rows = (await admin('listJoinRequests')).items;
    assert.deepEqual(
      ['701', '702', '703', '704'].map((u) => rows.find((r) => r.userId === u).state),
      ['approved', 'pending', 'rejected', 'pending']
    );
    const {decide}=await import('../lib/features/groups/records.js');
    const pending=rows.find(r=>r.userId==='704');
    const stale={...group,id:pending.id,confirm:true};
    await assert.rejects(decide({...stale,approve:false},'auto','blacklist'),/审批策略已变更/);
    await assert.rejects(decide({...stale,approve:true},'allowlist','allowlist'),/审批策略已变更/);
    assert.equal((await admin('listJoinRequests')).items.find(r=>r.id===pending.id).state,'pending');
    assert.equal(calls.filter((c) => c.action === 'request.guild').length, before + 2);
  });
  await t.test('QQ 审批策略遍历分页、创建、更新、共享保护及授权', async () => {
    const a = { platform: 'qq-bot', botId: 'qq', groupId: 'open' };
    observe(a, 'connection.ready');
    const { operations } = await import('../lib/features/groups/api.js');
    const original = { getJoinPolicy: operations.getJoinPolicy, setJoinPolicy: operations.setJoinPolicy };
    let saved,
      shared = false;
    const mock = {
      resources: new Map(),
      now: Date.now,
      async action({ action, payload }) {
        const p = payload.params;
        if (action === 'request.policy.list') {
          if (!p.pagination.Cursor) return [{ code: 2000, data: { Items: [], HasMore: true, NextCursor: 'page2' } }];
          return [
            { code: 2000, data: { Items: saved ? [{ ...saved, guildIds: shared ? ['open', 'other'] : ['open'] }] : [], HasMore: false } }
          ];
        }
        if (action === 'request.policy.create') saved = { id: 'one', enabled: p.enabled };
        if (action === 'request.policy.update') saved.enabled = p.enabled;
        return [{ code: 2000, data: saved }];
      }
    };
    try {
      for (const [k, fn] of Object.entries(original)) operations[k] = (...args) => runAdapter(mock, () => fn(...args));
      assert.equal((await reader('getJoinPolicy', a)).id, '');
      const data = { ...a, enabled: true, id: '', confirm: true };
      await assert.rejects(reader('setJoinPolicy', data));
      assert.equal((await admin('setJoinPolicy', data)).enabled, true);
      await assert.rejects(admin('setJoinPolicy', data));
      assert.equal((await admin('setJoinPolicy', { ...data, id: 'one', enabled: false })).enabled, false);
      shared = true;
      await assert.rejects(admin('setJoinPolicy', { ...data, id: 'one' }));
    } finally {
      Object.assign(operations, original);
    }
  });
  await t.test('图形卡片发送、快捷审批单次消费、权限复核、群和用户绑定及过期', async () => {
    const a = { platform: 'qq-bot', botId: 'qq', groupId: 'open' },
      ident = { Platform: 'qq-bot', BotId: 'qq', GuildId: 'open' };
    await admin('updateGroupRules', {
      ...a,
      revision: (await reader('getGroupRules', a)).revision,
      patch: { chat: true, cards: true, admins: ['a1'], notify: false },
      confirm: true
    });
    await event('notice.create', 'target', { ...ident, value: { join_request_id: 'click-5', member_openid: 'target' } });
    const card = await reader('getGroupCard', { ...a, view: 'requests' });
    const { transport, issueButton, expireButtons, renderCard } = await import('../lib/features/groups/cards.js');
    const webp = await renderCard(card);
    assert.equal(webp.toString('ascii', 8, 12), 'WEBP');
    assert.equal(imageSize(webp).width, 820);
    const rendered = await reader('renderGroupCard', { ...a, view: 'panel' });
    assert.equal(rendered.readUInt32BE(16), 820);
    const original = transport.send;
    const mock = {
      ...scope,
      resources: new Map(),
      async action(p) {
        if (p.action === 'media.resource.capabilities')
          return [{ code: 2000, data: { combinations: { image: { buttonGroup: true }, markdown: { buttonGroup: true } } } }];
        return scope.action(p);
      }
    };
    try {
      transport.send = (...args) => runAdapter(mock, () => original(...args));
      const room = { ...a, groupId: 'publicgroup' };
      const daily = { ...(await reader('getGroupRules',room)).rules.daily, enabled: true };
      await admin('updateGroupRules', { ...room, revision: 0, patch: { interaction: true, chat: false, daily, interactionMenu:true,activityRanking:true,memberProfile:true,annualGroup:true,annualPersonal:true }, confirm: true });
      const publicEvent = { ...ident, GuildId: room.groupId };
      const messages = () => calls.filter(c => c.action === 'message.send');
      const initial = messages().length;
      await event('message.create', 'guest', { ...publicEvent, MessageText: '/群概况' });
      assert.equal(messages().length, initial + 1);
      const callback = JSON.stringify(messages().at(-1).payload.params.format).match(/aci:[a-f0-9-]+/);
      assert.ok(callback);
      for (const user of ['other', 'guest', 'guest'])
        await event('interaction.create', user, { ...publicEvent, MessageText: callback[0], InteractionId: 'public' + ++count });
      assert.equal(messages().length, initial + 2);
      const delivery = await admin('sendGroupReport',{ ...room, kind:'daily', revision:1, confirm:true });
      assert.equal(delivery.mode, 'buttons');
      const reportButton = JSON.stringify(messages().at(-1).payload.params.format).match(/aci:[a-f0-9-]+/);
      assert.ok(reportButton);
      for(const user of ['guest','other'])
        await event('interaction.create', user, { ...publicEvent, MessageText: reportButton[0], InteractionId:'report'+ ++count });
      assert.equal(messages().length,initial+4);
      assert.equal((await reader('getGroupInteraction',room)).messages, 1);
      await event('message.create', 'guest', {...publicEvent, MessageText:'/群聊互动'});
      const menuButtons=JSON.stringify(messages().at(-1).payload.params.format).match(/aci:[a-f0-9-]+/g);
      assert.ok(menuButtons?.length>=8);
      const menuStart=messages().length;
      for(const key of [...menuButtons.slice(1,3),...menuButtons.slice(5,7)])
        await event('interaction.create','guest',{...publicEvent, MessageText:key, InteractionId:'menu'+ ++count});
      assert.equal(messages().length,menuStart+4);

      await assert.rejects(reader('sendGroupCard', { ...a, view: 'panel', confirm: true }));
      const receipt = await admin('sendGroupCard', { ...a, view: 'requests', confirm: true });
      assert.equal(receipt.mode, 'buttons');
      const payload = calls.filter((c) => c.action === 'message.send').at(-1).payload;
      assert.equal(payload.target.targetId, 'open');
      const button = JSON.stringify(payload.params.format).match(/acg:[a-f0-9-]+/)[0];
      const press = (u, k, extra = {}) =>
        event('interaction.create', u, { ...ident, MessageText: k, InteractionId: 'press' + ++count, ...extra });
      const before = () => calls.filter((c) => c.action === 'request.guild.decide' || c.action === 'request.decide').length;
      const row = async () => (await admin('listJoinRequests', a)).items.find((x) => x.userId === 'target');
      await press('unauthorized', button);
      const { takeButton } = await import('../lib/features/groups/cards.js');
      assert.ok(takeButton(a, 'a1', button));
      await press('a1', button);
      assert.equal((await row()).state, 'approved');
      await event('notice.create', 'otherTarget', { ...ident, value: { join_request_id: 'click-6', member_openid: 'otherTarget' } });
      const another = async () => (await admin('listJoinRequests', a)).items.find((x) => x.userId === 'otherTarget');
      const accept = '同意 ' + (await another()).id;
      const b = issueButton(a, 'a1', accept);
      expireButtons(Date.now() + 300001);
      await press('a1', b);
      const key = issueButton(a, 'a1', accept);
      await press('a1', key, { GuildId: 'other' });
      await press('other', key);
      assert.equal((await another()).state, 'pending');
      await press('a1', key);
      assert.equal((await another()).state, 'approved');
      const countAfter = before();
      await press('a1', key);
      assert.equal(before(), countAfter);
      const mute = async (seconds) => {
        await event('message.create', 'a1', { ...ident, MessageText: '/管理禁言 888 ' + seconds });
        const sent = calls.filter((x) => x.action === 'message.send').at(-1).payload;
        return JSON.stringify(sent.params.format).match(/acg:[a-f0-9-]+/)[0];
      };
      const old = await mute(120),
        recent = await mute(300);
      const cnt = () => calls.filter((x) => x.action === 'member.mute' && x.payload.params.duration === 0).length;
      const start = cnt();
      await press('a1', old);
      assert.equal(cnt(), start);
      await press('a1', recent);
      assert.equal(cnt(), start + 1);
      await press('a1', recent);
      assert.equal(cnt(), start + 1);
      const fallback = await runtimeScope.run(
        {
          ...mock,
          resources: new Map(),
          async action(p) {
            if (p.action === 'message.send') return [{ code: 4000, data: null, message: '媒体上传失败' }];
            return mock.action(p);
          }
        },
        () => original(a, card)
      );
      assert.equal(fallback.mode, 'text');
      assert.equal(fallback.state, 'confirmed');
      const beforeUnknown = sent.length;
      const uncertain = await runtimeScope.run(
        {
          ...mock,
          resources: new Map(),
          async action(p) {
            return p.action === 'message.send' ? [{ code: 4000, message: 'unknown', data: null }] : mock.action(p);
          }
        },
        () => original(a, card)
      );
      assert.equal(uncertain.state, 'unconfirmed');
      assert.equal(sent.length, beforeUnknown);
    } finally {
      transport.send = original;
    }
  });
  await t.test("逐项验证群管卡片与按钮", async () => { role="member"; await (await import("./management-cards.mjs")).checkCards({admin,event,runAdapter,scope,sent,db,observe,groupPlatform}); });
  await t.test('群内配置、验证重发和放行、清空确认及群主审批限制', async () => {
    role = 'member';
    await patch({ chat: true, admins: ['301'], verify: true, ownerApproval: true, words: [], guard: false });
    const cmd = (msg) => event('message.create', '301', { MessageText: msg });
    const { transport } = await import('../lib/features/groups/cards.js');
    const originalSend = transport.send;
    const cards = [];
    try {
      transport.send = async (_, card) => cards.push(card);
      await cmd('/群管帮助');
      const beforeHash = sent.length;
      for (const text of ['#管理帮助', '#管理帮助 文字', '#群信息', '#群成员', '#入群申请', '#进群验证']) await cmd(text);
      assert.equal(sent.length, beforeHash);
      assert.equal(cards.length, 0);
      await cmd('/管理帮助');
      await cmd('管理帮助');
      assert.deepEqual(cards.map(card => card.title), ['管理帮助']);
      assert.ok(cards[0].subtitle.includes('/管理帮助 文字'));
    } finally {
      transport.send = originalSend;
    }
    const beforeHelp = sent.length;
    await cmd('管理员在吗');
    assert.equal(sent.length, beforeHelp);
    await cmd('/管理帮助 文字');
    assert.match(sent.at(-1).text, /\/管理帮助/);
    await cmd('/管理开关 开');
    await cmd('/管理刷屏设置 12 7 90');
    await cmd('/管理违禁词 添加 词一');
    await cmd('/管理违禁词 清空');
    const code = sent.at(-1).text.split(' ').at(-1);
    await cmd('/管理违禁词 确认清空 invalid');
    const rules = (await reader('getGroupRules')).rules;
    assert.equal(rules.floodSeconds, 12);
    assert.deepEqual(rules.words, ['词一']);
    await cmd('/管理违禁词 确认清空 ' + code);
    assert.deepEqual((await reader('getGroupRules')).rules.words, []);
    await cmd('/入群申请');
    assert.match(sent.at(-1).text, /仅群主/);
    await cmd('/进群验证 关');
    await assert.rejects(admin('restartVerification', { userId: '9011', confirm: true }));
    await cmd('/管理开启验证');
    await cmd('/管理重新验证 9011');
    const first = await verify('9011');
    assert.equal(first.state, 'pending');
    await admin('restartVerification', { userId: '9011', confirm: true });
    assert.equal((await records()).find((x) => x.id === first.id).state, 'cancelled');
    await cmd('/管理绕过验证 9011');
    assert.ok((await records()).some((x) => x.userId === '9011' && x.state === 'passed'));
    await assert.rejects(admin('bypassVerification', { userId: '9011', confirm: true }));
    assert.ok((await reader('groupStats')).verified >= 1);
  });
  await t.test('群资料、成员与机器人权限查询，撤回仅限本群最近回执', async () => {
    const { operations } = await import('../lib/features/groups/api.js');
    const { rememberReply } = await import('../lib/features/groups/details.js');
    const saved = {
      getGroupInfo: operations.getGroupInfo,
      getGroupBotInfo: operations.getGroupBotInfo,
      recallGroupReply: operations.recallGroupReply
    };
    const mock = {
      ...scope,
      resources: new Map(),
      async action(p) {
        if (p.action === 'guild.info') return [{ code: 2000, data: { GuildName: '群名', MemberCount: 123 } }];
        if (p.action === 'guild.bot.info')
          return [{ code: 2000, data: { role: 'admin', adminPermissions: [{ authorized: true, permission: 'mute' }] } }];
        return scope.action(p);
      }
    };
    try {
      for (const [name, fn] of Object.entries(saved)) operations[name] = (...args) => runAdapter(mock, () => fn(...args));
      assert.equal((await reader('getGroupInfo')).name, '群名');
      assert.deepEqual((await reader('getGroupBotInfo', { platform: 'qq-bot', botId: 'qq', groupId: 'open' })).permissions, ['mute']);
      assert.equal((await reader('getGroupMember', { userId: '111' })).role, 'member');
      rememberReply(group, [{ code: 2000, data: { id: 'owned' } }]);
      await assert.rejects(reader('recallGroupReply', { confirm: true }));
      await assert.rejects(admin('recallGroupReply', { groupId: 'other', confirm: true }));
      assert.equal((await admin('recallGroupReply', { confirm: true })).state, 'confirmed');
      await assert.rejects(admin('recallGroupReply', { confirm: true }));
    } finally {
      Object.assign(operations, saved);
    }
  });
  await t.test('历史申请按平台分页补录且不触发在线审批或通知', async () => {
    const a = { platform: 'qq-bot', botId: 'qq', groupId: 'open' };
    observe(a, 'connection.ready');
    const { operations } = await import('../lib/features/groups/api.js');
    const old = operations.syncJoinRequests;
    const mock = {
      resources: new Map(),
      now: Date.now,
      async action({ action, payload }) {
        assert.equal(action, 'request.guild.list');
        if (!payload.params.pagination.Cursor)
          return [
            {
              code: 2000,
              data: {
                Items: [{ id: 'f1', userId: 'user-1', guildId: 'open', verification: { questions: [{ question: 'q', answer: 'a' }] } }],
                HasMore: true,
                NextCursor: 'pg2'
              }
            }
          ];
        return [
          { code: 2000, data: { Items: [{ id: 'f2', userId: 'user-2', guildId: 'open', approvedByStrategyId: 's' }], HasMore: false } }
        ];
      }
    };
    const started = sent.length;
    try {
      operations.syncJoinRequests = (...args) => runAdapter(mock, () => old(...args));
      await assert.rejects(reader('syncJoinRequests', a));
      const { requests } = await db.sql();
      const { groupActions } = await import('../lib/features/groups/api.js');
      const { moderators } = (await import('../lib/app/config.js')).config();
      const actor = { callerApp: 'sync-historical-requests' };
      const revoke = () => {
        if (moderators.includes(actor.callerApp)) moderators.splice(moderators.indexOf(actor.callerApp), 1);
      };
      const bulk = requests.bulkCreate;
      const fetchPage = mock.action;
      let pages = 0;
      try {
        moderators.push(actor.callerApp);
        mock.action = async request => {
          pages++;
          revoke();
          return fetchPage(request);
        };
        await assert.rejects(groupActions.syncJoinRequests.handler(a, actor), /群管授权已失效/);
        assert.equal(pages, 1);
        mock.action = fetchPage;
        moderators.push(actor.callerApp);
        requests.bulkCreate = async function (...args) {
          const result = await bulk.apply(this, args);
          revoke();
          return result;
        };
        await assert.rejects(groupActions.syncJoinRequests.handler(a, actor), /群管授权已失效/);
        assert.equal(await requests.count({ where: { ...a, userId: 'user-1' } }), 0);
      } finally {
        mock.action = fetchPage;
        requests.bulkCreate = bulk;
        revoke();
      }
      assert.equal((await admin('syncJoinRequests', a)).inserted, 2);
      assert.equal((await admin('syncJoinRequests', a)).inserted, 0);
      assert.equal(sent.length, started);
      const rows = (await reader('listJoinRequests', a)).items;
      assert.equal(rows.find((x) => x.userId === 'user-1').detail, 'q a');
      assert.equal(rows.find((x) => x.userId === 'user-2').state, 'approved');
    } finally {
      operations.syncJoinRequests = old;
    }
  });
  await t.test('验证延迟与退群取消、字符集和个性化消息、临时禁言归属', async () => {
    const { temporary } = await import('../lib/features/groups/quiz-mute.js');
    const a = { platform: 'qq-bot', botId: 'qq', groupId: 'open' },
      ident = { Platform: 'qq-bot', BotId: 'qq', GuildId: 'open' };
    const { challenges } = await db.sql();
    const old = { ...temporary },
      buttons = groupPlatform.buttons;
    let deadline = 0;
    const changes = [];
    groupPlatform.buttons = async () => true;
    temporary.lookup = async () => deadline;
    temporary.set = async (g, u, v) => {
      deadline = v;
      changes.push(v);
      return true;
    };
    try {
      await admin('updateGroupRules', {
        ...a,
        confirm: true,
        revision: (await reader('getGroupRules', a)).revision,
        patch: {
          verify: true,
          delaySeconds: 5,
          choiceCount: 6,
          choiceSets: ['cn'],
          choiceTargets: 2,
          attempts: 15,
          successText: '通过 {user}',
          muteDuring: true
        }
      });
      const send = async (u) => {
        await event('member.add', u, ident);
        assert.equal((await challenges.findOne({ where: { userId: u } })).get('state'), 'scheduled');
        await challenges.update({ remindAt: 1 }, { where: { userId: u } });
      };
      await send('gone');
      await event('member.remove', 'gone', ident);
      await tick();
      assert.equal(changes.length, 0);
      await send('temp1');
      await tick();
      assert.ok(deadline > Date.now());
      const code = sent.at(-1).text.match(/入群验证 ([\u4e00-\u9fff]{2})/)[1];
      await event('message.create', 'temp1', { ...ident, MessageText: '入群验证 ' + code });
      assert.equal(deadline, 0);
      assert.equal(sent.at(-1).text, '通过 成员temp1');
      await send('temp2');
      await tick();
      deadline += 10000;
      await admin('bypassVerification', { ...a, userId: 'temp2', confirm: true });
      assert.ok(deadline > Date.now());
      const n = changes.length;
      await send('temp3');
      await tick();
      assert.equal(changes.length, n);
    } finally {
      groupPlatform.buttons = buttons;
      Object.assign(temporary, old);
    }
  });
  await t.test('平台矩阵、身份回退、禁言时间和管理操作通过 SDK 与框架 hook', async () => {
    const { operations } = await import('../lib/features/groups/api.js');
    const original = groupPlatform.info;
    const saved = { platformAction: operations.platformAction, getGroupMuteState: operations.getGroupMuteState };
    const sent = [];
    let role = 'owner',
      stamp = Math.floor(Date.now() / 1000) + 900,
      fail = false;
    const adapter = {
      ...scope,
      async action({ action, payload }) {
        sent.push({ action, payload });
        const id = payload.UserId ?? payload.params?.userId;
        const member = { user_id: id, group_id: 901, role: id === '42' ? role : 'member', join_time: 1700000000 };
        if (action === 'member.info') return [{ code: 2000, data: { data: { member } } }];
        if (action === 'member.list')
          return [
            {
              code: 2000,
              data: {
                members: [
                  { user_id: 111, muted_until: stamp },
                  { user_id: 112, shut_up_timestamp: 0 }
                ]
              }
            }
          ];
        return [{ code: 2000, data: fail ? false : {} }];
      }
    };
    try {
      for (const [k, fn] of Object.entries(saved)) operations[k] = (...args) => runAdapter(adapter, () => fn(...args));
      groupPlatform.info = (...args) => runtimeScope.run(adapter, () => rawInfo(...args));
      for (const platform of ['onebot', 'icqq', 'milky']) {
        const g = { ...group, platform };
        observe(g, 'connection.ready');
        const caps = await reader('getGroupCapabilities', g);
        assert.equal(caps.role, 'owner');
        assert.ok(caps.items.some((x) => x.key === 'admin' && x.status === 'available'));
        assert.ok(!caps.items.some((x) => ['buttons', 'blacklist', 'policy', 'syncRequests'].includes(x.key)));
        assert.doesNotMatch((await reader('getGroupHelp', g)).text, /平台黑名单|自动审批 开启/);
        assert.deepEqual(
          (await reader('getGroupMuteState', g)).members.map((x) => x.userId),
          ['111']
        );
        const act = (action, id = action) => ({ ...g, userId: '111', action, requestId: id, value: '测试', confirm: true });
        await assert.rejects(reader('platformAction', act('rename')));
        await assert.rejects(admin('platformAction', act('ban')));
        for (const [action, hook, param, v] of [
          ['rename', 'guild.update', 'name', '测试'],
          ['grantAdmin', 'member.admin', 'enable', true],
          ['title', 'member.title', 'title', '测试'],
          ['card', 'member.card', 'card', '测试'],
          ['muteAll', 'guild.mute', 'enable', true]
        ]) {
          assert.equal((await admin('platformAction', act(action))).state, 'confirmed');
          assert.equal(sent.at(-1).action, hook);
          assert.equal(sent.at(-1).payload.params[param], v);
          assert.equal(sent.at(-1).payload.GuildId, g.groupId);
          if (hook.startsWith('member')) assert.equal(sent.at(-1).payload.UserId, '111');
          await assert.rejects(admin('platformAction', act(action)));
        }
        role = 'admin';
        await assert.rejects(admin('platformAction', act('grantAdmin', 'no')));
        role = 'owner';
        fail = true;
        assert.equal((await admin('platformAction', act('card', 'failed'))).state, 'unconfirmed');
        fail = false;
      }
      stamp = undefined;
      await assert.rejects(reader('getGroupMuteState'));
      const qq = await reader('getGroupCapabilities', { platform: 'qq-bot', botId: 'offline' });
      assert.ok(qq.items.some((x) => x.key === 'policy' && x.status === 'offline'));
      assert.ok(!qq.items.some((x) => x.key === 'admin' || x.key === 'welcomeMention'));
      assert.ok((await reader('getGroupCapabilities', { platform: 'discord' })).items.some((x) => x.key === 'timeout'));
      assert.ok(!sent.some((x) => x.action === 'member.ban'));
      const { support } = await import('../lib/features/groups/support.js');
      assert.equal(support('onebot', { onebot: { version: 12 } }).managed, false);
      assert.equal(support('onebot', { onebot: { version: 11 }, '@alemonjs/onebot': { version: 12 } }).managed, false);
      const { sync } = await import('../lib/features/contacts/index.js');
      const channel = { platform: 'qq-bot', botId: 'channelbot', groupId: 'channel1' };
      await sync(channel, 'groups', async () => ({ partial: true, rows: [{ id: channel.groupId, name: '频道', note: '' }] }));
      assert.deepEqual((await reader('getGroupCapabilities', channel)).items, []);
      await assert.rejects(admin('updateGroupRules', { ...channel, revision: 0, patch: { chat: true }, confirm: true }));
      await assert.rejects(admin('updateGroupRules', { platform: 'kook', revision: 0, patch: { verify: true }, confirm: true }));
    } finally {
      groupPlatform.info = original;
      Object.assign(operations, saved);
    }
  });
  await t.test('频道管理经 Expose 调用真实 hooks，隔离频道、成员与平台权限', async () => {
    const { operations } = await import('../lib/features/groups/api.js');
    const { support } = await import('../lib/features/groups/support.js');
    const { messageContext } = await import('../lib/features/groups/platform.js');
    const { settings } = await import('../lib/features/groups/rules.js');
    const old = {},
      info = groupPlatform.info,
      resolve = groupPlatform.resolveRequestGroup;
    const communityCalls = [];
    let identityReads = 0;
    let rename = false;
    const mock = {
      resources: new Map(),
      now: Date.now,
      async action({ action, payload }) {
        communityCalls.push({ action, payload });
        if (action === 'guild.capabilities') return [{ code: 2000, data: { rename, muteAll: true } }];
        const u = payload.UserId ?? payload.params?.userId;
        const data =
          {
            'channel.list': {
              items: [
                { id: '501', name: '通知', type: payload.event?.Platform === 'kook' ? 1 : 0 },
                { id: '502', name: '语音', type: 2 }
              ]
            },
            'role.list': [
              { id: '22', name: '成员' },
              { id: '23', managed: true, name: '托管' }
            ],
            'member.list': { Items: [{ UserId: '81', UserName: '测试成员' }] },
            'guild.info': { id: '901', owner_id: '99' },
            'member.info': {
              status: u === '88' || (action === 'member.info' && u === '83' && ++identityReads > 1) ? 'administrator' : 'member',
              user: { id: u, username: '成员', bot: u === '90' },
              roles: ['22']
            },
            'member.search': [{ user: { id: '81', username: '成员' } }]
          }[action] ?? {};
        return [{ code: 2000, data }];
      }
    };
    try {
      for (const k of [
        'getGroupCapabilities',
        'platformAction',
        'communityAction',
        'listCommunityMembers',
        'listGroupChannels',
        'listGroupRoles',
        'searchGroupMembers',
        'updateGroupRules',
        'checkGroupPermission'
      ]) {
        old[k] = operations[k];
        operations[k] = (...args) => runAdapter(mock, () => old[k](...args));
      }
      groupPlatform.info = (...args) => runtimeScope.run(mock, () => rawInfo(...args));
      let seq = 0;
      for (const platform of ['discord', 'kook']) {
        const g = { ...group, platform };
        observe(g, 'connection.ready');
        const caps = await reader('getGroupCapabilities', g);
        const has = (k) => caps.items.some((x) => x.key === k);
        assert.ok(has('roles') && has('channels') && !has('approval') && !has('muteAll') && !has('legacy'));
        assert.equal(has('timeout'), platform === 'discord');
        assert.equal(has('voiceMute'), platform === 'kook');
        assert.equal((await reader('listGroupChannels', g)).items[0].text, true);
        assert.equal((await reader('listGroupRoles', g)).items[1].locked, true);
        assert.equal((await reader('searchGroupMembers', { ...g, keyword: 'me' })).items[0].id, '81');
        const save = (patch) => admin('updateGroupRules', { ...g, revision: 0, patch, confirm: true });
        await assert.rejects(save({ channelId: '502' }));
        await assert.rejects(save({ channelId: '777' }));
        await assert.rejects(save({ interaction: true }));
        await save({ channelId: '501', interaction: true, admins: ['86'], welcome: '欢迎', chat: true, guard: true, words: ['bad'] });
        assert.equal(settings(g).rules.channelId, '501');
        for (const ChannelId of ['501', '555'])
          await event('message.create', '456', { Platform: platform, ChannelId, MessageText: 'hello' });
        assert.equal((await reader('getGroupInteraction',g)).messages,1);
        assert.equal((await reader('checkGroupPermission', { ...g, userId: '86' })).canManage, true);
        assert.equal((await reader('checkGroupPermission', { ...g, userId: '99' })).canGrant, true);
        assert.equal(messageContext(g).ChannelId, '501');
        assert.equal(messageContext(g, { name: 'message.create', GuildId: '901', ChannelId: '555' }).ChannelId, '555');
        const at = communityCalls.length;
        await runtimeScope.run(mock, () => actualSay(g, '通知'));
        assert.equal(communityCalls[at].action, 'message.send.channel');
        assert.equal(communityCalls[at].payload.ChannelId, '501');
        assert.equal(communityCalls[at].payload.BotId, g.botId);
        const cmd = (action, extra = {}) => ({ ...g, action, requestId: 'p' + ++seq, confirm: true, userId: '81', ...extra });
        const exec = (...args) => admin('communityAction', cmd(...args));
        await assert.rejects(reader('communityAction', cmd('kick')));
        await assert.rejects(exec('kick', { userId: '99' }));
        await assert.rejects(exec('ban', { userId: '90' }));
        await assert.rejects(exec('assignRole', { resourceId: '23' }));
        await assert.rejects(exec('deleteChannel', { resourceId: '501' }));
        await assert.rejects(exec('renameChannel', { resourceId: '999', value: 'bad' }));
        await assert.rejects(exec('timeout', { seconds: 2419201 }));
        await assert.rejects(exec(platform === 'kook' ? 'timeout' : 'voiceMute', { seconds: 30 }));
        await assert.rejects(admin('platformAction', cmd('muteAll')));
        const pairs = [
          ['assignRole', 'role.assign'],
          ['removeRole', 'role.remove'],
          ['createRole', 'role.create'],
          ['renameRole', 'role.update'],
          ['deleteRole', 'role.delete'],
          ['createChannel', 'channel.create'],
          ['renameChannel', 'channel.update'],
          ['kick', 'member.kick'],
          ['card', 'member.card'],
          ['ban', 'member.ban'],
          ['unban', 'member.unban'],
          ...(platform === 'kook'
            ? [
                ['voiceMute', 'member.voice.mute', true],
                ['voiceUnmute', 'member.voice.mute', false]
              ]
            : [
                ['timeout', 'member.mute', 30],
                ['clearTimeout', 'member.mute', 0],
                ['rename', 'guild.update'],
                ['pin', 'message.pin'],
                ['unpin', 'message.unpin'],
                ['deleteMessage', 'message.delete']
              ])
        ];
        for (const [a, hook, duration] of pairs) {
          const command = cmd(a, { resourceId: a.endsWith('Role') ? '22' : '501', messageId: '800', value: '新名称', seconds: 30 });
          assert.equal((await admin('communityAction', command)).state, 'confirmed', a);
          const last = communityCalls.at(-1);
          assert.equal(last.action, hook);
          if (duration !== undefined)
            assert.equal(hook === 'member.voice.mute' ? last.payload.params.enable : last.payload.params.duration, duration);
          if (hook.startsWith('message.')) assert.equal(last.payload.ChannelId, '501');
          if (hook === 'role.assign') assert.equal(last.payload.RoleId, '22');
          if (a === 'kick') await assert.rejects(admin('communityAction', command));
        }
      }
      const v = support('onebot', { onebot: { version: 12 } });
      assert.ok(v.events && !v.managed && !v.approval);
      const { getConfigValue } = await import('alemonjs');
      const config = getConfigValue(),
        scoped = runtimeScope.run(mock, () => getConfigValue());
      const before = config.onebot;
      try {
        scoped.onebot = config.onebot = { version: 12 };
        const v12 = await reader('getGroupCapabilities');
        assert.equal(v12.protocol, 'OneBot 12');
        assert.ok(
          v12.items.some((x) => x.key === 'verification') && !v12.items.some((x) => ['approval', 'kick', 'mute', 'rename'].includes(x.key))
        );
        await assert.rejects(admin('platformAction', { action: 'muteAll', requestId: 'mustnot', confirm: true }));
        await assert.rejects(reader('listJoinRequests'));
        rename = true;
        assert.ok((await reader('getGroupCapabilities')).items.some((x) => x.key === 'rename'));
        await admin('platformAction', { action: 'rename', value: '测试名称', requestId: 'group-rename-v12', confirm: true });
        assert.equal(communityCalls.at(-1).action, 'guild.update');
        await runtimeScope.run(mock, () => actualSay(group, '测试主动消息'));
        assert.equal(communityCalls.at(-1).action, 'message.send.channel');
        assert.equal(communityCalls.at(-1).payload.ChannelId, '901');
        const vgroup = { groupId: '991' };
        await admin('updateGroupRules', { ...vgroup, patch: { guard: true, words: ['testword'] }, revision: 0, confirm: true });
        await event('message.create', '800', { GuildId: '991', MessageText: 'testword' });
        assert.equal((await reader('listGuardLogs', vgroup)).items[0].action, 'warn');
      } finally {
        delete scoped.onebot;
        if (before === undefined) delete config.onebot;
        else config.onebot = before;
      }
      for (const platform of ['telegram', 'line', 'slack', 'feishu', 'matrix', 'mattermost', 'google-chat', 'teams', 'twitch']) {
        const room = { platform, botId: '42', groupId: platform === 'telegram' ? '-901' : 'room' };
        observe(room, 'connection.ready');
        const caps = await reader('getGroupCapabilities', room);
        const has = (k) => caps.items.some((x) => x.key === k);
        assert.ok(has('roomMembers') && !has('kick') && !has('muteAll'));
        const sample = await reader('listCommunityMembers', room);
        assert.ok(sample.partial && sample.items[0].id === '81');
        const exec = (action, more = {}) =>
          admin('communityAction', { ...room, action, userId: '81', requestId: 'act' + ++seq, confirm: true, ...more });
        if (has('serverKick')) assert.equal((await exec('kick')).state, 'confirmed');
        else await assert.rejects(exec('kick'));
        if (has('roomDelete')) {
          await exec('deleteMessage', { messageId: '87' });
          assert.equal(communityCalls.at(-1).action, 'message.delete');
          assert.equal(communityCalls.at(-1).payload.ChannelId, room.groupId);
        }
        if (has('roomPins')) {
          await exec('pin', { messageId: '87' });
          assert.equal(communityCalls.at(-1).payload.ChannelId, room.groupId);
        }
        if (platform === 'telegram') {
          assert.ok(has('roomMuteAll'));
          for (const action of ['muteAll', 'unmuteAll']) {
            await exec(action);
            assert.equal(communityCalls.at(-1).action, 'guild.mute');
            assert.equal(communityCalls.at(-1).payload.params.enable, action === 'muteAll');
          }
          const beforeRoleChange = communityCalls.length;
          const changed = await exec('timeout', { seconds: 120, userId: '83' });
          assert.equal(changed.state, 'skipped', 'role changed while recording moderation request');
          assert.equal(identityReads, 2);
          assert.ok(communityCalls.slice(beforeRoleChange).every(x=>x.action==='member.info'));
          await assert.rejects(exec('timeout', { seconds: 10 }));
          await exec('timeout', { seconds: 120 });
          assert.equal(communityCalls.at(-1).payload.params.duration, 120);
          await exec('adminTitle', { userId: '88', value: '管理' });
          assert.equal(communityCalls.at(-1).action, 'member.title');
          await admin('updateGroupRules', { ...room, revision: 0, confirm: true, patch: { welcome: '欢迎 {id}' } });
          await event('member.add', '100', {
            Platform: 'telegram',
            GuildId: '-901',
            value: { new_chat_members: [{ id: 201 }, { id: 202 }, { id: 203, is_bot: true }] }
          });
          assert.deepEqual(
            sent.slice(-2).map((x) => x.text),
            ['欢迎 201', '欢迎 202']
          );
        }
      }
      const dy = { ...group, platform: 'douyin' };
      observe(dy, 'connection.ready');
      const caps = await reader('getGroupCapabilities', dy);
      assert.ok(caps.items.some((x) => x.key === 'approval'));
      await assert.rejects(admin('communityAction', { ...dy, action: 'kick', userId: '81', confirm: true, requestId: 'k' }));
      assert.equal(
        (await admin('communityAction', { ...dy, action: 'rename', value: '新群', confirm: true, requestId: 'rename' })).state,
        'confirmed'
      );
      groupPlatform.resolveRequestGroup = async (g) => {
        assert.equal(g.groupId, 'short');
        return '901';
      };
      await event('private.guild.add', '91', {
        Platform: 'douyin',
        GuildId: '',
        IsPrivate: true,
        value: { flag: 'secret', groupId: 'short' },
        comment: '申请加入'
      });
      const application = (await reader('listJoinRequests', dy)).items[0];
      assert.ok(application.detail.includes('申请加入'));
      const start = calls.length;
      await admin('decideJoinRequest', { ...dy, id: application.id, approve: false, reason: '后台原因', confirm: true });
      assert.equal(calls[start].action, 'request.guild');
      assert.equal(calls[start].payload.params.reason, '');
      assert.equal(calls[start].payload.params.flag, 'secret');
    } finally {
      Object.assign(operations, old);
      groupPlatform.info = info;
      groupPlatform.resolveRequestGroup = resolve;
    }
  });
  await (await import("./interaction.mjs")).interactionTest(t,{admin,reader,event,sent,group});
  await (await import("./annual.mjs")).annualTest(t,{admin,reader,event,sent,group});
  await (await import("./group-reports.mjs")).reportsTest(t,{admin,reader,event,sent,group});
  const { testImport } = await import('./legacy.mjs');
  await testImport(t, { reader, admin, group, withAppContext, api, plugin, observe, db });
}
