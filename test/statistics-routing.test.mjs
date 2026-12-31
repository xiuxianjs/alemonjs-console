import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
test('real command and message lifecycle persist separate anonymous metrics without opening the panel', async (t) => {
  const cwd = process.cwd(),
    dir = await mkdtemp(join(tmpdir(), 'stats-router-'));
  process.chdir(dir);
  const { Router, shutdownLogger, getConfig } = await import('alemonjs');
  const { createTestApp } = await import('alemonjs/testing');
  const { lifecycle } = await import('../lib/app/lifecycle.js');
  const { sql, close } = await import('../lib/infrastructure/sql.js');
  const { messageStats } = await import('../lib/features/statistics/messages.js');
  const app = createTestApp({ config: { 'alemonjs-console': { statistics: true }, apps: { main: { command: { prefix: '/' } } } } });
  t.after(async () => {
    await app.dispose();
    await close();
    getConfig().dispose?.();
    await shutdownLogger();
    process.chdir(cwd);
    await rm(dir, { recursive: true, force: true });
  });
  const router = Router.create({ events: ['message.create'] });
  router.use('统计', () => () => {});
  await app.mount(
    { responseRouter: router.define },
    { onCommandFinished: lifecycle.onCommandFinished, onEventFinished: lifecycle.onEventFinished },
    'main'
  );
  const event = app.events.groupMessage({ text: '/统计 secret-argument' });
  Object.assign(event, { Platform: 'onebot', BotId: '42', UserId: 'secret-user', MessageId: 'secret-id' });
  await app.dispatch(event);
  const rows = await (await sql()).messageStats.findAll();
  assert.doesNotMatch(JSON.stringify(rows), /secret-argument|secret-user|secret-id/);
  const stats = await messageStats({ platform: 'onebot', botId: '42', from: Date.now() - 60000, until: Date.now() + 1 });
  assert.equal(stats.messages, 1);
  assert.deepEqual(
    stats.commands.map((c) => [c.command, c.completed]),
    [['统计', 1]]
  );
});
