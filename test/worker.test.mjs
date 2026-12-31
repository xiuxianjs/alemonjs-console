import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await wait(50);
  }
  throw Error('后台同步超时');
}
test('独立后台同步与群管，无 Web 服务器', async (t) => {
  const old = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), 'console-db-'));
  process.chdir(dir);
  process.env.CFG_PATH = join(dir, 'test.yaml');
  const mysql = process.env.CONSOLE_TEST_MY_SOCKET;
  if (mysql && (!process.env.XIUXIAN_PERF_OWNER || !/^\/tmp\/path-read\.[A-Za-z0-9]+\/my\.sock$/.test(mysql)))
    throw Error('仅允许专用临时数据库');
  const named = process.env.CONSOLE_TEST_PG_SOCKET;
  if (named && !/^\/tmp\/acpg\.[a-zA-Z0-9]+$/.test(named)) throw Error('仅允许专用临时数据库');
  writeFileSync(
    process.env.CFG_PATH,
    'apps: []\nalemonjs-console:\n  activity: true\n  moderators: [example-admin, segment-manager, second-manager]\n  pushers: [example-pusher, other-pusher, segment-manager, second-manager]\n  groupReaders: [reader]\n' +
      (mysql
        ? `  database: ac-test\ndb:\n  instances:\n    ac-test:\n      dialect: mysql\n      mysql:\n        uri: mysql://root@localhost/console_test?socketPath=${encodeURIComponent(
            mysql
          )}\n`
        : named
        ? `  database: ac-test\ndb:\n  instances:\n    ac-test:\n      dialect: pgsql\n      pgsql:\n        host: ${named}\n        user: console_test\n        database: postgres\n`
        : '')
  );
  const core = await import('alemonjs');
  const plugin = (await import('../lib/index.js')).default.callback;
  const db = await import('../lib/infrastructure/sql.js');
  const { platform } = await import('../lib/infrastructure/platform.js');
  const { runtimeScope } = await import(new URL('./common/runtime-scope.js', import.meta.resolve('alemonjs')));
  const { withAppContext } = await import(new URL('./application/runtime/app-context.js', import.meta.resolve('alemonjs')));
  const { actions, flushActivity } = await import('../lib/features/moderation/index.js');
  const { createFileStore, closeSequelize } = await import('@alemonjs/db');
  const store = createFileStore('alemonjs-console');
  const { hash } = await import('../lib/infrastructure/storage.js');
  const { listFriends, listGroups, listMembers, moderateMember } = await import('alemonjs-console/client');
  const { sync } = await import('../lib/features/contacts/index.js');
  const { expose, middlewareRouter } = plugin.register();
  core.registerExpose('alemonjs-console', expose.getConfigs());
  const legacy = { platform: 'icqq', botId: 'legacy' };
  const file = hash('icqq', 'legacy', 'friends') + '.json';
  await store.writeFile('accounts/' + file, JSON.stringify(legacy));
  await store.writeFile(
    file,
    JSON.stringify({ ...legacy, kind: 'friends', updatedAt: 12, items: [{ id: 'x', name: '旧好友', note: '' }] })
  );
  t.after(async () => {
    await plugin.onDispose();
    if (named || mysql) await closeSequelize('ac-test');
    core.getConfig().dispose();
    await core.shutdownLogger();
    process.chdir(old);
    rmSync(dir, { recursive: true, force: true });
  });
  const a = { platform: 'onebot', botId: '42' },
    q = { ...a, groupId: '17' };
  let generation = 0,
    fail = false,
    repeat = false;
  const calls = [];
  const scope = {
    resources: new Map(),
    now: Date.now,
    async action({ action, payload }) {
      calls.push([action, payload]);
      const ok = (data) => [{ code: core.ResultCode.Ok, data }];
      if (action === 'connection.status') return ok({ Platform: 'onebot', bots: [{ BotId: '42', state: 'ready' }] });
      if (payload.BotId === 'legacy') return [{ code: 4000 }];
      if (action === 'me.friends') return ok([{ user_id: 7, nickname: '小柠檬', remark: '100%' }]);
      if (action === 'guild.list') return ok([{ group_id: 17, group_name: '测试群' }]);
      if (action === 'member.list') {
        if (payload.BotId === 'qq-short') {
          if (payload.params.After === '0') return ok({ Items: [{ UserId: 'a' }], NextCursor: 'opaque', HasMore: true });
          assert.equal(payload.params.After, 'opaque');
          return ok({ Items: [{ UserId: 'b' }], HasMore: false });
        }
        if (payload.BotId === 'qq') {
          if (payload.params.After === '0' || repeat) return ok(Array.from({ length: 100 }, (_, i) => ({ user: { id: String(i + 1) } })));
          return ok([{ user: { id: '101', username: '最后一位' } }]);
        }
        if (fail) return [{ code: 4000 }];
        return ok({
          members: [
            { user_id: 7, card: '群员' + generation, role: 'member' },
            { user_id: 8, role: 'admin' }
          ]
        });
      }
      if (['member.mute', 'member.kick'].includes(action)) return ok({});
      throw Error(action);
    }
  };
  for (const [api, k] of [
    [platform, 'fetchList'],
    [platform, 'discover'],
    [actions, 'execute']
  ]) {
    const f = api[k];
    api[k] = (...args) => runtimeScope.run(scope, () => f(...args));
  }
  if (!named && !mysql) {
    const { DatabaseSync } = await import('node:sqlite');
    mkdirSync('data/alemonjs-console',{recursive:true});
    const oldDb = new DatabaseSync('data/alemonjs-console/console.sqlite');
    try {
      oldDb.exec('CREATE TABLE ac_contact_imports (id VARCHAR(64) PRIMARY KEY, directory VARCHAR(64), createdAt BIGINT, summary TEXT, issues TEXT, undo TEXT)');
      for(const actor of ['控制台','segment-manager']) {
        oldDb.prepare('INSERT INTO ac_contact_imports VALUES (?, ?, 1, ?, ?, NULL)').run(actor,'legacy-directory',JSON.stringify({actor}),'[]');
      }
    } finally {oldDb.close();}
  }
  await plugin.onReady();
  const emit = await middlewareRouter.current[0].handler();
  const send = async (event) => emit({ Platform: 'onebot', BotId: '42', GuildId: '17', UserId: '7', ...event }, async () => {});
  if (!named && !mysql) await t.test('旧版 SQL 导入记录按原始调用方补全权限',async()=>{
    const {contactImports} = await db.sql();
    for(const actor of ['控制台','segment-manager']) {
      const entry = await contactImports.findByPk(actor);
      assert.equal(entry.get('caller'),actor === '控制台' ? hash('panel',undefined) : hash('plugin',actor));
      assert.equal(entry.get('issues'),'[]');
    }
  });
  await t.test('真实 SQL 引擎、旧数据迁移、启动同步与字符搜索', async () => {
    assert.equal((await db.sql()).db.getDialect(), mysql ? 'mysql' : named ? 'postgres' : 'sqlite');
    assert.equal((await listFriends(legacy)).items[0].name, '旧好友');
    await until(async () => (await listMembers(q)).total === 2);
    assert.equal((await listFriends({ ...a, search: '%' })).total, 1);
    assert.equal((await listFriends({ ...a, search: '_' })).total, 0);
    assert.equal((await listGroups(a)).items[0].name, '测试群');
    assert.equal((await listMembers(q)).items[1].role, 'admin');
    assert.equal((await listMembers({ ...q, groupId: '18' })).total, 0);
    if (!named && !mysql) assert.equal(readFileSync('data/alemonjs-console/console.sqlite').subarray(0, 15).toString(), 'SQLite format 3');
  });
  await t.test('事件刷新与最近发言、失败保留', async () => {
    generation++;
    await send({ name: 'member.add' });
    await send({ name: 'message.create', UserName: '小柠檬' });
    await flushActivity();
    await until(async () => (await listMembers(q)).items[0]?.name === '群员1');
    assert.ok((await listMembers(q)).items[0].lastSeen);
    const last = (await listMembers(q)).updatedAt;
    fail = true;
    const n = calls.length;
    await send({ name: 'member.remove' });
    await until(() => calls.length > n);
    assert.equal((await listMembers(q)).updatedAt, last);
    fail = false;
  });
  await t.test('QQ 频道逐页收齐，重复游标不覆盖旧成员', async () => {
    const b = { platform: 'qq-bot', botId: 'qq', groupId: 'channel' };
    const request = () => sync(b, 'members', () => platform.fetchList(b, 'members', b.groupId));
    await request();
    assert.equal((await listMembers({ ...b, offset: 100 })).items[0].name, '最后一位');
    const short = await platform.fetchList({ ...b, botId: 'qq-short' }, 'members', b.groupId, undefined, true);
    assert.deepEqual(
      short.rows.map((x) => x.id),
      ['a', 'b']
    );
    repeat = true;
    await assert.rejects(request(), /游标重复/);
    assert.equal((await listMembers(b)).total, 101);
  });
  await t.test('写操作授权、显式确认、管理员保护与持久化去重', async () => {
    const c = { ...q, userId: '7', requestId: 'mute-1', operation: 'mute', seconds: 60, confirm: true };
    const call = (data) => withAppContext('example-admin', () => moderateMember(data));
    await assert.rejects(moderateMember(c));
    await assert.rejects(call({ ...c, confirm: false }));
    await assert.rejects(call({ ...c, userId: '8' }));
    assert.equal((await call(c)).state, 'confirmed');
    assert.equal((await call(c)).state, 'confirmed');
    await assert.rejects(call({ ...c, seconds: 20 }));
    assert.equal(calls.filter(([op]) => op === 'member.mute').length, 1);
    assert.equal((await call({ ...c, operation: 'unmute', requestId: 'undo', seconds: 0 })).state, 'confirmed');
    assert.equal((await call({ ...c, operation: 'kick', requestId: 'remove', seconds: 0 })).state, 'confirmed');
  });
  await t.test('原子替换失败保留、不同群成员隔离及分页', async () => {
    const b = { ...q, groupId: '18' };
    await sync(b, 'members', async () => Array.from({ length: 521 }, (_, i) => ({ id: String(i), name: '好友' + i, note: '' })));
    assert.equal((await listMembers({ ...b, offset: 520 })).items[0].name, '好友520');
    const { save } = await import('../lib/infrastructure/storage.js');
    const invalid = { id: 'bad', name: '重复测试', note: '' };
    await assert.rejects(save({ ...b, kind: 'members', updatedAt: 123, items: [invalid, invalid] }));
    assert.equal((await listMembers(b)).total, 521);
    assert.equal((await listMembers(q)).total, 2);
  });
  await t.test('群列表完整删除回收、部分结果保留', async () => {
    await sync(a, 'groups', async () => ({ rows: [], partial: true }));
    assert.equal((await listGroups(a)).total, 1);
    await sync(a, 'groups', async () => []);
    assert.equal((await listMembers(q)).total, 0);
  });
  const { groupsTest } = await import('./groups.mjs');
  await t.test('跨插件推送权限、目标路由、请求去重、回执和通讯录刷新', async () => {
    const client = await import('alemonjs-console/client');
    const { socialOps } = await import('../lib/features/contacts/social.js');
    const push = socialOps.pushMessage;
    const log = [];
    const fixture = {
      resources: new Map(),
      now: Date.now,
      async action({ action, payload }) {
        log.push({ action, payload });
        return [{ code: 2000, data: payload.UserId !== '91' }];
      }
    };
    runtimeScope.run(fixture, () => core.getConfigValue())['alemonjs-console'] = { pushers: ['example-pusher'] };
    socialOps.pushMessage = (...args) => runtimeScope.run(fixture, () => push(...args));
    const run = (fn) => withAppContext('example-pusher', fn);
    const cmd = { ...a, scope: 'user', id: '90', text: '运营通知', confirm: true, requestId: 'push-1' };
    try {
      assert.ok((await client.getSocialCapabilities(a)).features.includes('sendUser'));
      await assert.rejects(withAppContext('example-admin', () => client.pushMessage(cmd)));
      await assert.rejects(run(() => client.pushMessage({ ...cmd, confirm: false })));
      const pair = await Promise.all([1, 2].map(() => run(() => client.pushMessage(cmd))));
      assert.ok(pair.some((x) => x.state === 'confirmed'));
      assert.equal(log.length, 1);
      assert.equal(log[0].action, 'message.send.user');
      assert.equal(log[0].payload.UserId, '90');
      assert.equal(log[0].payload.BotId, a.botId);
      await assert.rejects(run(() => client.pushMessage({ ...cmd, text: '不同内容' })));
      const receipt = await run(() => client.getPushReceipt({ ...a, requestId: cmd.requestId }));
      assert.equal(receipt.state, 'confirmed');
      const failed = { ...cmd, id: '91', requestId: 'push-2' };
      for (let i = 0; i < 2; i++) assert.equal((await run(() => client.pushMessage(failed))).state, 'unconfirmed');
      assert.equal(log.length, 2);
      const r = await run(() => client.pushMessage({ ...cmd, scope: 'group', id: '17', requestId: 'group-msg' }));
      assert.equal(r.state, 'confirmed');
      assert.equal(log.at(-1).payload.ChannelId, '17');
      await assert.rejects(run(() => client.syncContacts({ ...a, kind: 'friends' })));
      const updated = await withAppContext('example-admin', () => client.syncContacts({ ...a, kind: 'friends' }));
      assert.ok(updated.total);
    } finally {
      socialOps.pushMessage = push;
    }
  });
  await (await import('./push.mjs')).pushTests(t, { a, db, withAppContext });
  await groupsTest(t, { emit, plugin, db, withAppContext, runtimeScope });
});
