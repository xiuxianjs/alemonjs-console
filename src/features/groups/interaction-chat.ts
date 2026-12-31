import { getGroupAnnualCard } from './annual.js';
import { getGroupActivityRanking, getGroupMemberProfile } from './activity.js';
import { getGroupReport } from './reports.js';
import { kinds, titles } from './report-settings.js';
import { settings, type Group } from './rules.js';
import { getGroupInteraction, inScope, periods, setVisibility, type InteractionQuery, type Period } from './interaction.js';
import { takeButton, transport, type Card } from './cards.js';
import { groupPlatform, type Event } from './platform.js';

const views = {
  ranking: '发言榜',
  activity: '群活跃榜',
  profile: '我的群名片',
  personal: '我的发言',
  overview: '群概况',
  menu: '群聊互动'
};
type View = keyof typeof views;
export type InteractionCardQuery = InteractionQuery & { view: View };
const switches = {
  ranking: 'publicRanking',
  activity: 'activityRanking',
  profile: 'memberProfile',
  personal: 'personalStats',
  overview: 'groupOverview',
  menu: 'interactionMenu'
} as const;
function allowed(g: Group, view: View) {
  const r = settings(g).rules;
  return r.interaction && Object.prototype.hasOwnProperty.call(switches, view) && r[switches[view]];
}
export function getGroupInteractionMenu(g: Group): Card {
  if (!allowed(g, 'menu')) throw Error('本群未开启群聊互动菜单');
  const r = settings(g).rules;
  const rows: Card['rows'] = [],
    buttons: Card['buttons'] = [];
  const add = (title: string, value: string) => {
    rows.push({ label: '/' + title, value });
    buttons.push({ title, command: '/' + title });
  };
  const descriptions = {
    ranking: '今日发言排行',
    activity: '近7天持续参与',
    profile: '近7天个人足迹',
    personal: '今日个人统计',
    overview: '今日群聊数据'
  };
  for (const key of Object.keys(descriptions) as (keyof typeof descriptions)[]) if (allowed(g, key)) add(views[key], descriptions[key]);
  if (r.annualGroup) add('群聊年度报告', '本年群聊回顾');
  if (r.annualPersonal) add('我的年度报告', '本年个人回顾');
  for (const k of kinds) if (r[k].enabled) add(titles[k], { daily: '昨日回顾', weekly: '上周回顾', monthly: '上月回顾' }[k]);
  return { title: views.menu, subtitle: '本群已开放 ' + rows.length + ' 项互动 · 查询结果群内可见', rows, buttons };
}
function navigation(q: InteractionCardQuery, period: Period, page = 1, pages = 1) {
  const { view } = q,
    title = views[view],
    buttons: Card['buttons'] = [];
  const add = (label: string, command: string) => buttons.push({ title: label, command });
  const base = '/' + title + ' ' + periods[period];
  if (page > 1) add('上一页', base + ' ' + (page - 1));
  if (page < pages) add('下一页', base + ' ' + (page + 1));
  if (allowed(q, 'menu')) add('群聊互动', '/群聊互动');
  add('刷新', base + (page > 1 ? ' ' + page : ''));
  const links: View[] =
    view === 'activity'
      ? ['profile', 'ranking', 'overview']
      : view === 'profile'
      ? ['activity', 'personal', 'overview']
      : ['ranking', 'personal', 'overview', 'activity', 'profile'];
  for (const other of links)
    if (other !== view && allowed(q, other) && buttons.length < 5) add(views[other], '/' + views[other] + ' ' + periods[period]);
  for (const [key, label] of Object.entries(periods)) if (key !== period) add(label, '/' + title + ' ' + label);
  return buttons;
}
export async function getInteractionCard(q: InteractionCardQuery): Promise<Card> {
  const { view, userId } = q;
  if (!allowed(q, view)) throw Error('本群未开启这项互动');
  if (view === 'menu') return getGroupInteractionMenu(q);
  if (view === 'activity') {
    const d = await getGroupActivityRanking(q),
      pages = Math.max(1, Math.ceil(d.total / d.size));
    const rows = d.items.map(x => ({
      label: x.rank + '. ' + x.name,
      value: x.activeDays + '天 · ' + x.activeHours + '时 · ' + x.messages + '条'
    }));
    if (!rows.length) rows.push({ label: '暂无公开排名', value: '尚无可展示成员' });
    rows.push({ label: '公开排行 · ' + d.page + ' / ' + pages + ' 页', value: '/群活跃榜 退出' });
    return {
      title: periods[d.period] + ' · 群活跃榜',
      subtitle: '依次比较活跃天数、发言覆盖的小时数和消息量',
      rows,
      buttons: navigation(q, d.period, d.page, pages)
    };
  }
  if (view === 'profile') {
    if (!userId) throw Error('请指定成员');
    const d = await getGroupMemberProfile({ ...q, userId });
    const rows = [
      { label: '个人发言', value: d.messages + ' 条' },
      { label: '活跃天数', value: d.activeDays + ' / ' + d.days.length + ' 天' },
      { label: '最长连续发言', value: d.longestStreak + ' 天' },
      { label: '最活跃时段', value: d.peakHour < 0 ? '—' : d.peakHour + ':00 · ' + d.peakMessages + ' 条' }
    ];
    if (settings(q).rules.publicRanking)
      rows.push({ label: '发言榜名次', value: d.hidden ? '已退出公开榜' : d.rank ? '第 ' + d.rank + ' 名' : '暂无排名' });
    return {
      title: periods[d.period] + ' · 我的群名片',
      subtitle: d.name + ' · UTC' + (d.zone >= 0 ? '+' : '') + d.zone,
      rows,
      buttons: navigation(q, d.period),
      trend:
        d.days.length > 1
          ? { label: '每日发言 · ' + periods[d.period], counts: d.days.map(x => x.messages) }
          : { label: '每小时发言 · 00 至 23 时', counts: d.hourly }
    };
  }
  if (view === 'personal' && !userId) throw Error('请指定成员');
  const data = await getGroupInteraction(q);
  const { period, page, zone } = data;
  const rows: Card['rows'] = [];
  const add = (label: string, value: string) => rows.push({ label, value });
  const periodName = periods[period];
  const totalPages = Math.max(1, Math.ceil(data.total / data.size));
  const summary = data.messages + ' 条消息 · ' + data.active + ' 人发言';
  const ranking = data.rank ? '第 ' + data.rank + ' 名' : data.hidden ? '已退出公开榜' : '暂无排名';
  if (view === 'ranking') {
    for (const x of data.items) add(x.rank + '. ' + x.name, x.messages + ' 次');
    if (!rows.length) add('暂无公开排名', data.messages ? '没有可展示的成员' : '尚未收到消息');
    if (userId && settings(q).rules.personalStats && !data.hidden) add('我的发言', data.mine + ' 次 · ' + ranking);
    add('公开排行 · ' + page + ' / ' + totalPages + ' 页', '/发言榜 退出');
  } else if (view === 'personal') {
    add('我的发言', data.mine + ' 次');
    if (settings(q).rules.publicRanking) add('公开排名', ranking);
    add('活跃天数', data.days.filter(x => x.mine > 0).length + ' 天');
    add('发言占比', data.messages ? ((100 * data.mine) / data.messages).toFixed(1) + '%' : '—');
    if (data.days.length > 1) {
      const peak = data.days.reduce((a, b) => (a.mine >= b.mine ? a : b));
      if (peak.mine) add('最活跃的一天', new Date(peak.date + zone * 3600000).toISOString().slice(5, 10) + ' · ' + peak.mine + ' 次');
    }
  } else {
    add('收到消息', data.messages + ' 条');
    add('活跃成员', data.active + ' 人');
    add('人均发言', data.active ? (data.messages / data.active).toFixed(1) + ' 次' : '—');
    const peak = Math.max(...data.hourly);
    add('最热闹的时段', peak ? data.hourly.indexOf(peak) + ':00 · ' + peak + ' 条' : '—');
    if (data.items[0] && page === 1) add('公开榜首', data.items[0].name);
    if (data.days.length > 1)
      for (const d of data.days.slice(-7)) add(new Date(d.date + zone * 3600000).toISOString().slice(5, 10), d.messages + ' 条');
  }
  const buttons = navigation(q, period, view === 'ranking' ? page : 1, view === 'ranking' ? totalPages : 1);
  const daily = data.days.length > 1;
  const personal = view === 'personal';
  const counts = daily ? data.days.map(d => (personal ? d.mine : d.messages)) : personal ? data.mineHourly : data.hourly;
  const label = daily
    ? '每日发言 · ' +
      new Date(data.from + zone * 3600000).toISOString().slice(5, 10) +
      ' 至 ' +
      new Date(data.until - 1 + zone * 3600000).toISOString().slice(5, 10)
    : '每小时发言 · 00 时至 23 时';
  return {
    ...(view === 'ranking' ? {} : { trend: { label, counts } }),
    title: periodName + ' · ' + views[view],
    subtitle: summary + ' · UTC' + (zone >= 0 ? '+' : '') + zone,
    rows,
    buttons
  };
}

