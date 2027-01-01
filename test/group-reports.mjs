import assert from 'node:assert/strict';
export async function reportsTest(t, { admin, reader, event, sent, group }) {
  const api = await import('alemonjs-console/client');
  await t.test('calendar reports, scoped settings, SQL scheduling, permission and opt-out', async () => {
    const { reportRange, due, runReports } = await import('../lib/features/groups/reports.js');
    const { countInteraction, setVisibility } = await import('../lib/features/groups/interaction.js');
    const { reportDefaults } = await import('../lib/features/groups/report-settings.js');
    const { loadRules } = await import('../lib/features/groups/rules.js');
    const g = { ...group, groupId: '98723451' };
    const save = async patch =>
      admin('updateGroupRules', { ...g, patch, revision: (await reader('getGroupRules', g)).revision, confirm: true });
    const plan = { ...reportDefaults(), enabled: true };
    const at = Date.parse('2024-03-01T00:00:00+08:00');
    assert.deepEqual(reportRange('monthly', 8, at), { from: Date.parse('2024-02-01T00:00:00+08:00'), until: at });
    assert.equal(reportRange('weekly', 8, at).from, Date.parse('2024-02-19T00:00:00+08:00'));
    assert.equal(due('monthly', { ...plan, day: 31, time: '23:59' }, 8, at), at - 60000);
    assert.equal(due('weekly', { ...plan, day: 4, time: '23:59' }, 8, at + 14 * 60000), undefined);
    const query = { ...g, kind: 'daily' };
    await assert.rejects(api.getGroupReport({ ...group, ...query }));
    for (const daily of [
      { ...plan, time: '24:00' },
      { ...plan, summary: false, trend: false, peak: false }
    ]) {
      await assert.rejects(save({ interaction: true, daily }));
    }
    const time = new Date(Date.now() + 8 * 3600000 + 3600000).toISOString().slice(11, 16);
    const { revision } = await save({
      interaction: true,
      interactionCards: false,
      daily: { ...plan, ranking: true, automatic: true, time },
      weekly: { ...plan, summary: false, peak: false },
      monthly: plan
    });
    const yesterday = reportRange('daily', 8, Date.now()).from;
    await countInteraction(g, '812', '隐藏昵称', 'old1', g.groupId, yesterday);
    await countInteraction(g, '813', '公开昵称', 'old2', g.groupId, yesterday);
    await setVisibility(g, '812', true, revision);
    const { card } = await reader('getGroupReport', query);
    assert.equal(card.rows[0].value, '2 条');
    assert.equal(card.trend.counts.length, 24);
    assert.ok(JSON.stringify(card).includes('公开昵称') && !JSON.stringify(card).includes('隐藏昵称'));
    assert.ok(card.buttons.some(b => b.command === '/柠檬群周报'));
    const weekly = await reader('getGroupReport', { ...g, kind: 'weekly' });
    assert.equal(weekly.card.trend.counts.length, 7);
    assert.equal(weekly.card.rows.length, 1);
    const png = await reader('renderGroupReport', { ...g, kind: 'monthly' });
    assert.equal(png.readUInt32BE(16), 820);
    const send = { ...query, confirm: true, revision };
    await assert.rejects(api.sendGroupReport({ ...group, ...send }));
    await assert.rejects(admin('sendGroupReport', { ...send, revision: 0 }));
    await assert.rejects(admin('sendGroupReport', { ...send, confirm: false }));
    await admin('sendGroupReport', send);
    assert.match(sent.at(-1).text, /群日报/);
    await event('message.create', '9012', { GuildId: g.groupId, MessageText: '/柠檬群月报' });
    assert.match(sent.at(-1).text, /群月报/);
    const history = (extra = {}) => reader('listGroupReportRuns', { ...g, ...extra });
    await assert.rejects(history({ from: 10, until: 3 }));
    await assert.rejects(api.testGroupReport({ ...group, ...send }));
    await assert.rejects(admin('testGroupReport', { ...send, confirm: false }));
    await assert.rejects(admin('resendGroupReport', { ...send, date: '2024-02-31' }));
    await assert.rejects(admin('resendGroupReport', { ...send, date: '2099-01-01' }));
    const sample = await admin('testGroupReport', send);
    assert.equal(sample.source, 'test');
    assert.match(sent.at(-1).text, /【测试】群日报/);
    const date = new Date(yesterday + 8 * 3600000 - 86400000).toISOString().slice(0, 10);
    const resent = await admin('resendGroupReport', { ...send, date });
    assert.equal(resent.until, yesterday);
    assert.equal(resent.source, 'resend');
    assert.equal((await history({ kind: 'weekly' })).total, 0);
    assert.equal((await history({ kind: 'daily', limit: 1 })).items.length, 1);
    assert.ok((await history({ from: sample.started, until: sample.started + 1 })).items.some(r => r.id === sample.id));
    const { transport } = await import('../lib/features/groups/cards.js');
    const original = transport.send;
    let failed;
    try {
      transport.send = async (...args) => {
        args[6](4002);
        return { state: 'unconfirmed', mode: 'image' };
      };
      failed = await admin('testGroupReport', send);
      assert.equal(failed.state, 'failed');
      assert.match(failed.reason, /权限/);
      transport.send = async () => {
        throw Error('private details');
      };
      const uncertain = await admin('testGroupReport', send);
      assert.equal(uncertain.state, 'unconfirmed');
      assert.ok(!uncertain.reason.includes('private'));
      await assert.rejects(admin('retryGroupReport', { ...g, revision, confirm: true, id: uncertain.id }));
    } finally {
      transport.send = original;
    }
    const retry = { ...g, confirm: true, revision, id: failed.id };
    await assert.rejects(api.retryGroupReport({ ...group, ...retry }));
    await assert.rejects(admin('retryGroupReport', { ...retry, groupId: group.groupId }));
    const results = await Promise.allSettled([admin('retryGroupReport', retry), admin('retryGroupReport', retry)]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    const retried = results.find(r => r.status === 'fulfilled').value;
    assert.equal(retried.parent, failed.id);
    assert.equal(retried.from, failed.from);
    assert.equal(retried.test, true);
    assert.equal((await history({ state: 'failed' })).items[0].retryable, false);
    const start = sent.length;
    const now = Date.now() + 3600000;
    await runReports(now);
    await loadRules();
    await runReports(now + 60000);
    assert.equal(sent.length, start + 1);
    assert.equal(sent.at(-1).g.groupId, g.groupId);
    assert.equal((await history()).items.filter(i => i.source === 'scheduled').length, 1);
    let attempts = 0;
    try {
      transport.send = async (...args) => {
        attempts++;
        args[6](4001);
        return { state: 'unconfirmed', mode: 'image' };
      };
      for (let i = 0; i < 6; i++) await runReports(now + 86400000 + i * 60000);
      assert.equal(attempts, 3);
    } finally {
      transport.send = original;
    }
    await save({ interaction: false });
    await runReports(now + 86400000);
    assert.equal(sent.length, start + 1);
  });
}
