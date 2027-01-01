import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { instance } from './instance.mjs';
const fixture = await instance();
try {
  const { platform } = await import('../lib/infrastructure/platform.js');
  const { pushCall, tickPushes, delivery, stopPushes, startPushes } = await import('../lib/features/contacts/push.js');
  const q = { platform: 'icqq', botId: '885', requestId: 'batch-benchmark' };
  const baseline = process.argv.includes('--baseline');
  let checks = 0;
  const sent = new Set();
  platform.social = async (input) => {
    assert.equal(input.op, 'bots');
    if (baseline || input.refresh) {
      checks++;
      await delay(8);
    }
    return [{ Platform: q.platform, BotId: q.botId, state: 'ready' }];
  };
  delivery.prepare = async (_, to) => [
    async () => {
      assert(!sent.has(to.id));
      sent.add(to.id);
      return true;
    }
  ];
  const targets = Array.from({ length: 60 }, (_, i) => ({ scope: 'user', id: String(10000 + i) }));
  await pushCall('createPush', { ...q, targets, confirm: true, blocks: [{ type: 'text', text: '模拟批量投递' }] });
  const start = performance.now();
  for (let i = 0; i < targets.length; i++) await tickPushes();
  const elapsed = performance.now() - start;
  const result = await pushCall('getPush', q);
  assert.equal(result.state, 'confirmed');
  assert.equal(sent.size, targets.length);
  assert.equal(checks, targets.length * (baseline ? 2 : 1));
  console.log('BENCH', sent.size, checks, elapsed.toFixed(1) + ' ms', ((sent.size * 1000) / elapsed).toFixed(1) + '/s');
  const target = { platform: 'onebot', botId: '98' };
  const live = { Platform: 'onebot', BotId: '98', state: 'ready' };
  const blocked = async (requestId, bots, app) => {
    platform.social = async (input) => (input.refresh ? bots : [live]);
    const input = { ...target, requestId };
    await pushCall(
      'createPush',
      { ...input, targets: targets.slice(0, 2), confirm: true, blocks: [{ type: 'text', text: '不得发送' }] },
      app
    );
    await tickPushes();
    await tickPushes();
    const receipt = await pushCall('getPush', input);
    if (requestId === 'offline') {
      assert.equal(receipt.state, 'pending');
      assert.ok(receipt.items.some(item => item.waitingForBot));
      await pushCall('cancelPush', { ...input, revision: receipt.revision, confirm: true });
      await stopPushes();
      await startPushes();
    } else assert.equal(receipt.state, 'failed');
    assert.equal(sent.size, 60);
  };
  let attempted = 0;
  delivery.prepare = async () => [
    async () => {
      attempted++;
      return true;
    }
  ];
  await blocked('offline', [{ ...live, state: 'offline' }]);
  await blocked('ambiguous', [live, { ...live, BotId: '99' }]);
  const { config } = await import('../lib/app/config.js');
  const { observe } = await import('../lib/features/contacts/worker.js');
  observe(target, 'connection.ready');
  const settings = config();
  const app = 'revoke-bench';
  settings.pushers = [app];
  delivery.prepare = async () => {
    settings.pushers = [];
    return [
      async () => {
        attempted++;
        return true;
      }
    ];
  };
  await pushCall(
    'createPush',
    { ...target, requestId: 'revoked', targets: targets.slice(0, 2), confirm: true, blocks: [{ type: 'text', text: '不得发送' }] },
    app
  );
  await tickPushes();
  await tickPushes();
  assert.deepEqual(settings.pushers, []);
  assert.equal(attempted, 0);
  console.log('passed offline, ambiguous and revoked');
} finally {
  await fixture.close();
}
