import assert from 'node:assert/strict';
import * as client from 'alemonjs-console/client';
import { reportWindow } from '../lib/features/contacts/report-schedule.js';
import { delivery, tickReports, stopPushes, startPushes } from '../lib/features/contacts/push.js';

export async function reportTests(t, { withAppContext }) {
  const source = { platform: 'icqq', botId: '55778', kind: 'friends', period: 'day' };
  const call = (name, q = {}, app = 'segment-manager') => withAppContext(app, () => client[name]({ ...source, ...q }));
  await t.test('日报夏令时跳时和重复时刻、周一跨年、月报缺日取月末', () => {
    const base = { period: 'day', time: '02:30', weekday: 1, monthDay: 31, timeZone: 'America/New_York' };
    const spring = reportWindow(base, Date.parse('2024-03-10T07:30Z'));
    assert.equal(new Date(spring.due).toISOString(), '2024-03-10T07:00:00.000Z');
    const fall = reportWindow({ ...base, time: '01:30' }, Date.parse('2024-11-03T06:45Z'));
    assert.equal(new Date(fall.due).toISOString(), '2024-11-03T05:30:00.000Z');
    const jan = reportWindow({ ...base, period: 'week', timeZone: 'Asia/Shanghai' }, Date.parse('2023-12-31T20:00Z'));
    assert.equal(jan.label, '2023-12-25 至 2023-12-31');
    assert.equal(jan.until, Date.parse('2023-12-31T16:00Z'));
    const feb = reportWindow({ ...base, period: 'month', timeZone: 'UTC' }, Date.parse('2024-02-29T03:00Z'));
    assert.equal(feb.label, '2024-01-01 至 2024-01-31');
    assert.equal(feb.next, Date.parse('2024-03-31T02:30Z'));
  });
  await t.test('定时报表独立生成，主备切换、重启、仅失败重试、回执保护与停用', async (t) => {
    const get = () => call('getContactSyncReportSchedule');
    const save = (p) => call('setContactSyncReportSchedule', { ...p, confirm: true });
    const list = () => call('listContactSyncReports');
    const settings = await get();
    assert.equal(settings.enabled, false);
    await assert.rejects(call('getContactSyncReportSchedule', {}, 'example-pusher'));
    const targets = [
      {
        scope: 'user',
        id: '11',
        sender: { platform: 'onebot', botId: '100' },
        backups: [{ platform: 'telegram', botId: '101', scope: 'group', id: '-22' }]
      },
      { scope: 'group', id: '33' },
      { scope: 'user', id: '44' }
    ];
    const opts = {
      ...settings,
      enabled: true,
      timeZone: 'UTC',
      time: '00:00',
      retries: 1,
      retrySeconds: 60,
      targets,
      sections: ['overview', 'failures', 'switches']
    };
    await assert.rejects(save({ ...opts, time: '24:00' }));
    await assert.rejects(save({ ...opts, targets: [] }));
    await assert.rejects(save({ ...opts, sections: [] }));
    await assert.rejects(save({ ...opts, timeZone: 'bad/zone' }));
    await assert.rejects(save({ ...opts, targets: [targets[0], targets[0]] }));
    const plan = await save(opts);
    await assert.rejects(save(opts));
    assert.equal((await call('getContactSyncReportSchedule', { period: 'week' })).enabled, false);
    const sent = [];
    let offline = true;
    t.mock.method(delivery, 'online', async (j) => j.botId !== '100' && !(offline && j.items[0].target.id === '33'));
    t.mock.method(delivery, 'prepare', async (j, to) => [
      async () => {
        sent.push([to.id, j.blocks[0].text]);
        return to.id !== '44';
      }
    ]);
    const notice = await call('getContactSyncNotifications');
    const rule = await call('setContactSyncNotifications', { ...notice.settings, targets: [targets[1]], confirm: true });
    offline = false;
    await call('testContactSyncNotification', { targetIndex: 0, revision: rule.revision, confirm: true, requestId: 'historical' });
    sent.length = 0;
    offline = true;
    await tickReports(plan.nextAt - 1);
    assert.equal((await list()).total, 0);
    await Promise.all([tickReports(plan.nextAt), tickReports(plan.nextAt)]);
    const first = (await list()).items[0];
    assert.equal(first.until, plan.nextAt);
    assert.match(first.text, /通知 1 条/);
    assert.ok(!first.text.includes('每日发送'));
    assert.deepEqual(
      first.deliveries.map((x) => x.state),
      ['confirmed', 'pending', 'unconfirmed']
    );
    assert.deepEqual(
      first.deliveries[0].attempts.map((a) => a.result),
      ['failed', 'confirmed']
    );
    assert.deepEqual(
      sent.map((x) => x[0]),
      ['-22', '44']
    );
    const detail = await call('getContactSyncReport', { id: first.id });
    assert.deepEqual(
      detail.tables.map((x) => x.name),
      ['统计概览', '失败原因', '主备账号', '切换路径']
    );
    await assert.rejects(call('getContactSyncReport', { id: first.id, kind: 'groups' }));
    await stopPushes();
    await startPushes();
    await tickReports(plan.nextAt + 59000);
    assert.equal((await list()).items[0].deliveries[1].attempts.length, 1);
    await tickReports(plan.nextAt + 61000);
    const failed = (await list()).items[0];
    assert.equal(failed.deliveries[1].state, 'failed');
    assert.equal(failed.deliveries[1].attempts.length, 2);
    const retry = (targetIndex) => call('retryContactSyncReport', { id: failed.id, revision: failed.revision, confirm: true, targetIndex });
    await assert.rejects(retry(2));
    await assert.rejects(retry(0));
    offline = false;
    await retry(1);
    await assert.rejects(retry(1));
    await tickReports(plan.nextAt + 62000);
    assert.equal((await list()).items[0].deliveries[1].state, 'confirmed');
    assert.deepEqual(
      sent.map((x) => x[0]),
      ['-22', '44', '33']
    );
    assert.equal(sent[0][1], sent[2][1]);
    offline = true;
    await tickReports(plan.nextAt + 4 * 86400000);
    assert.equal((await list()).total, 2);
    assert.equal((await call('listContactSyncNotifications')).total, 1);
    await save({ ...plan, enabled: false });
    const disabled = (await list()).items.find((x) => x.due === plan.nextAt + 4 * 86400000);
    assert.equal(disabled.deliveries[1].state, 'cancelled');
    await tickReports(plan.nextAt + 5 * 86400000);
    assert.equal((await list()).total, 2);
  });
  await t.test('通知和报表使用 QQ 频道私信会话，回执不明不切换到同号好友', async (t) => {
    const q = { botId: '55880' };
    const targets = [{
      scope: 'direct', id: 'session-44', sender: { platform: 'qq-bot', botId: 'primary' },
      backups: [{ platform: 'qq-bot', botId: 'backup', scope: 'user', id: 'session-44' }]
    }];
    const sent = [];
    t.mock.method(delivery, 'online', async () => true);
    t.mock.method(delivery, 'prepare', async (j, to) => [async () => {
      sent.push([j.platform, j.botId, to.scope, to.id]);
      return false;
    }]);
    const defaults = await call('getContactSyncNotifications', q);
    const rule = await call('setContactSyncNotifications', { ...defaults.settings, ...q, targets, confirm: true });
    const notice = await call('testContactSyncNotification', { ...q, revision: rule.revision, targetIndex: 0, requestId: 'channel-dm', confirm: true });
    assert.equal(notice.state, 'unconfirmed');
    const schedule = await call('getContactSyncReportSchedule', q);
    const plan = await call('setContactSyncReportSchedule', { ...schedule, ...q, targets, enabled: true, confirm: true });
    await tickReports(plan.nextAt);
    await tickReports(plan.nextAt + 1000);
    const [report] = (await call('listContactSyncReports', q)).items;
    assert.equal(report.deliveries[0].state, 'unconfirmed');
    assert.equal(report.deliveries[0].attempts.length, 1);
    assert.deepEqual(sent, Array(2).fill(['qq-bot', 'primary', 'direct', 'session-44']));
    await call('setContactSyncReportSchedule', { ...plan, ...q, enabled: false, confirm: true });
  });
  await t.test('主账号准备消息期间掉线，发送前改走备用', async (t) => {
    const q = { botId: '55779' };
    const defaults = await call('getContactSyncReportSchedule', q);
    const plan = await call('setContactSyncReportSchedule', {
      ...defaults,
      ...q,
      confirm: true,
      enabled: true,
      targets: [{ scope: 'user', id: '11', backups: [{ platform: 'onebot', botId: '100', scope: 'group', id: '12' }] }]
    });
    let ready = true;
    const sent = [];
    t.mock.method(delivery, 'online', async (j) => j.botId === '100' || ready);
    t.mock.method(delivery, 'prepare', async (j) => {
      ready = false;
      return [async () => !!sent.push(j.botId)];
    });
    await tickReports(plan.nextAt);
    assert.deepEqual(sent, ['100']);
    await call('setContactSyncReportSchedule', { ...plan, ...q, confirm: true, enabled: false });
  });
  await t.test('归档游标、保留策略与清理按账号、目录和周期隔离，保留重试、最新和未确认记录', async () => {
    const { sql } = await import('../lib/infrastructure/sql.js');
    const { key, hash } = await import('../lib/infrastructure/storage.js');
    const { pruneReports } = await import('../lib/features/contacts/report-schedule.js');
    const { reportRuns } = await sql();
    const q = { ...source, botId: '7777' };
    const now = Date.now();
    const old = now - 10 * 86400000;
    const rows = [
      'confirmed',
      'cancelled',
      'failed',
      'unconfirmed',
      'pending',
      'confirmed',
      'confirmed',
      'confirmed',
      'confirmed',
      'confirmed'
    ].map((state, i) => {
      const src = { ...q, ...(i === 6 ? { botId: '7778' } : i === 7 ? { kind: 'groups' } : i === 8 ? { period: 'week' } : {}) };
      const createdAt = old + (i === 5 ? 1 : 0);
      const id = hash('archive', i);
      const payload = {
        id,
        source: src,
        createdAt,
        period: src.period,
        app: 'secret',
        targets: [],
        deliveries: [{ state, attempts: [{ startedAt: old, endedAt: i === 9 ? now : old }] }]
      };
      return {
        id,
        directory: key(src, src.kind),
        period: src.period,
        createdAt,
        dueAt: state === 'pending' ? now + 500000 : 8640000000000000,
        payload: JSON.stringify(payload),
        tables: JSON.stringify([{ name: '测试', rows: [[i]] }])
      };
    });
    await reportRuns.bulkCreate(rows);
    const get = () => call('getContactSyncReportRetention', q);
    const save = (opts) => call('setContactSyncReportRetention', { ...q, confirm: true, ...opts });
    const archive = (opts) => call('exportContactSyncReportArchive', { ...q, ...opts });
    const clean = (opts) => call('cleanContactSyncReports', { ...q, confirm: true, ...opts });
    assert.deepEqual(await get(), { revision: 0, days: 0 });
    await assert.rejects(archive({ cursor: {} }));
    await assert.rejects(call('exportContactSyncReportArchive', q, 'example-pusher'));
    await assert.rejects(save({ days: -1, revision: 0 }));
    await assert.rejects(clean({ revision: 0 }));
    const items = [];
    let cursor;
    do {
      const page = await archive({ limit: 2, cursor });
      items.push(...page.items);
      cursor = page.next;
    } while (cursor);
    assert.equal(new Set(items.map((i) => i.id)).size, 7);
    assert.equal(items.length, 7);
    assert.ok(items.every((i) => i.tables.length === 1 && !('app' in i) && !('targets' in i)));
    const policy = await save({ days: 5, revision: 0 });
    await assert.rejects(save({ days: 2, revision: 0 }));
    await assert.rejects(clean({ revision: 0 }));
    await assert.rejects(clean({ ...policy, confirm: false }));
    assert.equal((await clean(policy)).deleted, 2);
    assert.equal((await archive()).items.length, 5);
    assert.equal((await pruneReports(now + 12 * 86400000)).deleted, 1);
    const left = await reportRuns.findAll({ where: { id: rows.map((r) => r.id) }, attributes: ['id'] });
    assert.deepEqual(
      left.map((r) => r.get('id')).sort(),
      rows
        .slice(2, 9)
        .map((r) => r.id)
        .sort()
    );
    await save({ days: 0, revision: policy.revision });
  });
}
