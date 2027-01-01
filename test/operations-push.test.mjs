import test from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { setTimeout as wait } from 'node:timers/promises';

test('周期推送固定目标、幂等、重启恢复、分次回执和停止', async t => {
  const app = await instance(true);
  t.after(() => app.close());
  const { pushCall, mailPage, cancelSeries, startPushes, stopPushes, tickPushes } = await import('../lib/features/contacts/push.js');
  const a = { platform: 'onebot', botId: '42' };
  const input = {
    ...a,
    requestId: 'weekly-001',
    blocks: [{ type: 'text', text: '周期活动' }],
    confirm: true,
    targets: [{ scope: 'user', id: '100' }],
    scheduleAt: Date.now() + 2500,
    plan: { name: '周末通知', days: 7, times: 3 }
  };
  await assert.rejects(pushCall('createPush', { ...input, plan: { ...input.plan, times: 53 } }));
  await pushCall('createPush', input);
  await pushCall('createPush', input);
  await assert.rejects(pushCall('createPush', { ...input, plan: { ...input.plan, times: 4 } }), /请求编号/);
  await stopPushes();
  await startPushes();
  const jobs = await mailPage(a);
  assert.equal(jobs.total, 3);
  assert.equal(new Set(jobs.items.map(x => x.requestId)).size, 3);
  const tasks = await mailPage({ ...a, tasks: true, search: '周末', category: 'planned' });
  assert.equal(tasks.total, 1);
  const runs = tasks.items[0].runs;
  assert.equal(runs.length, 3);
  assert.equal(runs[2].due - runs[0].due, 14 * 86400000);
  await wait(Math.max(1, input.scheduleAt - Date.now() + 80));
  await tickPushes();
  const result = await mailPage({ ...a, tasks: true, selectedRun: runs[0].id });
  assert.equal(result.items[0].state, 'confirmed');
  assert.equal(app.fixture.sends.length, 1);
  const stop = { ...a, requestId: input.requestId, revision: result.items[0].revision, confirm: true };
  await assert.rejects(cancelSeries({ ...stop, revision: -1 }, () => {}));
  assert.equal((await cancelSeries(stop, () => {})).stopped, 2);
  assert.equal((await mailPage({ ...a, tasks: true, category: 'done' })).total, 1);
  assert.deepEqual((await mailPage(a)).items.map(x => x.state).sort(), ['cancelled', 'cancelled', 'confirmed']);
});

test('全量推送按期分批，过期名单不入队，重复提交不追加批次', async t => {
  const app = await instance(true);
  t.after(() => app.close());
  const { pushCall, mailPage, cancelSeries } = await import('../lib/features/contacts/push.js');
  const { sync } = await import('../lib/features/contacts/index.js');
  const a = { platform: 'onebot', botId: '42' };
  const rows = Array.from({ length: 105 }, (_, i) => ({ id: String(i + 100), name: '测试群' + i, note: '' }));
  await sync(a, 'groups', async () => rows);
  const q = { ...a, kind: 'groups' };
  const preview = await pushCall('previewDirectoryPush', q);
  const input = {
    ...q,
    ...preview.filter,
    snapshot: preview.snapshot,
    count: preview.count,
    requestId: 'daily-groups',
    blocks: [{ type: 'text', text: '晚安' }],
    confirm: true,
    scheduleAt: Date.now() + 86400000,
    plan: { name: '每日提醒', days: 1, times: 4 }
  };
  await assert.rejects(pushCall('createDirectoryPush', { ...input, snapshot: '0'.repeat(64) }), /名单已变化/);
  const receipt = await pushCall('createDirectoryPush', input);
  assert.equal(receipt.batchIds.length, 2);
  assert.equal((await pushCall('createDirectoryPush', input)).duplicate, true);
  const tasks = await mailPage({ ...a, tasks: true, category: 'planned' });
  assert.equal(tasks.total, 1);
  assert.equal(tasks.items[0].runs.length, 4);
  assert.equal(tasks.items[0].items.length, 105);
  const history = await mailPage(a);
  assert.equal(history.items.length, 4);
  assert.ok(history.items.every(x => x.batches.length === 2 && x.items.length === 105));
  assert.equal((await cancelSeries({ ...a, requestId: input.requestId, revision: 0, confirm: true }, () => {})).stopped, 420);
  assert.equal(app.fixture.sends.length, 0);
});
