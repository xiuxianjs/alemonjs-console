import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import * as client from 'alemonjs-console/client';
import { sync } from '../lib/features/contacts/index.js';
import { observe } from '../lib/features/contacts/worker.js';
import { describe, pruneHistory } from '../lib/features/contacts/policy.js';
import { read } from '../lib/infrastructure/storage.js';
import { sql } from '../lib/infrastructure/sql.js';

export async function policyTests(t, { withAppContext, platform }) {
  const bot = { platform: 'icqq', botId: '902366' };
  const scope = { ...bot, kind: 'friends' };
  const call = (method, input = {}, caller = 'segment-manager') => withAppContext(caller, () => client[method]({ ...scope, ...input }));
  const get = (input) => call('getContactSyncPolicy', input);
  const change = async (layer, values, extra = {}) =>
    call('setContactSyncPolicy', { layer, values, confirm: true, revision: (await get()).revision, ...extra });
  const status = () => call('getContactSyncStatus');
  await t.test('自动同步策略逐字段继承，隔离账号、平台、目录并防止过期修改', async () => {
    const initial = await get();
    await assert.rejects(
      call(
        'setContactSyncPolicy',
        { revision: initial.revision, layer: 'bot', values: { enabled: false }, confirm: true },
        'example-pusher'
      )
    );
    await assert.rejects(change('bot', { intervalSeconds: 1 }));
    await assert.rejects(change('bot', { note: 'wrong' }));
    await change('platform', { intervalSeconds: 730, retries: 1 });
    await change('platformKind', { note: 'keep', intervalSeconds: 834 });
    await change('bot', { intervalSeconds: 420 });
    await change('botKind', { name: 'platform', retentionDays: 1, alertAfter: 2, retrySeconds: 5 });
    const current = (await get()).effective;
    assert.deepEqual([current.intervalSeconds, current.retries, current.name, current.note], [420, 1, 'platform', 'keep']);
    assert.equal((await get({ kind: 'groups' })).effective.note, 'review');
    assert.equal((await get({ botId: 'other' })).effective.intervalSeconds, 834);
    assert.deepEqual((await get({ platform: 'onebot' })).effective, initial.effective);
    await assert.rejects(change('botKind', {}, { revision: initial.revision }));
    const failure = describe({ attempt: 1, failures: 1, lastAttemptAt: 100 }, current);
    assert.equal(failure.nextAt, 5100);
    assert.equal(describe({ attempt: 2, failures: 2, lastAttemptAt: 100 }, current).nextAt, 420100);
    assert.equal(describe({ attempt: 3, failures: 3, lastAttemptAt: 100 }, { ...current, retries: 4 }).nextAt, 20100);
  });
  await t.test('自动字段策略与记录同事务，失败重试、告警去重、确认及恢复', async () => {
    const row = { id: '101', name: '原值', note: '旧值' };
    await sync(bot, 'friends', async () => [row]);
    const profile = await call('getContactProfile', { id: row.id });
    await call('updateContactProfile', { id: row.id, digest: profile.digest, confirm: true, name: '本地名称', note: '手动备注' });
    await sync(bot, 'friends', async () => ({ rows: [], partial: true }));
    assert.equal((await call('getContactProfile', { id: row.id })).name, '本地名称');
    const updated = { ...row, name: '新名称', note: '新备注' };
    await sync(bot, 'friends', async () => [updated]);
    const p = await call('getContactProfile', { id: row.id });
    assert.deepEqual([p.name, p.note, p.conflicts], ['新名称', '手动备注', []]);
    const log = (await call('listContactSyncRecords')).items.find((x) => x.automatic);
    assert.deepEqual([log.kept, log.restored], [1, 1]);
    const reject = () =>
      assert.rejects(
        sync(bot, 'friends', async () => {
          throw Error('fixture');
        })
      );
    await reject();
    const s = await status();
    assert.equal(s.alert, false);
    assert.equal(s.retrying, true);
    await reject();
    const failed = await status();
    assert.equal(failed.retrying, false);
    assert.equal(failed.alert, true);
    assert.equal((await call('listContactSyncAlerts')).filter((x) => x.botId === bot.botId).length, 1);
    assert.deepEqual((await read(bot, 'friends')).items, [updated]);
    await call('acknowledgeContactSyncAlert', { lastAttemptAt: failed.lastAttemptAt, confirm: true });
    await reject();
    assert.equal((await status()).alert, false);
    await sync(bot, 'friends', async () => [updated]);
    const ok = await status();
    assert.ok(ok.recoveredAt);
    assert.equal(ok.failures, 0);
    await assert.rejects(call('retryContactSync', { lastAttemptAt: failed.lastAttemptAt, confirm: true }));
    const { syncDetails } = await sql();
    assert.ok(await syncDetails.count({ where: { record: log.id } }));
    await pruneHistory(Date.now() + 2 * 86400000);
    assert.equal((await call('listContactSyncRecords')).total, 0);
    assert.equal(await syncDetails.count({ where: { record: log.id } }), 0);
    assert.equal((await call('getContactProfile', { id: row.id })).note, '手动备注');
    for (const layer of ['botKind', 'bot', 'platformKind', 'platform']) await change(layer, {});
  });
  await t.test('真实后台定时重试独立于群聊，告警恢复和手动重排', async () => {
    const target = { ...bot, botId: '902367' };
    await change('botKind', { enabled: false }, { ...target, kind: 'groups' });
    await change('botKind', { intervalSeconds: 180, retrySeconds: 5, retries: 1, alertAfter: 1 }, target);
    const original = platform.fetchList;
    const calls = [];
    let fail = true;
    platform.fetchList = async (a, kind, ...args) => {
      if (a.botId !== target.botId) return original(a, kind, ...args);
      calls.push({ kind, at: Date.now() });
      if (fail) throw Error('mock');
      return { rows: [{ id: '10', name: '可用', note: '' }], partial: false };
    };
    async function until(fn) {
      for (let i = 0; i < 140; i++) {
        const s = await call('getContactSyncStatus', target);
        if (fn(s)) return s;
        await wait(100);
      }
      assert.fail('同步排期超时');
    }
    try {
      observe(target, 'connection.ready');
      await until((s) => s.alert);
      fail = false;
      await until((s) => !!s.recoveredAt);
      assert.deepEqual(
        calls.map((x) => x.kind),
        ['friends', 'friends']
      );
      assert.ok(calls[1].at - calls[0].at >= 5000);
      fail = true;
      observe(target, 'private.friend.add');
      const s = await until((s) => s.alert);
      fail = false;
      await call('retryContactSync', { ...target, lastAttemptAt: s.lastAttemptAt, confirm: true });
      await until((s) => s.failures === 0);
      assert.equal(calls.length, 4);
    } finally {
      platform.fetchList = original;
    }
  });
  await t.test('同步通知按目标去重，支持定时提醒、确认、恢复及未确认回执保护', async (t) => {
    const { delivery, tickNotifications, stopPushes, startPushes } = await import('../lib/features/contacts/push.js');
    const sent = [];
    t.mock.method(delivery, 'online', async () => true);
    let recoverBeforeSending = false;
    t.mock.method(delivery, 'prepare', async (j, to) => {
      if (recoverBeforeSending) await success();
      return [
        async () => {
          sent.push([to.id, j.blocks[0].text]);
          return to.id !== '33';
        }
      ];
    });
    const source = { platform: 'icqq', botId: '992411', kind: 'friends' };
    const getSettings = async () => (await call('getContactSyncNotifications', source)).settings;
    const save = (values, app) => call('setContactSyncNotifications', { ...source, confirm: true, ...values }, app);
    await change('botKind', { alertAfter: 2 }, source);
    const initial = await getSettings();
    assert.equal(initial.enabled, false);
    const opts = {
      ...initial,
      enabled: true,
      intervalSeconds: 60,
      targets: [
        { scope: 'user', id: '11' },
        { scope: 'group', id: '22' },
        { scope: 'user', id: '33' }
      ]
    };
    await assert.rejects(save(opts, 'example-pusher'));
    await assert.rejects(save({ ...opts, targets: [] }));
    await assert.rejects(save({ ...opts, targets: [opts.targets[0], opts.targets[0]] }));
    await assert.rejects(save({ ...opts, intervalSeconds: 0 }));
    const saved = await save(opts);
    await assert.rejects(save(opts));
    assert.equal((await call('getContactSyncNotifications', { ...source, kind: 'groups' })).settings.enabled, false);
    const fail = () =>
      assert.rejects(
        sync(source, 'friends', async () => {
          throw Error('ETIMEDOUT mock-private-token');
        })
      );
    const success = () => sync(source, 'friends', async () => []);
    await fail();
    await tickNotifications();
    assert.equal(sent.length, 0);
    await fail();
    const now = Date.now() + 1000;
    await Promise.all([tickNotifications(now), tickNotifications(now)]);
    assert.deepEqual(
      sent.map((x) => x[0]),
      ['11', '22', '33']
    );
    assert.ok(sent.every((x) => x[1].includes('平台请求超时') && !x[1].includes('mock-private-token')));
    await stopPushes();
    await startPushes();
    await fail();
    await tickNotifications(now + 120000);
    assert.equal(sent.length, 3);
    const periodic = await save({ ...saved, suppressDuplicates: false });
    await tickNotifications(now + 59000);
    assert.equal(sent.length, 3);
    await tickNotifications(now + 61000);
    assert.deepEqual(
      sent.slice(3).map((x) => x[0]),
      ['11', '22']
    );
    const state = await call('getContactSyncStatus', source);
    await call('acknowledgeContactSyncAlert', { ...source, lastAttemptAt: state.lastAttemptAt, confirm: true });
    await tickNotifications(now + 300000);
    assert.equal(sent.length, 5);
    await success();
    await tickNotifications();
    await tickNotifications();
    assert.deepEqual(
      sent.slice(5).map((x) => x[0]),
      ['11', '22']
    );
    assert.ok(sent.slice(5).every((x) => x[1].includes('同步恢复')));
    const silent = await save({ ...periodic, notifyRecovery: false, targets: [opts.targets[0]] });
    await fail();
    await fail();
    await tickNotifications();
    await success();
    await tickNotifications();
    assert.equal(sent.length, 8);
    recoverBeforeSending = true;
    await fail();
    await fail();
    await tickNotifications();
    assert.equal(sent.length, 8);
    await save({ ...silent, enabled: false });
    await fail();
    await fail();
    await tickNotifications();
    assert.equal(sent.length, 8);
    await success();
  });
  await t.test('跨平台主备账号按序切换，恢复优先原路径，回执不确定时不切换', async (t) => {
    const { delivery, tickNotifications, stopPushes, startPushes } = await import('../lib/features/contacts/push.js');
    const src = { platform: 'icqq', botId: '992422', kind: 'friends' };
    const log = [],
      messages = [];
    let mode = 'offline';
    const checked = new WeakSet();
    t.mock.method(delivery, 'online', async (j) => {
      // Count routing attempts independently of pre-send connection checks.
      if (!checked.has(j)) log.push(j.platform + '/' + j.botId + '/' + j.items[0].target.id);
      checked.add(j);
      return mode !== 'down' && (mode !== 'offline' || j.botId !== '42');
    });
    t.mock.method(delivery, 'prepare', async (j) => {
      if (j.botId === '43') throw Error('cannot prepare');
      return [
        async () => {
          messages.push(j.blocks[0].text);
          return mode !== 'uncertain';
        }
      ];
    });
    const senders = await call('listContactSyncSenders', src);
    assert.ok(senders.find((x) => x.platform === 'telegram').capabilities.group);
    assert.deepEqual(senders.filter(x => x.capabilities.direct).map(x => x.platform), ['qq-bot']);
    const { validateTargets, routes } = await import('../lib/features/contacts/notifications.js');
    const dm = { sender: { platform: 'qq-bot', botId: '42' }, scope: 'direct', id: 'session' };
    const dmTargets = validateTargets(src, [dm, { ...dm, scope: 'user' }], true);
    assert.deepEqual(dmTargets.map(t => routes(src, t)[0].scope), ['direct', 'user']);
    assert.throws(() => validateTargets(src, [{ ...dm, sender: { platform: 'onebot', botId: '42' } }], true));
    await assert.rejects(call('listContactSyncSenders', src, 'example-pusher'));
    await change('botKind', { alertAfter: 1 }, src);
    const initial = (await call('getContactSyncNotifications', src)).settings;
    const one = { platform: 'onebot', botId: '42' };
    const a = { platform: 'icqq', botId: '43', scope: 'user', id: '22' };
    const b = { platform: 'telegram', botId: '44', scope: 'group', id: '-333' };
    const target = { sender: one, scope: 'user', id: '11', backups: [a, b] };
    const save = (t) =>
      call('setContactSyncNotifications', { ...src, ...initial, enabled: true, targets: [t], intervalSeconds: 60, confirm: true });
    await assert.rejects(save({ ...target, backups: [{ ...a, ...one }] }));
    await assert.rejects(save({ ...target, backups: [{ ...b, id: '333' }] }));
    const saved = await save(target);
    assert.deepEqual(saved.targets, [target]);
    const fail = () =>
      assert.rejects(
        sync(src, 'friends', async () => {
          throw Error('network');
        })
      );
    const recover = () => sync(src, 'friends', async () => []);
    await fail();
    await tickNotifications();
    assert.deepEqual(log, ['onebot/42/11', 'icqq/43/22', 'telegram/44/-333']);
    assert.equal(messages.length, 1);
    assert.match(messages[0], /icqq . 992422/);
    const history = (extra = {}) => call('listContactSyncNotifications', { ...src, ...extra });
    const [first] = (await history()).items;
    assert.deepEqual(
      first.attempts.map((x) => [x.role, x.platform, x.result]),
      [
        [0, 'onebot', 'failed'],
        [1, 'icqq', 'failed'],
        [2, 'telegram', 'confirmed']
      ]
    );
    assert.match(first.attempts[0].reason, /离线/);
    assert.match(first.attempts[1].reason, /准备/);
    assert.equal(first.type, 'alert');
    assert.deepEqual(await call('getContactSyncNotification', { ...src, id: first.id }), first);
    await assert.rejects(call('getContactSyncNotification', { ...src, kind: 'groups', id: first.id }));
    await assert.rejects(call('retryContactSyncNotification', { ...src, id: first.id, revision: saved.revision, confirm: true }));
    await stopPushes();
    await startPushes();
    await tickNotifications();
    assert.equal(log.length, 3);
    mode = 'ok';
    await recover();
    await tickNotifications();
    assert.equal(log.at(-1), 'telegram/44/-333');
    assert.match(messages.at(-1), /同步恢复/);
    log.length = 0;
    mode = 'down';
    await fail();
    const now = Date.now();
    await tickNotifications(now);
    await tickNotifications(now + 59000);
    assert.equal(log.length, 3);
    mode = 'ok';
    await tickNotifications(now + 61000);
    assert.equal(log.length, 4);
    assert.equal(log.at(-1), 'onebot/42/11');
    const failed = (await history({ state: 'failed' })).items[0];
    assert.ok(failed.retriedBy);
    assert.equal((await call('getContactSyncNotification', { ...src, id: failed.retriedBy })).retryOf, failed.id);
    assert.equal((await history({ limit: 1 })).items.length, 1);
    await recover();
    await tickNotifications();
    log.length = 0;
    mode = 'uncertain';
    await fail();
    await tickNotifications();
    await tickNotifications(now + 200000);
    await recover();
    await tickNotifications();
    assert.deepEqual(log, ['onebot/42/11']);
    const uncertain = (await history({ state: 'unconfirmed' })).items[0];
    await assert.rejects(call('retryContactSyncNotification', { ...src, id: uncertain.id, revision: saved.revision, confirm: true }));
    const disabled = await call('setContactSyncNotifications', { ...src, ...saved, enabled: false, confirm: true });
    const before = await call('getContactSyncStatus', src);
    const opts = { ...src, targetIndex: 0, revision: disabled.revision, confirm: true, requestId: 'test-42' };
    const test = (extra = {}, caller) => call('testContactSyncNotification', { ...opts, ...extra }, caller);
    await assert.rejects(test({ confirm: false }));
    await assert.rejects(test({ revision: 0 }));
    await assert.rejects(test({ targetIndex: 8 }));
    await assert.rejects(test({}, 'example-pusher'));
    mode = 'down';
    log.length = 0;
    const [a1, a2] = await Promise.all([test(), test()]);
    assert.equal(a1.id, a2.id);
    assert.equal(a1.type, 'test');
    assert.equal(a1.state, 'failed');
    assert.equal(log.length, 3);
    mode = 'ok';
    const retry = () => call('retryContactSyncNotification', { ...src, id: a1.id, confirm: true, revision: disabled.revision });
    const result = await retry();
    assert.equal(result.retryOf, a1.id);
    assert.equal(result.state, 'confirmed');
    assert.match(messages.at(-1), /同步通知测试/);
    await assert.rejects(retry());
    assert.equal(log.length, 4);
    assert.deepEqual(await call('getContactSyncStatus', src), before);
    await t.test('通知筛选统计、跨账号明细导出和批量重试', async (t) => {
      const filter = { ...src, type: 'test', senderPlatform: 'telegram', senderBotId: '44' };
      const stats = await call('getContactSyncNotificationStats', filter);
      assert.equal(stats.total, 1);
      assert.equal(stats.failed, 1);
      assert.equal(stats.switches, 1);
      assert.equal(stats.senders[0].attempts, 1);
      await t.test('插件接口复用筛选与报表，七张工作表和趋势数据一致', async () => {
        const report = { ...src, type: 'test', period: 'week', timeZone: 'Asia/Shanghai' };
        const s = await call('getContactSyncNotificationStats', report);
        assert.equal(s.total, 2);
        assert.equal(s.successRate, 0.5);
        assert.equal(s.delivery.successRate, 0.25);
        assert.equal(
          s.trend.reduce((v, x) => v + x.attempts, 0),
          4
        );
        assert.equal(s.failureReasons[0].count, 3);
        assert.equal(s.senders.find((x) => x.botId === '42').successRate, 0.5);
        assert.equal(s.platforms.find((x) => x.platform === 'telegram').successRate, 0);
        assert.equal(s.routes.length, 2);
        assert.equal(s.switches, 2);
        assert.equal(s.rescued, 0);
        assert.deepEqual((await history({ ...report, limit: 1 })).statistics, s);
        await assert.rejects(call('getContactSyncNotificationStats', { ...report, period: 'hour' }));
        await assert.rejects(call('exportContactSyncNotificationReport', { ...report, format: 'xlsx' }, 'example-pusher'));
        const bytes = await call('exportContactSyncNotificationReport', { ...report, format: 'xlsx' });
        const X = await import('xlsx');
        const wb = X.read(bytes, { type: 'array', cellNF: true });
        assert.deepEqual(wb.SheetNames, ['统计概览', '发送趋势', '失败原因', '发送平台', '发送机器人', '主备账号', '切换路径']);
        assert.equal(wb.Sheets['发送趋势'].C2.v, 4);
        assert.equal(wb.Sheets['发送趋势'].I2.v, 0.25);
        assert.equal(wb.Sheets['发送趋势'].I2.z, '0.00%');
        assert.equal(wb.Sheets['失败原因'].B2.v, 3);
        const csv = new TextDecoder().decode(await call('exportContactSyncNotificationReport', { ...report, format: 'csv' }));
        assert.ok(csv.includes('切换路径') && csv.includes('Asia/Shanghai'));
      });
      assert.equal((await history({ ...filter, senderBotId: '42' })).total, 0);
      assert.equal((await history({ allSources: true, sourcePlatform: 'icqq', sourceBotId: src.botId, type: 'test' })).total, 2);
      assert.equal((await history({ allSources: true, sourcePlatform: 'onebot', sourceBotId: src.botId })).total, 0);
      assert.equal((await history({ from: a1.createdAt, until: a1.createdAt + 1, type: 'test', state: 'failed' })).total, 1);
      assert.equal((await history({ until: a1.createdAt, type: 'test' })).total, 0);
      await assert.rejects(history({ from: 3, until: 1 }));
      await assert.rejects(history({ type: 'bogus' }));
      const page = await call('exportContactSyncNotifications', { ...src, type: 'test', limit: 1 });
      assert.equal(page.count, 1);
      assert.ok(page.next);
      const next = await call('exportContactSyncNotifications', { ...src, type: 'test', limit: 1, cursor: page.next });
      assert.equal(next.count, 1);
      assert.ok(!next.next);
      assert.equal((page.content + next.content).split('通知编号').length, 2);
      assert.ok((page.content + next.content).includes('telegram'));
      const csv = await call('exportContactSyncNotifications', filter);
      assert.ok(csv.content.includes('telegram') && !csv.content.includes('onebot'));
      await assert.rejects(call('exportContactSyncNotifications', filter, 'example-pusher'));
      mode = 'down';
      const b1 = await test({ requestId: 'batch-1' }),
        b2 = await test({ requestId: 'batch-2' });
      const batch = (rows) =>
        call('retryContactSyncNotifications', {
          ...src,
          items: rows.map((x) => ({ ...src, id: x.id, revision: x.revision })),
          confirm: true
        });
      await assert.rejects(batch([b1, b1]));
      const output = await batch([b1, b2, a1, uncertain]);
      assert.equal(output.filter((x) => x.retryId).length, 2);
      assert.equal(output.filter((x) => x.reason).length, 2);
      assert.equal((await batch([b1]))[0].retryId, undefined);
      mode = 'ok';
      await tickNotifications();
      for (const r of output.slice(0, 2))
        assert.equal((await call('getContactSyncNotification', { ...src, id: r.retryId })).state, 'confirmed');
    });
    await call('setContactSyncNotifications', { ...src, ...disabled, enabled: true, confirm: true });
    await fail();
    mode = 'down';
    await tickNotifications();
    const alert = (await history({ state: 'failed' })).items.find((x) => !x.retriedBy && x.type === 'alert');
    assert.ok(alert);
    mode = 'ok';
    const again = await call('retryContactSyncNotification', { ...src, confirm: true, revision: disabled.revision + 1, id: alert.id });
    assert.equal(again.state, 'confirmed');
    assert.equal(again.trigger, 'manual');
    await recover();
    await tickNotifications();
    assert.match(messages.at(-1), /同步恢复/);
    await call('setContactSyncNotifications', { ...src, ...disabled, revision: disabled.revision + 1, confirm: true });
    await t.test('独立保留期只清除到期终态，保留未确认记录和其他目录', async () => {
      const { pruneNotifications } = await import('../lib/features/contacts/notification-history.js');
      const retention = await call('getContactSyncNotificationRetention', src);
      assert.equal(retention.days, 0);
      const config = { ...src, days: 1, revision: retention.revision, confirm: true };
      await assert.rejects(call('setContactSyncNotificationRetention', { ...config, days: -1 }));
      await call('setContactSyncNotificationRetention', config);
      await assert.rejects(call('setContactSyncNotificationRetention', config));
      assert.equal((await call('getContactSyncNotificationRetention', { ...src, kind: 'groups' })).days, 0);
      assert.equal(await pruneNotifications(), 0);
      const all = await history();
      const others = (await history({ allSources: true })).total - all.total;
      assert.equal(await pruneNotifications(Date.now() + 2 * 86400000), all.total - all.statistics.unconfirmed);
      assert.equal((await history()).total, all.statistics.unconfirmed);
      assert.equal((await history({ allSources: true })).total, others + all.statistics.unconfirmed);
    });
  });
}
