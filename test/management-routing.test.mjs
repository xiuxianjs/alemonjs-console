import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('群管帮助通过 ALemonJS 路由响应未配置的群，其他群管操作默认关闭', async t => {
  const cwd = process.cwd();
  const dir = await mkdtemp(join(tmpdir(), 'console-management-'));
  process.chdir(dir);
  const { getConfig, getConfigValue, shutdownLogger } = await import('alemonjs');
  const { createTestApp } = await import('alemonjs/testing');
  const plugin = (await import('../lib/index.js')).default.callback;
  const app = createTestApp();
  app.actions.on('media.resource.capabilities', () => [{ code: 2000, data: {} }]);
  t.after(async () => {
    await plugin.onDispose();
    await app.dispose();
    getConfig().dispose?.();
    await shutdownLogger();
    process.chdir(cwd);
    await rm(dir, { recursive: true, force: true });
  });
  const { middlewareRouter, responseRouter } = plugin.register();
  await app.mount({ middlewareRouter, responseRouter }, {}, 'alemonjs-console');
  await plugin.onReady();
  const { catalog } = await import('alemonjs/panel');
  const entries = app.run(() => catalog());
  const triggers = entries.filter(item => item.kind === '路由').map(item => item.trigger);
  assert.equal(triggers.length, 55);
  assert.ok(triggers.every(trigger => trigger.startsWith('/柠檬')));
  assert.equal(new Set(triggers).size, triggers.length);
  for (const trigger of ['/柠檬帮助', '/柠檬管理帮助', '/柠檬管理禁言', '/柠檬管理成员', '/柠檬状态', '/柠檬发言榜', '/柠檬群日报', '/柠檬互动', '/柠檬我的年度报告']) {
    assert.ok(entries.some(item => item.kind === '路由' && item.trigger === trigger && item.description), trigger);
  }
  let id = 0;
  const send = async (text, extra = {}) => {
    await app.clock.advance(2000);
    return app.dispatch(Object.assign(app.events.groupMessage({ text }), {
      Platform: 'onebot', BotId: '42', GuildId: '901', ChannelId: '901', UserId: '301', MessageId: String(++id)
    }, extra));
  };
  for (const text of ['/柠檬管理面板', '/柠檬管理禁言 301 10', '管理帮助', '#管理帮助', '/柠檬管理帮助其他']) {
    assert.equal((await send(text)).messages.length, 0);
  }
  const plain = await send('/柠檬管理帮助 文字');
  assert.equal(plain.messages.length, 1);
  assert.match(JSON.stringify(plain.messages), /管理帮助/);
  for (const old of ['/管理帮助', '/柠檬管理 帮助 文字', '/群成员', '/机器人状态', '#柠檬管理帮助', '!柠檬管理帮助', '柠檬管理帮助']) {
    assert.equal((await send(old, { IsMaster: true })).messages.length, 0, old);
  }
  assert.match(JSON.stringify((await send('/柠檬帮助')).messages), /柠檬管理帮助/);
  assert.equal((await send('/柠檬状态')).messages.length, 0);
  assert.equal((await send('/柠檬状态 未知', { IsMaster: true })).messages.length, 0);
  const status = await send('/柠檬状态 今日', { IsMaster: true });
  assert.match(JSON.stringify(status.messages), /机器人当前可响应/);
  const card = await send('/柠檬管理帮助');
  assert.equal(card.messages.length, 1);
  assert.match(JSON.stringify(plain.messages), /本群未开启管理指令/);
  const qq = { Platform: 'qq-bot', SpaceId: 'GROUP:901', Target: { scope: 'group', targetId: '901', BotId: '42' } };
  assert.equal((await send('/柠檬管理帮助', qq)).messages.length, 1);
  assert.equal((await send('/柠檬管理帮助', { IsBot: true })).messages.length, 0);
  assert.equal((await send('/柠檬管理帮助', { IsPrivate: true })).messages.length, 0);
  const { cacheImported, defaults } = await import('../lib/features/groups/rules.js');
  const { saveRules } = await import('../lib/engine/storage.js');
  const { commandText } = await import('../lib/features/card-delivery.js');
  const { sql } = await import('../lib/infrastructure/sql.js');
  const g = { platform: 'onebot', botId: '42', groupId: '901' };
  assert.equal((await send('/柠檬发言榜')).messages.length, 0);
  cacheImported(g, { ...defaults, interaction: true, interactionCards: false });
  const ranking = await send('/柠檬发言榜 今日 1');
  assert.equal(ranking.messages.length, 1);
  assert.match(JSON.stringify(ranking.messages), /发言榜/);
  assert.equal((await send('/柠檬发言榜 错误参数')).messages.length, 0);
  const { interactionSeen } = await sql();
  const fault = t.mock.method(interactionSeen, 'create', async () => { throw Error('fixture: receipt write failed'); });
  try {
    const delivery = { MessageId: 'failed-receipt' };
    assert.equal((await send('/柠檬群概况', delivery)).messages.length, 1);
    assert.equal((await send('/柠檬群概况', delivery)).messages.length, 0);
    assert.ok(fault.mock.callCount() >= 1);
  } finally {
    fault.mock.restore();
  }

  const config = app.run(() => getConfigValue());
  const previousApps = config.apps;
  config.apps = { ...previousApps, 'alemonjs-console': { enabled: true, command: { prefix: '!' } } };
  assert.equal((await send('!柠檬我的发言 今日')).messages.length, 1);
  const command = app.run(() => commandText('/柠檬群概况'));
  assert.equal(command, '!柠檬群概况');
  assert.equal((await send(command)).messages.length, 1);
  config.apps = previousApps;
  app.run(() => saveRules([{ trigger: '/柠檬群概况', text: '自定义群概况', aliases: [], image: '', help: false, automatic: false, enabled: true }]));
  const custom = await send('/柠檬群概况');
  assert.equal(custom.messages.length, 1);
  assert.match(JSON.stringify(custom.messages), /自定义群概况/);
  cacheImported(g, { ...defaults, interaction: true, blacklist: ['301'] });
  assert.equal((await send('/柠檬发言榜')).messages.length, 0);
});
