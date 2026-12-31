import assert from 'node:assert/strict';
export async function interactionTest(t, { admin, reader, event, sent, group }) {
  await t.test('group interaction opt-in, periods, visibility, cards and scoped callbacks', async () => {
    const { interval, countInteraction } = await import('../lib/features/groups/interaction.js');
    const { issueButton, takeButton } = await import('../lib/features/groups/cards.js');
    assert.equal(interval('week', 8, Date.parse('2026-03-01T16:01Z')).from, Date.parse('2026-03-01T16:00Z'));
    const g = { ...group, groupId: '90123999' };
    const update = async patch =>
      admin('updateGroupRules', { ...g, patch, revision: (await reader('getGroupRules', g)).revision, confirm: true });
    const stats = (extra = {}) => reader('getGroupInteraction', { ...g, userId: '701', ...extra });
    const send = (MessageText, UserId = '701', extra = {}) =>
      event('message.create', UserId, { GuildId: g.groupId, MessageText, ...extra });
    await assert.rejects(stats());
    await assert.rejects(update({ interaction: true, rankingSize: 11 }));
    await update({ interaction: true, interactionCards: false, chat: false, rankingSize: 3 });
    const {diagnoseSavedGroup}=await import('../lib/features/groups/diagnosis.js');
    const diagnose=()=>diagnoseSavedGroup(g,[],[{enabled:true,trigger:'/柠檬发言榜',aliases:['/柠檬发言榜 今日 2','/柠檬发言榜 退出','/柠檬我的发言 今日 2','/柠檬我的群名片']}]);
    assert.deepEqual(diagnose().hits.map(h=>h.trigger),['/柠檬发言榜','/柠檬发言榜 今日 2','/柠檬发言榜 退出']);
    await send('hi', '701', { MessageId: 'same' });
    await send('hi', '701', { MessageId: 'same' });
    await send('hi', '701', { GuildId: '99300' });
    await send('hi', '702', { IsBot: true });
    for (const u of ['702', '703', '704']) await send('', u);
    await send('/柠檬发言榜');
    assert.match(sent.at(-1).text, /发言榜/);
    const data = await stats();
    assert.deepEqual([data.messages, data.active, data.mine, data.rank, data.items.length], [5, 4, 2, 1, 3]);
    assert.equal(
      data.hourly.reduce((a, b) => a + b),
      5
    );
    assert.equal((await stats({ page: 2 })).items[0].rank, 4);
    const yesterday = interval('yesterday', 8, Date.now());
    await countInteraction(g, '701', '成员701', 'past', g.groupId, yesterday.from);
    assert.equal((await stats({ period: 'yesterday' })).messages, 1);
    assert.equal((await stats({ period: '7d' })).messages, 6);
    const card = await reader('getInteractionCard', { ...g, view: 'ranking' });
    assert.ok(card.buttons.some(b => b.command === '/柠檬发言榜 今日 2'));
    const png = await reader('renderInteractionCard', { ...g, view: 'overview' });
    assert.equal(png.readUInt32BE(16), 820);
    await send('/柠檬我的发言 本周');
    assert.match(sent.at(-1).text, /本周.*我的发言/);
    await send('/柠檬群概况');
    assert.match(sent.at(-1).text, /活跃成员/);
    await send('/柠檬发言榜 退出');
    assert.equal((await stats()).hidden, true);
    assert.equal((await stats()).total, 3);
    await send('/柠檬发言榜 加入');
    assert.equal((await stats()).total, 4);
    const key = issueButton(g, '701', '同意 request');
    assert.ok(!takeButton(group, '701', key, true));
    assert.ok(!takeButton(g, '702', key, true));
    assert.ok(takeButton(g, '701', key, true));
    assert.ok(!takeButton(g, '701', key, true));
    const stale = issueButton(g, '701', '同意 request');
    await update({ publicRanking: false });
    assert.equal(diagnose().hits.length,0);
    assert.ok(!takeButton(g, '701', stale, true));
    const before = sent.length;
    await send('/柠檬发言榜');
    await send('#群概况');
    assert.equal(sent.length, before);
    assert.equal((await stats()).total, 0);
    const activity = (extra = {}) => reader('getGroupActivityRanking', { ...g, ...extra });
    const profile = (userId = '701') => reader('getGroupMemberProfile', { ...g, userId });
    await assert.rejects(activity());
    await assert.rejects(profile());
    await assert.rejects(reader('getGroupInteractionMenu', g));
    await assert.rejects(update({ interactionMenu: true, personalStats: false, groupOverview: false }));
    await update({ interactionMenu: true, activityRanking: true, memberProfile: true, personalStats: false, groupOverview: false });
    const menu = await reader('getGroupInteractionMenu', g);
    assert.deepEqual(
      menu.buttons.map(b => b.command),
      ['/柠檬活跃榜', '/柠檬我的群名片']
    );
    for (let i = 0; i < 15; i++) await send('集中发言', '702');
    await countInteraction(g, '703', '成员703', 'prior1', g.groupId, yesterday.from + 3600000);
    await countInteraction(g, '703', '成员703', 'prior2', g.groupId, yesterday.from + 7200000);
    const list = await activity();
    assert.equal(list.period, '7d');
    assert.deepEqual(
      list.items.map(x => x.name),
      ['成员703', '成员701', '成员702']
    );
    assert.equal(list.items[0].activeDays, 2);
    assert.equal(list.items[0].activeHours, 3);
    assert.equal((await activity({ page: 2 })).items[0].rank, 4);
    const mine = await profile();
    assert.equal(mine.longestStreak, 2);
    assert.equal(mine.rank, 0);
    assert.equal((await stats()).mine, 0);
    assert.equal((await profile('999')).peakHour, -1);
    const start = sent.length;
    await send('/柠檬我的群名片 702');
    await send('#群活跃榜');
    assert.equal(sent.length, start);
    await send('/柠檬互动');
    assert.match(sent.at(-1).text, /我的群名片/);
    await send('/柠檬活跃榜 近7天 2');
    assert.match(sent.at(-1).text, /2 \/ 2/);
    await send('/柠檬我的群名片');
    assert.match(sent.at(-1).text, /最长连续发言/);
    for (const view of ['menu', 'activity', 'profile']) {
      const q = { ...g, view, userId: '701' };
      assert.ok((await reader('getInteractionCard', q)).buttons.length <= 10);
      assert.equal((await reader('renderInteractionCard', q)).readUInt32BE(16), 820);
    }
    await send('/柠檬活跃榜 退出');
    assert.equal((await activity()).total, 3);
    assert.equal((await profile()).name, '群成员');
    await update({ publicRanking: true });
    assert.equal((await stats()).total, 3);
    await send('/柠檬发言榜 加入');
    assert.equal((await activity()).total, 4);
    await update({ interaction: false });
    await assert.rejects(stats());
  });
}
