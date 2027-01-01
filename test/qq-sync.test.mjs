import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { instance } from './instance.mjs';

async function eventually(predicate) {
  for (let i = 0; i < 100; i++) {
    if (await predicate()) return;
    await wait(50);
  }
  assert.fail('未观察到预期的同步状态');
}

test('QQ 频道探测按需启用，千群账号频道失败时不遍历成员，缓存与手动刷新独立工作', async t => {
  const app = await instance();
  const worker = await import('../lib/features/contacts/worker.js');
  const { platform } = await import('../lib/infrastructure/platform.js');
  const { sql } = await import('../lib/infrastructure/sql.js');
  const { hash, save, read, key } = await import('../lib/infrastructure/storage.js');
  const { getContactSyncStatus, setContactSyncPolicy, describe, listContactSyncAlerts, controlSync } = await import('../lib/features/contacts/policy.js');
  const { memberDue, memberResult, memberStatus } = await import('../lib/features/contacts/qq-sync.js');
  const a = { platform: 'qq-bot', botId: '102040992' };
  const q = { ...a, kind: 'groups' };
  await worker.stopWorker();
  t.after(async () => {
    await worker.stopWorker();
    await app.close();
  });
  const db = await sql();
  const ids = Array.from({ length: 1000 }, (_, i) => String(i + 1).padStart(32, '0'));
  await db.rooms.bulkCreate(ids.map(groupId => ({ ...a, id: hash(a.platform, a.botId, groupId), groupId, name: '' })));
  await db.syncStates.upsert({
    ...q,
    id: key(a, 'groups'),
    payload: JSON.stringify({ lastAttemptAt: 1, failures: 100, attempt: 4, lastError: '平台名单查询失败' })
  });
  const calls = [];
  let fail = true;
  t.mock.method(platform, 'discover', async () => [{ ...a, ready: true }]);
  t.mock.method(platform, 'fetchList', async (bot, kind, id, check, ordinary) => {
    if (bot.botId !== a.botId) return { rows: [], partial: true };
    calls.push([kind, id, ordinary]);
    if (fail) throw Error(kind === 'groups' ? '通讯录查询失败' : '成员查询失败');
    return { rows: [{ id: '77', name: '新记录', note: '' }], partial: true };
  });
  await worker.startWorker();
  await eventually(() => worker.available(a));
  worker.observe(a, 'member.add', ids[1]);
  await wait(700);
  assert.deepEqual(calls, []);
  const dormant = await getContactSyncStatus(q);
  assert.ok(dormant.channelWaiting && !dormant.alert && !dormant.nextAt);
  assert.equal(dormant.failures, 100);
  assert.equal(
    (await listContactSyncAlerts()).some(x => x.botId === q.botId),
    false
  );
  worker.observe(a, 'message.create', 'guild-1', true);
  await eventually(async () => (await getContactSyncStatus(q)).failures === 101);
  const state = await getContactSyncStatus(q);
  assert.ok(state.alert && state.cooling);
  assert.equal(state.nextAt - state.lastAttemptAt, 86400000);
  assert.equal(state.lastError, '平台未返回有效的目录数据');
  await wait(600);
  assert.deepEqual(
    calls.map(x => x[0]),
    ['groups']
  );
  const member = { ...a, kind: 'members', groupId: ids[0] };
  await save({ ...member, updatedAt: 1, items: [{ id: '42', name: '旧记录', note: '' }] });
  for (let i = 0; i < 40; i++) worker.observe(a, 'member.update', ids[0]);
  await eventually(() => memberStatus(a)?.failures === 1);
  assert.deepEqual(calls[1], ['members', ids[0], true]);
  assert.equal((await read(a, 'members', ids[0])).items[0].name, '旧记录');
  worker.observe(a, 'member.remove', ids[0]);
  await wait(500);
  assert.equal(calls.length, 2);
  assert.equal((await getContactSyncStatus(q)).failures, 101);
  fail = false;
  worker.refreshGroup(a, ids[0], true);
  await eventually(() => calls.length === 3 && !memberStatus(a));
  assert.ok((await read(a, 'members', ids[0])).items.some(x => x.name === '新记录'));
  await controlSync({ ...q, confirm: true, lastAttemptAt: state.lastAttemptAt }, true, () => {});
  await worker.queueDue(new AbortController().signal);
  await eventually(async () => (await getContactSyncStatus(q)).failures === 0);
  await wait(500);
  assert.deepEqual(
    calls.map(x => x[0]),
    ['groups', 'members', 'members', 'groups']
  );
  const policy = await setContactSyncPolicy({ ...q, layer: 'botKind', values: { channelMode: 'off' }, confirm: true, revision: 0 }, () => {});
  assert.equal(policy.effective.enabled, true);
  assert.equal((await getContactSyncStatus(q)).enabled, false);
  assert.equal(describe({ failures: 0, attempt: 0 }, { ...policy.effective, channelMode: 'always' }, q).nextAt, 0);
  const b = { ...a, botId: 'other' };
  const now = Date.now();
  for (let i = 0; i < 3; i++) memberResult(a, ids[i], '模拟失败', now);
  assert.equal(memberDue(a, ids[5], now), false);
  assert.equal(memberDue(b, ids[5], now), true);
  assert.equal(memberDue(a, ids[5], now + 60000), true);
  memberResult(a, ids[5], '模拟失败', now + 60000);
  assert.equal(memberDue(a, ids[6], now + 179999), false);
  memberResult(a, ids[5], undefined, now + 180000);
  assert.equal(memberDue(a, ids[6], now + 180001), true);
});
