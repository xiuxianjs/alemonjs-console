import { Op } from 'sequelize';
import { collecting } from '../../app/config.js';
import { hash, validId } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { directory, group, type Group } from './rules.js';

type Nick = { name: string; at: number };
type Speaker = {
  id: string;
  directory: string;
  userId: string;
  name: string;
  messages: number;
  lastSeen: number;
  history: string;
  seen: string;
};
function changed(g: Group, userId: string, raw: string, old?: Speaker) {
  const name = raw.trim().slice(0, 256);
  const row = old ?? {
    id: hash(directory(g), userId),
    directory: directory(g),
    userId,
    name: '',
    history: '[]',
    messages: 0,
    lastSeen: 0,
    seen: '[]'
  };
  if (name && name !== userId && name !== row.name) {
    const history: Nick[] = JSON.parse(row.history);
    row.history = JSON.stringify([{ name, at: Date.now() }, ...history].slice(0, 50));
    row.name = name;
  }
  return row;
}
export async function trackSpeaker(g: Group, u: string, name: string, message: boolean, mid: string) {
  if (!collecting('activity')) return;
  const { speakers } = await sql();
  await write(async () => {
    const old = (await speakers.findByPk(hash(directory(g), u)))?.get() as Speaker | undefined;
    const seen: string[] = JSON.parse(old?.seen || '[]');
    if (message && mid && seen.includes(hash(mid))) return;
    const row = changed(g, u, name, old);
    if (message) {
      row.messages = Number(row.messages) + 1;
      row.lastSeen = Date.now();
      if (mid) row.seen = JSON.stringify([hash(mid), ...seen].slice(0, 64));
    }
    await speakers.upsert(row);
  });
}
export async function captureNames(g: Group, rows: { id: string; name: string }[]) {
  if (!collecting('activity')) return;
  const { speakers } = await sql();
  for (let i = 0; i < rows.length; i += 200) {
    const part = rows.slice(i, i + 200).filter((r) => r.name && r.name !== r.id && r.id !== g.botId);
    if (!part.length) continue;
    await write(async () => {
      const saved = await speakers.findAll({ where: { id: part.map((x) => hash(directory(g), x.id)) } });
      const map = new Map(saved.map((x) => [String(x.get('userId')), x.get() as Speaker]));
      const updates = part.filter((x) => map.get(x.id)?.name !== x.name).map((x) => changed(g, x.id, x.name, map.get(x.id)));
      if (updates.length) await speakers.bulkCreate(updates, { updateOnDuplicate: ['name', 'history'] });
    });
  }
}
export async function getNicknameHistory(input: Group & { userId: string }) {
  const g = group(input),
    u = input.userId;
  if (!validId(u)) throw Error('请指定成员 ID');
  const row = await (await sql()).speakers.findByPk(hash(directory(g), u));
  return { enabled: !!collecting('activity'), userId: u, items: JSON.parse(String(row?.get('history') || '[]')) as Nick[] };
}
export async function listSpeakers(input: Group & { days?: number; inactive?: boolean; limit?: number; offset?: number }) {
  const g = group(input),
    { days = 7, inactive = false, limit = 20, offset = 0 } = input;
  if (
    !Number.isInteger(days) ||
    days < 1 ||
    days > 3650 ||
    typeof inactive !== 'boolean' ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  )
    throw Error('统计范围无效');
  const cutoff = Date.now() - days * 86400000;
  const { count, rows } = await (
    await sql()
  ).speakers.findAndCountAll({
    where: { directory: directory(g), lastSeen: inactive ? { [Op.gt]: 0, [Op.lt]: cutoff } : { [Op.gte]: cutoff } },
    order: inactive
      ? [
          ['lastSeen', 'ASC'],
          ['id', 'ASC']
        ]
      : [
          ['messages', 'DESC'],
          ['lastSeen', 'DESC'],
          ['id', 'ASC']
        ],
    limit,
    offset
  });
  return {
    enabled: !!collecting('activity'),
    total: count,
    items: rows.map((x) => ({
      userId: String(x.get('userId')),
      name: String(x.get('name') || x.get('userId')),
      messages: Number(x.get('messages')),
      lastSeen: Number(x.get('lastSeen'))
    }))
  };
}
