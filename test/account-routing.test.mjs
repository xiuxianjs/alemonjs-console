import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

test('同一 OneBot 12 连接的多账号分流、失去路由能力与账号下线', async t => {
  const cwd = process.cwd(),
    dir = await mkdtemp(join(tmpdir(), 'ac-account-'));
  process.chdir(dir);
  const { ResultCode, getConfig, shutdownLogger } = await import('alemonjs');
  const { runtimeScope } = await import(new URL('./common/runtime-scope.js', import.meta.resolve('alemonjs')));
  const { close } = await import('../lib/infrastructure/sql.js');
  const { delivery } = await import('../lib/features/contacts/push.js');
  const { socialOps } = await import('../lib/features/contacts/social.js');
  const { social } = await import('../lib/features/contacts/management.js');
  const { startWorker, stopWorker, available, reconcileAccounts, observe } = await import('../lib/features/contacts/worker.js');
  const { routable } = await import('../lib/infrastructure/routing.js');
  t.after(async () => {
    await stopWorker();
    await close();
    getConfig().dispose();
    await shutdownLogger();
    process.chdir(cwd);
    await rm(dir, { recursive: true, force: true });
  });
  const a = { platform: 'onebot', botId: 'qq:42' },
    b = { platform: 'onebot', botId: 'chat:user:42' };
  const bot = ({ botId }, ready = true) => ({ BotId: botId, state: ready ? 'ready' : 'offline', canRouteByBotId: true });
  let bots = [bot(a), bot(b)];
  const calls = [];
  const scope = {
    resources: new Map(),
    now: Date.now,
    async action({ action, payload }) {
      if (action === 'connection.status') return [{ code: ResultCode.Ok, data: { Platform: 'onebot', bots } }];
      calls.push({ action, payload });
      return [{ code: ResultCode.Ok, data: [] }];
    }
  };
  await runtimeScope.run(scope, async () => {
    await startWorker();
    for (let i = 0; i < 50 && !available(a); i++) await wait(10);
    assert.ok(available(a) && available(b));
    const live = () => social({ op: 'bots', refresh: true });
    assert.ok((await live()).every(x => !x.routingBlocked && x.features.includes('sendUser')));
    assert.equal(await delivery.online({ ...b, app: 'fixture' }), true);
    await social({ op: 'friends', bot: JSON.stringify([b.platform, b.botId]) });
    assert.ok(calls.some(x => x.action === 'me.friends' && x.payload.BotId === b.botId));
    const [send] = await delivery.prepare({ ...b, blocks: [{ type: 'text', text: 'fixture' }] }, { scope: 'user', id: '39' });
    assert.equal(await send(), true);
    const sent = calls.find(x => x.action === 'message.send.user');
    assert.equal(sent.payload.BotId, b.botId);
    assert.equal(sent.payload.target.BotId, b.botId);
    reconcileAccounts([{ ...a, ready: true }, { ...b, ready: false }]);
    observe(b, 'member.add', '39');
    assert.ok(available(a) && !available(b));
    reconcileAccounts([{ ...a, ready: true, canRouteByBotId: true }, { ...b, ready: true, canRouteByBotId: true }]);
    assert.ok(available(a) && available(b));
    reconcileAccounts([]);
    assert.ok(!available(a) && !available(b));
    reconcileAccounts([{ ...a, ready: true }, { ...b, ready: true }]);
    assert.ok(!available(a) && !available(b));
    const caps = await socialOps.getSocialCapabilities(b);
    assert.equal(caps.online, false);
    assert.equal(caps.routingBlocked, true);
    bots = bots.map(x => ({ ...x, canRouteByBotId: false }));
    assert.ok((await live()).every(x => x.routingBlocked && !x.features.includes('sendUser')));
    assert.deepEqual(await social({ op: 'mediaInfo', platform: 'onebot', uploads: 1 }), { accounts: [] });
    await assert.rejects(social({ op: 'friends', bot: JSON.stringify([a.platform, a.botId]) }), /多个账号/);
    assert.equal(await delivery.online(a), false);
    bots = [bot(a), bot(b, false)];
    assert.equal(await delivery.online(a), true);
    assert.equal(await delivery.online(b), false);
    await stopWorker();
    await startWorker();
    for (let i = 0; i < 50 && !available(a); i++) await wait(10);
    assert.ok(available(a) && !available(b));
    const milky = [
      { Platform: 'milky', BotId: '1', state: 'ready' },
      { Platform: 'milky', BotId: '2', state: 'ready' }
    ];
    assert.equal(routable(milky, 'milky', '1'), false);
    assert.equal(routable([milky[0], milky[0]], 'milky', '1'), false);
  });
});
