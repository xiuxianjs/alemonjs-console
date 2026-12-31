import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectStatistics } from '../lib/features/contacts/notification-statistics.js';
import { writeReportTables } from '../lib/features/contacts/sheets.js';
import { notificationReportTables } from '../lib/features/contacts/notification-report.js';

function stats(period, timeZone, dates, range = {}) {
  const c = collectStatistics({ period, timeZone, ...range });
  for (const date of dates)
    c.add({ createdAt: Date.parse(date), attempts: [{ platform: 'icqq', botId: '42', role: 0, result: 'confirmed' }] }, () => true);
  return c.result();
}
test('统计按本地日历分组，周一开周，跨年、闰日、夏令时及空白周期', () => {
  const dates = ['2023-12-31T15:59:00Z', '2023-12-31T16:01:00Z'];
  assert.deepEqual(
    stats('day', 'UTC', dates).trend.map((x) => x.attempts),
    [2]
  );
  assert.deepEqual(
    stats('week', 'Asia/Shanghai', dates).trend.map((x) => x.start),
    ['2023-12-25', '2024-01-01']
  );
  assert.deepEqual(
    stats('month', 'Asia/Shanghai', dates).trend.map((x) => x.start),
    ['2023-12-01', '2024-01-01']
  );
  assert.deepEqual(
    stats('day', 'UTC', ['2024-02-28', '2024-03-01']).trend.map((x) => x.attempts),
    [1, 0, 1]
  );
  const dst = stats('day', 'America/New_York', ['2024-03-10T05:00:00Z', '2024-03-11T03:59:59Z', '2024-03-11T04:00:00Z']);
  assert.deepEqual(
    dst.trend.map((x) => x.attempts),
    [2, 1]
  );
  const empty = stats('month', 'UTC', [], { from: Date.parse('2024-01-01'), until: Date.parse('2024-03-01') });
  assert.deepEqual(
    empty.trend.map((x) => x.successRate),
    [null, null]
  );
  assert.throws(() => stats('invalid', 'UTC', []));
  assert.throws(() => stats('day', 'bad/zone', []));
});
test('切换后成功、备用首发与未确认分别统计，危险 CSV 前缀按文本导出', async () => {
  const c = collectStatistics({});
  const primary = { platform: 'onebot', botId: '=bad', role: 0, result: 'failed', reason: '=oops' };
  const backup = { platform: 'icqq', botId: '42', role: 1, result: 'confirmed' };
  for (const attempts of [[primary, backup], [backup], [{ ...primary, result: 'unconfirmed' }]])
    c.add({ attempts, createdAt: 1 }, () => true);
  const s = c.result();
  assert.deepEqual(
    [s.delivery.attempts, s.delivery.successRate, s.delivery.switches, s.rescued, s.switchedNotifications],
    [4, 2 / 3, 1, 1, 1]
  );
  assert.deepEqual(s.failureReasons, [{ reason: '=oops', count: 1, share: 1 }]);
  assert.equal(s.routes[0].successRate, 1);
  assert.equal(s.primary.successRate, 0);
  assert.equal(s.backup.successRate, 1);
  const file = await writeReportTables(notificationReportTables({ format: 'csv', kind: 'friends' }, s).tables, 'csv');
  const csv = new TextDecoder().decode(file);
  assert.ok(csv.includes("'=oops") && csv.includes("'=bad"));
});