export function matchInteraction(raw: string, rules: ReturnType<typeof settings>['rules']) {
  if (!rules.interaction) return;
  const annual = /^\/(群聊年度报告|我的年度报告)(?:\s+(今年|去年|前年|\d{4}))?$/.exec(raw);
  if (annual) return (annual[1] === '我的年度报告' ? rules.annualPersonal : rules.annualGroup) ? { annual } : undefined;
  const kind = kinds.find(k => raw === '/' + titles[k]);
  if (kind) return rules[kind].enabled ? { kind } : undefined;
  if (raw === '/群聊互动' && rules.interactionMenu) return { menu: true };
  const visibility = /^\/(发言榜|群活跃榜) (退出|加入)$/.exec(raw);
  if (visibility) return (visibility[1] === '发言榜' ? rules.publicRanking : rules.activityRanking) ? { visibility } : undefined;
  const match = /^\/(发言榜|我的发言|群概况|群活跃榜|我的群名片)(?:\s+(今日|昨日|本周|本月|近7天|近30天|7|30))?(?:\s+([1-9]\d{0,4}))?$/.exec(
    raw
  );
  if (!match) return;
  const view = (Object.keys(views) as View[]).find(k => views[k] === match[1]);
  if (!view || !rules[switches[view]] || (match[3] && view !== 'ranking' && view !== 'activity')) return;
  return { view, match };
}
export async function handleInteraction(g: Group, u: string, e: Event) {
  if (!inScope(g, e.ChannelId)) return;
  const { revision, rules } = settings(g);
  let raw = String(e.MessageText || '').trim();
  if (e.name === 'interaction.create') {
    if (g.platform !== 'qq-bot' || !rules.interactionCards || !/^(?:notAutoConfirmation:)?aci:/.test(raw)) return;
    const button = takeButton(g, u, raw, true);
    if (!button) return;
    raw = button.command;
  }
  const authorize = () => {
    if (settings(g).revision !== revision || !inScope(g, e.ChannelId)) throw Error('本群配置已变更');
  };
  const parsed = matchInteraction(raw, rules);
  if (!parsed) return;
  const { annual } = parsed;
  if (annual) {
    const personal = annual[1] === '我的年度报告';

    const current = new Date(Date.now() + rules.interactionZone * 3600000).getUTCFullYear();
    const token = annual[2] || '今年';
    const year = token === '今年' ? current : token === '去年' ? current - 1 : token === '前年' ? current - 2 : Number(token);
    if (year < current - 2 || year > current) {
      await groupPlatform.say(g, '可查询 ' + (current - 2) + ' 至 ' + current + ' 年的年度报告。', e);
      return;
    }
    const card = await getGroupAnnualCard({ ...g, year, ...(personal ? { userId: u } : {}) });
    authorize();
    await transport.send(g, card, e, u, authorize, true);
    return;
  }
  const { kind } = parsed;
  if (kind) {
    const { card } = await getGroupReport({ ...g, kind });
    authorize();
    await transport.send(g, card, e, u, authorize, true);
    return;
  }
  if (parsed.menu) {
    const card = getGroupInteractionMenu(g);
    authorize();
    await transport.send(g, card, e, u, authorize, true);
    return;
  }
  const { visibility } = parsed;
  if (visibility) {
    const title = visibility[1];

    const hidden = visibility[2] === '退出';
    await setVisibility(g, u, hidden, revision);
    authorize();
    await groupPlatform.say(
      g,
      hidden ? '已退出本群全部公开排行，发言仍计入群汇总。发送 /' + title + ' 加入 可恢复。' : '已恢复本群公开排行。',
      e
    );
    return;
  }
  const { view, match } = parsed;
  if (!view || !match) return;
  const period =
    (Object.keys(periods) as Period[]).find(k => periods[k] === match[2] || k === match[2] + 'd') ??
    (view === 'profile' || view === 'activity' ? '7d' : 'today');
  const card = await getInteractionCard({ ...g, view, period, userId: u, page: Number(match[3] || 1) });
  authorize();
  await transport.send(g, card, e, u, authorize, true);
}
