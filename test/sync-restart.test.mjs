import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { instance } from './instance.mjs';

test('无面板的同步排期重启后保留冷却、暂停配置与告警，恢复后停止重试', async (t) => {
  const app = await instance();
  t.after(() => app.close());
  const { startWorker, stopWorker } = await import('../lib/features/contacts/worker.js');
  const { platform } = await import('../lib/infrastructure/platform.js');
  const { getContactSyncStatus, setContactSyncPolicy, controlSync } = await import('../lib/features/contacts/policy.js');
  const { sync } = await import('../lib/features/contacts/index.js');
  const { close } = await import('../lib/infrastructure/sql.js');
  const q = { platform: 'icqq', botId: 'restart-only', kind: 'friends' };
  const allow = () => {};
  await stopWorker();
  await setContactSyncPolicy({ ...q, layer: 'botKind', values: { retrySeconds: 60, alertAfter: 1 }, confirm: true, revision: 0 }, allow);
  await setContactSyncPolicy({ ...q, kind: 'groups', layer: 'botKind', values: { enabled: false }, confirm: true, revision: 1 }, allow);
  await assert.rejects(
    sync(q, 'friends', async () => {
      throw Error('模拟断开');
    })
  );
  const before = await getContactSyncStatus(q);
  assert.equal(before.alert, true);
  const calls = [];
  t.mock.method(platform, 'discover', async () => [q]);
  const original = platform.fetchList;
  platform.fetchList = async (_a, kind) => {
    calls.push(kind);
    return { partial: false, rows: [] };
  };
  try {
    await close();
    await startWorker();
    await wait(650);
    assert.deepEqual(calls, []);
    assert.equal((await getContactSyncStatus(q)).nextAt, before.nextAt);
    await stopWorker();
    await controlSync({ ...q, lastAttemptAt: before.lastAttemptAt, confirm: true }, true, allow);
    await startWorker();
    for (let i = 0; i < 30 && (await getContactSyncStatus(q)).failures; i++) await wait(100);
    assert.deepEqual(calls, ['friends']);
    const after = await getContactSyncStatus(q);
    assert.equal(after.failures, 0);
    assert.equal(after.alert, false);
    assert.ok(after.recoveredAt);
  } finally {
    await stopWorker();
    platform.fetchList = original;
  }
});

test('报表关闭数据库后恢复，拒绝同号普通推送回执，中断未确认时不切备用或重发', async (t) => {
  const app = await instance();
  t.after(() => app.close());
  const { stopWorker } = await import('../lib/features/contacts/worker.js');
  const { close, sql } = await import('../lib/infrastructure/sql.js');
  const { delivery, startPushes, stopPushes, tickReports, pushCall } = await import('../lib/features/contacts/push.js');
  const { dispatchReports } = await import('../lib/features/contacts/report-schedule.js');
  await stopWorker();
  await startPushes();
  const source = { platform: 'icqq', botId: '980', kind: 'groups', period: 'day' };
  const call = (method, q = {}) => pushCall(method, { ...source, ...q });
  const defaults = await call('getContactSyncReportSchedule');
  const plan = await call('setContactSyncReportSchedule', {
    ...defaults,
    enabled: true,
    confirm: true,
    retries: 0,
    targets: [
      { scope: 'user', id: '11' },
      { scope: 'group', id: '12', backups: [{ platform: 'onebot', botId: '90', scope: 'user', id: '22' }] }
    ]
  });
  let sends = 0;
  t.mock.method(delivery, 'online', async () => true);
  t.mock.method(delivery, 'prepare', async () => [async () => !!++sends]);
  await dispatchReports(async (input, ref) => {
    const interrupted = ref.target === '1';
    await pushCall('createPush', {
      ...input,
      targets: interrupted ? input.targets : [{ scope: 'user', id: '99' }],
      scheduleAt: interrupted ? Date.now() + 60000 : undefined
    });
    if (interrupted) {
      const rows = await (await sql()).campaigns.findAll();
      const row = rows.find((r) => JSON.parse(r.get('payload')).requestId === input.requestId);
      const job = JSON.parse(row.get('payload'));
      job.notice = ref;
      job.items[0].state = 'sending';
      await row.update({ payload: JSON.stringify(job), state: 'sending' });
    }
    return { items: [{ state: 'sending' }] };
  }, plan.nextAt);
  await stopPushes();
  await close();
  await startPushes();
  await tickReports(plan.nextAt);
  await tickReports(plan.nextAt + 1);
  const records = await call('listContactSyncReports');
  assert.equal(records.total, 1);
  assert.equal(sends, 1);
  assert.deepEqual(
    records.items[0].deliveries.map((d) => d.state),
    ['failed', 'unconfirmed']
  );
});

test('后台部分群名单保留历史群，仅为当前返回的群拉取成员', async t => {
  const app = await instance();
  t.after(() => app.close());
  const { startWorker, stopWorker } = await import('../lib/features/contacts/worker.js');
  const { platform } = await import('../lib/infrastructure/platform.js');
  const { save, read } = await import('../lib/infrastructure/storage.js');
  await stopWorker();
  const bot = { platform: 'icqq', botId: 'partial-groups' };
  await save({ ...bot, kind: 'groups', updatedAt: 1, items: [{ id: 'old', name: '旧群', note: '' }] });
  const calls = [];
  t.mock.method(platform, 'discover', async () => [{ ...bot, ready: true }]);
  const original = platform.fetchList;
  platform.fetchList = async (_, kind, id) => {
    if (kind === 'members') calls.push(id);
    return { partial: true, rows: kind === 'groups' ? [{ id: 'new', name: '当前群', note: '' }] : [] };
  };
  try {
    await startWorker();
    for (let i = 0; i < 60 && !calls.length; i++) await wait(50);
    await wait(500);
    assert.deepEqual(calls, ['new']);
    assert.deepEqual((await read(bot, 'groups')).items.map(row => row.id).sort(), ['new', 'old']);
  } finally {
    await stopWorker();
    platform.fetchList = original;
  }
});
