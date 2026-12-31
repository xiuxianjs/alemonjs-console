import { QueryTypes } from 'sequelize';
import { sql } from '../../infrastructure/sql.js';
import { hash } from '../../infrastructure/storage.js';
import { group, settings } from './rules.js';
import { aggregate, interval, scope, type InteractionQuery } from './interaction.js';

export type ActivityQuery = Omit<InteractionQuery, 'userId'>;
export type ProfileQuery = Omit<InteractionQuery, 'page'> & { userId: string };
export async function getGroupActivityRanking(input: ActivityQuery) {
  const g = group(input),
    { rules: r, revision } = settings(g);
  if (!r.interaction || !r.activityRanking) throw Error('本群未开启群活跃榜');
  const { period = '7d', page: requested = 1 } = input;
  if (!Number.isSafeInteger(requested) || requested < 1 || requested > 100000) throw Error('无效页码');
  const zone = r.interactionZone,
    { from, until } = interval(period, zone, Date.now()),
    key = scope(g);
  const { db, interactionHours: hours, interactionUsers: users } = await sql();
  const generator = db.getQueryInterface().queryGenerator as { quoteTable(x: ReturnType<typeof hours.getTableName>): string };
  const table = generator.quoteTable(hours.getTableName()),
    profiles = generator.quoteTable(users.getTableName());
  // Integer remainder keeps local calendar days identical on SQLite, PostgreSQL and MySQL.
  const totals = await db.query<{ actor: string; days: string; hours: string; amount: string }>(
    `
    SELECT h.actor,COUNT(DISTINCT ((h.bucket - :from) - ((h.bucket - :from) % 86400000))) AS days,
      COUNT(*) AS hours,SUM(h.messages) AS amount
    FROM ${table} h JOIN ${profiles} p ON p.id=h.actor
    WHERE h.directory = :key AND h.bucket >= :from AND h.bucket < :until AND p.hidden = FALSE
    GROUP BY h.actor ORDER BY days DESC,hours DESC,amount DESC,h.actor ASC`,
    { type: QueryTypes.SELECT, replacements: { key, from, until } }
  );
  const size = r.rankingSize,
    total = totals.length,
    page = Math.min(requested, Math.max(1, Math.ceil(total / size))),
    offset = (page - 1) * size;
  const slice = totals.slice(offset, offset + size);
  const names = new Map(
    (slice.length ? await users.findAll({ where: { id: slice.map(x => x.actor), hidden: false } }) : []).map(x => [
      x.get('id'),
      String(x.get('name') || '群成员')
    ])
  );
  const items = slice.flatMap((x, i) =>
    names.has(x.actor)
      ? [
          {
            rank: offset + i + 1,
            name: names.get(x.actor)!,
            activeDays: Number(x.days),
            activeHours: Number(x.hours),
            messages: Number(x.amount)
          }
        ]
      : []
  );
  if (settings(g).revision !== revision) throw Error('本群配置已变更');
  return { period, zone, from, until, page, size, total, items };
}
export async function getGroupMemberProfile(input: ProfileQuery) {
  const g = group(input),
    { rules: r, revision } = settings(g);
  if (!r.interaction || !r.memberProfile) throw Error('本群未开启个人群名片');
  if (!input.userId) throw Error('请指定成员');
  const key = scope(g);
  const d = await aggregate({ ...g, userId: input.userId, period: input.period ?? '7d' }, undefined, true);
  const { interactionUsers: users } = await sql();
  const user = await users.findByPk(hash(key, input.userId));
  if (settings(g).revision !== revision) throw Error('本群配置已变更');
  const hidden = !!user?.get('hidden');
  let streak = 0,
    longest = 0;
  for (const x of d.days) {
    streak = x.mine ? streak + 1 : 0;
    longest = Math.max(longest, streak);
  }
  const peak = Math.max(...d.mineHourly);
  return {
    period: d.period,
    from: d.from,
    until: d.until,
    zone: d.zone,
    name: hidden ? '群成员' : String(user?.get('name') || '群成员'),
    hidden,
    messages: d.mine,
    rank: hidden ? 0 : d.rank,
    activeDays: d.days.filter(x => x.mine).length,
    longestStreak: longest,
    peakHour: peak ? d.mineHourly.indexOf(peak) : -1,
    peakMessages: peak,
    hourly: d.mineHourly,
    days: d.days.map(x => ({ date: x.date, messages: x.mine }))
  };
}
