import { Op, QueryTypes } from 'sequelize';
import { hash, validId } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { directory, group, settings, type Group } from './rules.js';
import { support } from './support.js';

const hour = 3600000,
  day = 24 * hour;
export type Period = 'today' | 'yesterday' | 'week' | 'month' | '7d' | '30d';
export type InteractionQuery = Group & { period?: Period; page?: number; userId?: string };
export const periods: Record<Period, string> = {
  today: '今日',
  yesterday: '昨日',
  week: '本周',
  month: '本月',
  '7d': '近7天',
  '30d': '近30天'
};
export function interval(period: Period, zone: number, now: number) {
  if (!Object.prototype.hasOwnProperty.call(periods, period)) throw Error('无效统计周期');
  const local = new Date(now + zone * hour);
  const today = Math.floor(local.getTime() / day) * day - zone * hour;
  const prior = { today: 0, yesterday: 1, week: (local.getUTCDay() + 6) % 7, month: local.getUTCDate() - 1, '7d': 6, '30d': 29 }[period];
  return { from: today - prior * day, until: period === 'yesterday' ? today : today + day };
}
export function scope(g: Group) {
  return hash(directory(g), support(g.platform).guild ? settings(g).rules.channelId : '');
}
export function inScope(g: Group, channel?: string) {
  const r = settings(g).rules;
  return r.interaction && (!support(g.platform).guild || (!!r.channelId && r.channelId === channel));
}
export async function countInteraction(g: Group, u: string, name: string, mid: string, channel: string, at: number) {
  if (!inScope(g, channel)) return false;
  const key = scope(g),
    actor = hash(key, u),
    bucket = Math.floor(at / hour) * hour,
    id = hash(actor, bucket);
  const { db, interactionHours: hours, interactionUsers: users, interactionSeen: seen } = await sql();
  return write(async () => {
    if (!inScope(g, channel) || scope(g) !== key) return false;
    return db.transaction(async transaction => {
      if (mid) {
        const receipt = hash(key, channel, mid);
        if (await seen.findByPk(receipt, { transaction })) return false;
        await seen.create({ id: receipt, received: at }, { transaction });
      }
      const prior = await hours.findByPk(id, { transaction });
      if (prior) await hours.increment('messages', { where: { id }, transaction });
      else await hours.create({ id, directory: key, actor, bucket, messages: 1 }, { transaction });
      const user = await users.findByPk(actor, { transaction });
      const display =
        name === u
          ? '群成员'
          : name
              .replace(/@/g, '＠')
              .replace(/[\r\n\t\u0000-\u001f\u202a-\u202e]/g, ' ')
              .slice(0, 48);
      if (!user) await users.create({ id: actor, name: display, updated: at, hidden: false }, { transaction });
      else if (!user.get('hidden') && Number(user.get('updated')) <= at && (user.get('name') !== display || !prior))
        await user.update({ name: display, updated: at }, { transaction });
      return true;
    });
  });
}
export async function setVisibility(g: Group, u: string, hidden: boolean, revision: number) {
  const { interactionUsers: users } = await sql();
  await write(async () => {
    if (settings(g).revision !== revision || !settings(g).rules.interaction) throw Error('本群配置已变更');
    await users.upsert({ id: hash(scope(g), u), name: '', hidden, updated: Date.now() });
  });
}
export async function pruneInteraction(now: number, stopped=()=>false) {
  const {archiveAnnual}=await import('./annual.js');
  await archiveAnnual(now, stopped);
  if(stopped())return;
  const { interactionHours, interactionUsers, interactionSeen } = await sql();
  await write(async () => {
    await interactionSeen.destroy({ where: { received: { [Op.lt]: now - 2 * day } } });
    await interactionHours.destroy({ where: { bucket: { [Op.lt]: now - 90 * day } } });
    await interactionUsers.destroy({ where: { hidden: false, updated: { [Op.lt]: now - 91 * day } } });
  });
}
export function getGroupInteraction(input: InteractionQuery) {
  return aggregate(input);
}
export async function aggregate(input: InteractionQuery, range?: { from: number; until: number }, profile = false) {
  const g = group(input),
    { revision, rules: r } = settings(g);
  const personal = profile ? r.memberProfile : r.personalStats;
  if (!r.interaction) throw Error('本群未开启群聊互动');
  const { period = 'today', page: requested = 1, userId } = input;
  if (!Number.isSafeInteger(requested) || requested < 1 || requested > 100000) throw Error('无效页码');
  if (userId !== undefined && !validId(userId)) throw Error('无效成员');
  const zone = r.interactionZone,
    { from, until } = range ?? interval(period, zone, Date.now()),
    key = scope(g),
    actor = userId ? hash(key, userId) : '';
  const { db, interactionHours: hours, interactionUsers: users } = await sql();
  const generator = db.getQueryInterface().queryGenerator as { quoteTable(x: ReturnType<typeof hours.getTableName>): string };
  const table = generator.quoteTable(hours.getTableName()),
    profiles = generator.quoteTable(users.getTableName());
  const filter = 'h.directory = :key AND h.bucket >= :from AND h.bucket < :until';
  const replacements = { key, actor, from, until };
  // Aggregate counts in SQL. The public response never contains platform identifiers or hashes.
  const rows = await db.query<{
    actor: string | null;
    amount: string;
    hidden: boolean | number | null;
    bucket: string | null;
    personal: string;
  }>(
    `
    SELECT h.actor, SUM(h.messages) AS amount, p.hidden, NULL AS bucket, 0 AS personal FROM ${table} h
    JOIN ${profiles} p ON h.actor=p.id WHERE ${filter} GROUP BY h.actor,p.hidden
    UNION ALL
    SELECT NULL,SUM(h.messages),NULL,h.bucket,SUM(CASE WHEN h.actor=:actor THEN h.messages ELSE 0 END)
    FROM ${table} h WHERE ${filter} GROUP BY h.bucket ORDER BY amount DESC,actor ASC`,
    { type: QueryTypes.SELECT, replacements }
  );
  const totals = rows.filter(x => x.actor !== null);
  const timeline = rows.filter(x => x.bucket !== null);
  const visible = r.publicRanking ? totals.filter(x => !x.hidden) : [];
  const page = Math.min(requested, Math.max(1, Math.ceil(visible.length / r.rankingSize)));
  const offset = (page - 1) * r.rankingSize;
  const slice = visible.slice(offset, offset + r.rankingSize);
  const names = new Map(
    (slice.length ? await users.findAll({ where: { id: slice.map(x => x.actor!), hidden: false } }) : []).map(x => [
      x.get('id'),
      String(x.get('name') || '群成员')
    ])
  );
  const items = slice.flatMap((x, i) =>
    names.has(x.actor) ? [{ rank: offset + i + 1, name: names.get(x.actor)!, messages: Number(x.amount) }] : []
  );
  const days = Array.from({ length: (until - from) / day }, (_, i) => ({ date: from + i * day, messages: 0, mine: 0 }));
  const mineHourly = Array<number>(24).fill(0);
  const hourly = Array<number>(24).fill(0);
  for (const x of timeline) {
    const diff = Number(x.bucket) - from,
      d = days[Math.floor(diff / day)];
    d.messages += Number(x.amount);
    if (personal) {
      d.mine += Number(x.personal);
      mineHourly[Math.floor(diff / hour) % 24] += Number(x.personal);
    }
    hourly[Math.floor(diff / hour) % 24] += Number(x.amount);
  }
  const me = totals.find(x => x.actor === actor);
  if (settings(g).revision !== revision) throw Error('本群配置已变更，请重试');
  return {
    period,
    from,
    until,
    zone,
    page,
    size: r.rankingSize,
    total: visible.length,
    items,
    messages: totals.reduce((sum, x) => sum + Number(x.amount), 0),
    active: totals.length,
    days,
    hourly,
    mineHourly,
    mine: personal ? Number(me?.amount ?? 0) : 0,
    rank: personal ? visible.findIndex(x => x.actor === actor) + 1 : 0,
    hidden: !!me?.hidden
  };
}
