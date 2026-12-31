import { interactionCommand } from './interaction-command.js';
import { getGroupAnnualCard } from './annual.js';
import { getGroupActivityRanking, getGroupMemberProfile } from './activity.js';
import { getGroupReport } from './reports.js';
import { kinds, titles } from './report-settings.js';
import { settings, type Group } from './rules.js';
import { getGroupInteraction, inScope, periods, setVisibility, type InteractionQuery, type Period } from './interaction.js';
import { transport, type Card } from './cards.js';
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
    rows.push({ label: interactionCommand(title), value });
    buttons.push({ type: 'command', title, command: interactionCommand(title) });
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
  const add = (label: string, command: string) => buttons.push({ type: 'command', title: label, command });
  const base = interactionCommand(title) + ' ' + periods[period];
  if (page > 1) add('上一页', base + ' ' + (page - 1));
  if (page < pages) add('下一页', base + ' ' + (page + 1));
  if (allowed(q, 'menu')) add('群聊互动', '/柠檬互动');
  add('刷新', base + (page > 1 ? ' ' + page : ''));
  const links: View[] =
    view === 'activity'
      ? ['profile', 'ranking', 'overview']
      : view === 'profile'
      ? ['activity', 'personal', 'overview']
      : ['ranking', 'personal', 'overview', 'activity', 'profile'];
  for (const other of links)
    if (other !== view && allowed(q, other) && buttons.length < 5) add(views[other], interactionCommand(views[other]) + ' ' + periods[period]);
  for (const [key, label] of Object.entries(periods)) if (key !== period) add(label, interactionCommand(title) + ' ' + label);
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
    rows.push({ label: '公开排行 · ' + d.page + ' / ' + pages + ' 页', value: '/柠檬活跃榜 退出' });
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
    add('公开排行 · ' + page + ' / ' + totalPages + ' 页', '/柠檬发言榜 退出');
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

type InteractionRules = ReturnType<typeof settings>['rules'];
export type InteractionRoute = { key: string; rawArgs: string[] };

// Button payloads and offline diagnostics share the DSL argument checks.
export function matchInteraction(raw: string, rules: InteractionRules) {
  if (!raw.startsWith('/')) return;
  const [key, ...rawArgs] = raw.trim().slice(1).split(/\s+/);
  return parseInteraction({ key, rawArgs }, rules);
}

function parseInteraction({ key, rawArgs: args }: InteractionRoute, rules: InteractionRules) {
  if (!rules.interaction) return;
  const original = definitions.find(item => interactionCommand(item.path) === '/' + key);
  if (!original) return;
  key = original.path;
  if (key === '群聊年度报告' || key === '我的年度报告') {
    const personal = key === '我的年度报告';
    if (!(personal ? rules.annualPersonal : rules.annualGroup)) return;
    const token = args[0] ?? '今年';
    if (args.length === 1 && !/^(今年|去年|前年|\d{4})$/.test(token)) return;
    if (args.length > 1) return;
    return { annual: { personal, token } };
  }
  const kind = kinds.find(k => key === titles[k]);
  if (kind) return !args.length && rules[kind].enabled ? { kind } : undefined;
  const view = (Object.keys(views) as View[]).find(k => views[k] === key);
  if (!view || !rules[switches[view]]) return;
  if (view === 'menu') return args.length ? undefined : { menu: true };
  const ranking = view === 'ranking' || view === 'activity';
  if (ranking && args.length === 1 && ['退出', '加入'].includes(args[0])) {
    return { visibility: { title: key, hidden: args[0] === '退出' } };
  }
  const period = (Object.keys(periods) as Period[]).find(k => periods[k] === args[0] || k === args[0] + 'd');
  const rest = period ? args.slice(1) : args;
  if (rest.length && (!ranking || rest.length !== 1 || !/^[1-9]\d{0,4}$/.test(rest[0]))) return;
  return { view, period: period ?? (view === 'profile' || view === 'activity' ? '7d' : 'today'), page: Number(rest[0] ?? 1) };
}

const definitions = [
  { path: views.menu, description: '查看本群互动菜单' },
  { path: views.ranking, description: '查看发言排行，或加入、退出公开排行' },
  { path: views.activity, description: '查看活跃排行，或加入、退出公开排行' },
  { path: views.personal, description: '查询我的发言统计' },
  { path: views.overview, description: '查看群聊概况' },
  { path: views.profile, description: '查看我的群名片' },
  { path: '群聊年度报告', description: '查看指定年份的群聊回顾' },
  { path: '我的年度报告', description: '查看指定年份的个人回顾' },
  ...kinds.map(kind => ({ path: titles[kind], description: '查看' + titles[kind] }))
];
export const interactionRoutes = definitions.map(({ path, description }) => ({ path: interactionCommand(path).slice(1), description }));

export async function handleInteraction(g: Group, u: string, e: Event, route?: InteractionRoute) {
  if (!inScope(g, e.ChannelId)) return false;
  const { revision, rules } = settings(g);
  if (rules.blacklist.includes(u)) return false;
  const parsed = route && parseInteraction(route, rules);
  if (!parsed) return false;
  await replyInteraction(g, u, e, parsed, revision, rules);
  return true;
}

async function replyInteraction(
  g: Group, u: string, e: Event, parsed: NonNullable<ReturnType<typeof matchInteraction>>,
  revision: number, rules: ReturnType<typeof settings>['rules']
) {
  const authorize = () => {
    if (settings(g).revision !== revision || !inScope(g, e.ChannelId)) throw Error('本群配置已变更');
  };
  const { annual } = parsed;
  if (annual) {
    const { personal, token } = annual;

    const current = new Date(Date.now() + rules.interactionZone * 3600000).getUTCFullYear();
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
    const { title, hidden } = visibility;
    await setVisibility(g, u, hidden, revision);
    authorize();
    await groupPlatform.say(
      g,
      hidden ? '已退出本群全部公开排行，发言仍计入群汇总。发送 ' + interactionCommand(title) + ' 加入 可恢复。' : '已恢复本群公开排行。',
      e
    );
    return;
  }
  const { view, period, page } = parsed;
  if (!view) return;
  const card = await getInteractionCard({ ...g, view, period, userId: u, page });
  authorize();
  await transport.send(g, card, e, u, authorize, true);
}
