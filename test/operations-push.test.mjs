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
  const record = ({app, requestId, createdAt})=>({app,requestId,createdAt});
  const remove = records=>pushCall('deletePushHistory',{...a,records,confirm:true});
  await assert.rejects(remove([record(result.items[0])]),/尚未结束/);
  assert.equal((await cancelSeries(stop, () => {})).stopped, 2);
  assert.equal((await mailPage({ ...a, tasks: true, category: 'done' })).total, 1);
  assert.deepEqual((await mailPage(a)).items.map(x => x.state).sort(), ['cancelled', 'cancelled', 'confirmed']);
  const completed = (await mailPage({...a,tasks:true,category:'done'})).items[0];
  const selected = record(completed);
  await assert.rejects(remove([selected,{...selected,requestId:'invalid-record-123'}]));
  assert.equal((await mailPage(a)).total,3);
  assert.deepEqual(await remove([selected]),{deleted:1});
  assert.equal((await mailPage(a)).total,0);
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
  const { changeSeries, stopPushes, startPushes } = await import('../lib/features/contacts/push.js');
  const control = { ...a, requestId: input.requestId, controlVersion: 0, confirm: true };
  assert.equal((await changeSeries(control, () => {}, 'pausePush')).stopped, 420);
  await stopPushes();
  await startPushes();
  const paused = await mailPage({ ...a, tasks: true, category: 'planned' });
  assert.equal(paused.total, 1);
  assert.ok(paused.items[0].runs.every(run => run.state === 'paused'));
  assert.ok((await mailPage(a)).items.every(run => run.batches.every(batch => batch.state === 'paused')));
  await assert.rejects(changeSeries(control, () => {}, 'resumePush'), /状态已变化/);
  assert.equal((await changeSeries({ ...control, controlVersion: 1 }, () => {}, 'resumePush')).stopped, 420);
  assert.equal((await cancelSeries({ ...a, requestId: input.requestId, revision: 2, confirm: true }, () => {})).stopped, 420);
  assert.equal(app.fixture.sends.length, 0);
});

test('离线和连接查询异常不消耗重试，跨重启恢复后继续发送', async t => {
  const app = await instance(true);
  t.after(() => app.close());
  const { pushCall, startPushes, stopPushes, tickPushes } = await import('../lib/features/contacts/push.js');
  const input = { platform: 'onebot', botId: '42', requestId: 'offline-recovery', confirm: true,
    targets: [{ scope: 'user', id: '100' }], blocks: [{ type: 'text', text: '离线恢复' }] };
  const bots = app.fixture.bots;
  app.fixture.bots = [];
  const pending = await pushCall('createPush', input);
  assert.equal(pending.items[0].waitingForBot, true);
  assert.equal(pending.items[0].automatic, 0);
  await stopPushes();
  await startPushes();
  let now = pending.items[0].nextAt + 1;
  const clock = t.mock.method(Date, 'now', () => now);
  try {
    app.fixture.fail = true;
    await tickPushes();
    const waiting = await pushCall('getPush', input);
    assert.equal(waiting.items[0].attempts, 0);
    assert.equal(waiting.items[0].waitingForBot, true);
    app.fixture.fail = false;
    app.fixture.bots = bots;
    now = waiting.items[0].nextAt + 1;
    await tickPushes();
    assert.equal((await pushCall('getPush', input)).state, 'confirmed');
    assert.equal(app.fixture.sends.length, 1);
  } finally {
    clock.mock.restore();
  }
});

test('暂停或热更新等待当前气泡回执，恢复只发送剩余气泡', async t => {
  const app = await instance(true);
  t.after(() => app.close());
  const { pushCall, startPushes, stopPushes, tickPushes, delivery, changeSeries } = await import('../lib/features/contacts/push.js');
  const sent = [];
  for (const mode of ['pause', 'reload']) {
    const input = { platform: 'onebot', botId: '42', requestId: 'boundary-' + mode, confirm: true,
      targets: [{ scope: 'user', id: '100' }], blocks: [{ type: 'text', text: 'A' }, { type: 'text', text: 'B', newBubble: true }] };
    const entered = Promise.withResolvers();
    const release = Promise.withResolvers();
    const mock = t.mock.method(delivery, 'prepare', async () => [
      async () => { sent.push(mode + 'A'); entered.resolve(); await release.promise; return true; },
      async () => { sent.push(mode + 'B'); return true; }
    ]);
    const task = pushCall('createPush', input);
    await entered.promise;
    const control = { ...input, controlVersion: 0 };
    const stop = mode === 'reload' ? stopPushes() : await changeSeries(control, () => {}, 'pausePush');
    release.resolve();
    await Promise.all([stop, task]);
    await stopPushes();
    await startPushes();
    if (mode === 'pause') {
      await tickPushes();
      assert.equal((await pushCall('getPush', input)).state, 'paused');
      await changeSeries({ ...control, controlVersion: 1 }, () => {}, 'resumePush');
    }
    await tickPushes();
    assert.equal((await pushCall('getPush', input)).state, 'confirmed');
    mock.mock.restore();
  }
  assert.deepEqual(sent, ['pauseA', 'pauseB', 'reloadA', 'reloadB']);
});

test('异常中断后按提交边界恢复，跳过已确认和回执不明的气泡', async t => {
  const app = await instance(true);
  t.after(() => app.close());
  const { sql } = await import('../lib/infrastructure/sql.js');
  const { pushCall, startPushes, stopPushes, tickPushes, delivery } = await import('../lib/features/contacts/push.js');
  const input = { platform: 'onebot', botId: '42', confirm: true, scheduleAt: Date.now() + 60000,
    targets: [{ scope: 'user', id: '100' }], blocks: [{ type: 'text', text: 'A' }, { type: 'text', text: 'B', newBubble: true }] };
  for (const requestId of ['before-submit', 'after-submit']) await pushCall('createPush', { ...input, requestId });
  await stopPushes();
  const { campaigns } = await sql();
  for (const row of await campaigns.findAll()) {
    const job = JSON.parse(row.get('payload'));
    job.scheduleAt = 0;
    Object.assign(job.items[0], { state: 'sending', confirmed: 1, total: 2, nextAt: 0, inFlight: job.requestId === 'after-submit' });
    await row.update({ state: 'sending', payload: JSON.stringify(job) });
  }
  const sent = [];
  t.mock.method(delivery, 'prepare', async job => ['A', 'B'].map(text => async () => {
    sent.push([job.requestId, text]);
    return true;
  }));
  await startPushes();
  await tickPushes();
  await tickPushes();
  assert.deepEqual(sent, [['before-submit', 'B']]);
  const unknown = await pushCall('getPush', { ...input, requestId: 'after-submit' });
  assert.equal(unknown.state, 'unconfirmed');
  assert.ok(unknown.recoveredAt);
  assert.equal(unknown.items[0].confirmed, 1);
});
