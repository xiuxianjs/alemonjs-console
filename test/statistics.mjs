import { getRobotStatus, getMessageStatistics, listStatisticsAccounts } from 'alemonjs-console/client';
import assert from 'node:assert/strict';
import { recordCommand, recordMessage, pruneMessages, messageStats } from '../lib/features/statistics/messages.js';
import { sql } from '../lib/infrastructure/sql.js';
import { lifecycle } from '../lib/app/lifecycle.js';
import { config } from '../lib/app/config.js';
export async function statisticsTests(t, withAppContext) {
  await t.test('统计区分同号频道、私信和话题，期间边界、匿名用户与命令大小写独立', async () => {
    const day = 86400000;
    const start = Math.floor(Date.now() / day) * day - 2 * day;
    const q = { platform: 'qq-bot', botId: 'stats-qq', from: start + 1, until: start + 2 * day };
    const add = (extra, name = 'message.create', time = q.from) =>
      recordMessage(
        {
          name,
          reason: 'completed',
          event: { Platform: q.platform, BotId: q.botId, UserId: 'person', MessageId: 'same', ...extra }
        },
        time
      );
    for (let round = 0; round < 2; round++) {
      await add({ SpaceId: 'GROUP:42', ChannelId: '42', GuildId: '42' });
      await add({ SpaceId: 'GUILD:42', ChannelId: '42', GuildId: '42' });
      await add({ OpenId: 'C2C:person' }, 'private.message.create');
      await add({ OpenId: 'DIRECT:person' }, 'private.message.create');
      for (const subject of ['alpha', 'beta']) {
        await add({ Platform: 'zulip', ChannelId: '42', value: { display_recipient: 'stream', subject } });
      }
    }
    await add({ UserId: '', OpenId: 'DIRECT:anonymous' }, 'private.message.create', start + day);
    await add({ MessageId: 'early' }, 'message.create', start);
    await add({ MessageId: 'late' }, 'message.create', q.until);
    await add({ MessageId: 'late' }, 'message.create', q.until);
    for (const command of ['Help', 'help', 'Help']) {
      await recordCommand(
        { platform: q.platform, botId: q.botId, scope: 'group', command, kind: 'exact', app: 'test', outcome: 'completed' },
        q.from
      );
    }
    const result = await messageStats(q);
    assert.deepEqual(
      result.trend.map(x => [x.date, x.messages, x.users]),
      [
        [start, 4, 1],
        [start + day, 1, 0]
      ]
    );
    assert.deepEqual([result.messages, result.private, result.group, result.users], [5, 3, 2, 1]);
    assert.deepEqual(
      result.commands.map(c => [c.command, c.completed]),
      [
        ['Help', 2],
        ['help', 1]
      ]
    );
    assert.equal((await messageStats({ ...q, platform: 'zulip' })).messages, 2);
    const empty = await messageStats({ ...q, botId: 'missing' });
    assert.deepEqual([empty.messages, empty.users, empty.commands.length, empty.trend.length], [0, 0, 0, 2]);
  });
  await t.test('保留期外的数据在清理前不可见，统计账号查询按插件授权过滤', async () => {
    const day = 86400000,
      now = Date.now(),
      from = now - 91 * day;
    const platform = 'onebot',
      botId = 'expired-stats';
    const event = { Platform: platform, BotId: botId, MessageId: 'expired' };
    await recordMessage({ event, name: 'message.create', reason: 'completed' }, from + 1);
    await recordCommand({ platform, botId, scope: 'group', app: 'app', command: 'old', kind: 'custom', outcome: 'completed' }, from + 2);
    const table = (await sql()).messageStats;
    assert.equal(await table.count({ where: { platform, botId } }), 2);
    const hidden = await messageStats({ platform, botId, from, until: now });
    assert.deepEqual([hidden.messages, hidden.commands.length], [0, 0]);
    await assert.rejects(withAppContext('example-pusher', () => listStatisticsAccounts()));
    await recordMessage({ event: { ...event, BotId: 'current-stats' }, name: 'message.create', reason: 'completed' }, now);
    const accounts = await withAppContext('example-admin', () => listStatisticsAccounts());
    assert.ok(!accounts.some(a => a.botId === botId));
    assert.deepEqual(
      accounts.filter(a => a.botId === 'current-stats'),
      [{ platform, botId: 'current-stats' }]
    );
    await pruneMessages(now);
    assert.equal(await table.count({ where: { platform, botId } }), 0);
  });
  await t.test('群与私聊消息按账号去重，日活跨天去重且不保存内容', async () => {
    const day = 86400000,
      from = Math.floor(Date.now() / day) * day - day;
    const q = { platform: 'icqq', botId: 'stats1', from, until: from + 2 * day };
    const event = {
      Platform: q.platform,
      BotId: q.botId,
      UserId: 'secret-user',
      MessageId: 'secret-id',
      MessageText: 'private-content',
      GuildId: 'a'
    };
    const ctx = { event, name: 'message.create', reason: 'completed', hasSendSucceeded: true };
    await lifecycle.onEventFinished(ctx);
    assert.equal((await messageStats(q)).messages, 0);
    await Promise.all([recordMessage(ctx, from), recordMessage(ctx, from)]);
    await recordMessage({ ...ctx, event: { ...event, GuildId: 'b' } }, from);
    await recordMessage(
      { ...ctx, name: 'private.message.create', reason: 'error', hasSendSucceeded: false, hasSendAttempted: true },
      from + day
    );
    await recordMessage({ ...ctx, event: { ...event, UserId: 'other' } }, from + day);
    await recordMessage({ ...ctx, event: { ...event, BotId: 'stats2' } }, from);
    await recordMessage({ ...ctx, event: { ...event, IsBot: true, MessageId: 'bot' } }, from);
    const result = await messageStats(q);
    await assert.rejects(withAppContext("example-pusher", () => getRobotStatus()));
    const snapshot = await withAppContext("example-admin", () => getRobotStatus());
    assert.ok(snapshot.rss > 0);
    assert.ok(Array.isArray(snapshot.apps));
    await assert.rejects(withAppContext('example-pusher', () => getMessageStatistics(q)));
    assert.deepEqual(await withAppContext('example-admin', () => getMessageStatistics(q)), result);
    assert.deepEqual(
      result.trend.map(x => x.users),
      [1, 2]
    );
    assert.deepEqual(
      [result.messages, result.group, result.private, result.users, result.errors, result.replied, result.replyFailed],
      [4, 3, 1, 2, 1, 3, 1]
    );
    assert.equal((await messageStats({ ...q, scope: 'private' })).messages, 1);
    assert.equal((await messageStats({ ...q, until: from + day })).messages, 2);
    await assert.rejects(messageStats({ ...q, scope: 'other' }));
    const rows = await (await sql()).messageStats.findAll();
    assert.doesNotMatch(JSON.stringify(rows), /secret-user|secret-id|private-content/);
    const options = config();
    options.statistics = true;
    try {
      for (const outcome of ['completed', 'denied', 'invalid', 'failed', 'completed']) {
        await lifecycle.onCommandFinished({
          platform: q.platform,
          botId: q.botId,
          scope: 'group',
          app: 'demo',
          kind: 'dsl',
          command: '统计',
          outcome
        });
      }
      await lifecycle.onEventFinished({ ...ctx, event: { ...event, MessageId: 'new' } });
      const daily = await withAppContext('example-admin', () => getRobotStatus());
      assert.ok(daily.today?.messages >= 1);
      assert.ok(daily.today.users >= 1);
      assert.ok(daily.today.replied >= 1);
    } finally {
      delete options.statistics;
    }
    assert.equal((await messageStats(q)).messages, 5);
    const stats = await withAppContext('example-admin', () => getMessageStatistics(q));
    assert.deepEqual(
      stats.commands.map(c => [c.command, c.completed, c.denied, c.invalid, c.failed]),
      [['统计', 2, 1, 1, 1]]
    );
    assert.deepEqual((await messageStats({ ...q, scope: 'private' })).commands, []);
    assert.deepEqual((await messageStats({ ...q, botId: 'stats2' })).commands, []);
    await pruneMessages(from + 91 * day);
    assert.equal((await messageStats(q)).messages, 3);
  });
}
export async function historyTests(t, withAppContext) {
  await t.test('工作流归档按执行 ID 去重，按状态、工作流分页并检查调用方', async () => {
    const { listConsoleCatalog } = await import('alemonjs-console/client');
    for (const kind of ['commands', 'events', 'workflows']) {
      await assert.rejects(withAppContext('example-pusher', () => listConsoleCatalog({ kind })));
      const page = await withAppContext('example-admin', () => listConsoleCatalog({ kind, limit: 1 }));
      assert.equal(page.kind, kind);
      assert.equal(page.limit, 1);
    }
    await assert.rejects(withAppContext('example-admin', () => listConsoleCatalog({ kind: 'unknown' })));
    const { getWorkflowHistory } = await import('alemonjs-console/client');
    const { archiveFlow } = await import('../lib/features/workflows/history.js');
    const query = { flowId: 'workflow-test', status: 'success' };
    for (let i = 0; i < 24; i++) {
      await archiveFlow({
        id: i === 23 ? 'other' : query.flowId,
        executionId: 'w' + i,
        status: i === 22 ? 'failed' : 'success',
        name: '测试',
        time: Date.now() - 5000 + i,
        steps: []
      });
    }
    await archiveFlow({ id: query.flowId, executionId: 'w1', status: 'success', time: Date.now(), steps: [] });
    const read = args => withAppContext('example-admin', () => getWorkflowHistory(args));
    await assert.rejects(withAppContext('example-pusher', () => getWorkflowHistory(query)));
    await assert.rejects(read({ ...query, page: 0 }));
    await assert.rejects(withAppContext('example-pusher', () => getWorkflowHistory({ all: true })));
    await assert.rejects(read({}));
    await assert.rejects(read({ ...query, all: true }));
    assert.equal((await read({ all: true })).records[0].id, 'other');
    assert.equal((await read({ all: true, status: 'failed' })).records.length, 1);
    const first = await read(query);
    assert.equal(first.records.length, 20);
    assert.equal(first.more, true);
    assert.equal(first.records[0].executionId, 'w21');
    assert.deepEqual(
      (await read({ ...query, page: 2 })).records.map(r => r.executionId),
      ['w1', 'w0']
    );
  });
}
