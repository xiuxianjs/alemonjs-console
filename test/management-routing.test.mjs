import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('群管帮助通过 ALemonJS 路由响应未配置的群，其他群管操作默认关闭', async t => {
  const cwd = process.cwd();
  const dir = await mkdtemp(join(tmpdir(), 'console-management-'));
  process.chdir(dir);
  const { getConfig, shutdownLogger } = await import('alemonjs');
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
  let id = 0;
  const send = async (text, extra = {}) => {
    await app.clock.advance(2000);
    return app.dispatch(Object.assign(app.events.groupMessage({ text }), {
      Platform: 'onebot', BotId: '42', GuildId: '901', ChannelId: '901', UserId: '301', MessageId: String(++id)
    }, extra));
  };
  for (const text of ['/管理面板', '/管理禁言 301 10', '管理帮助', '#管理帮助', '/管理帮助其他']) {
    assert.equal((await send(text)).messages.length, 0);
  }
  const plain = await send('/管理帮助 文字');
  assert.equal(plain.messages.length, 1);
  assert.match(JSON.stringify(plain.messages), /管理帮助/);
  const card = await send('/管理帮助');
  assert.equal(card.messages.length, 1);
  assert.match(JSON.stringify(plain.messages), /本群未开启管理指令/);
  const qq = { Platform: 'qq-bot', SpaceId: 'GROUP:901', Target: { scope: 'group', targetId: '901', BotId: '42' } };
  assert.equal((await send('/管理帮助', qq)).messages.length, 1);
  assert.equal((await send('/管理帮助', { IsBot: true })).messages.length, 0);
  assert.equal((await send('/管理帮助', { IsPrivate: true })).messages.length, 0);
});
