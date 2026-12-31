import { createHash, randomUUID } from 'node:crypto';
import { Op, fn, col } from 'sequelize';
import type { SocialDestination } from 'alemonjs';
import { sql, write } from '../../infrastructure/sql.js';

type Address = { platform: string; botId: string; scope: 'group' | 'user'; id: string; destination?: SocialDestination };
function digest(...parts: unknown[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
function roomKey({ platform, botId, scope, id, destination }: Address) {
  return digest(platform, botId, scope, id, destination?.scope, destination?.id, destination?.guildId, destination?.topic);
}

const retention = 30 * 86400000;
const mediaTypes = new Map([
  ['image', '图片'], ['audio', '语音'], ['video', '视频'], ['file', '文件'], ['sticker', '表情'], ['animation', '动图']
]);
function mediaItems(event: Record<string, unknown>) {
  const items = Array.isArray(event.MessageMedia) ? event.MessageMedia : [];
  return items.slice(0, 9).map(item => {
    const type = String(item?.Type);
    const label = mediaTypes.get(type) || '附件';
    if (event.IsBot === true && type === 'image' && /^[a-f0-9]{64}\.(png|jpg|jpeg|webp|gif)$/.test(item.Asset)) return { label, asset: item.Asset };
    const url = String(item?.Url ?? '');
    if (['image', 'animation', 'sticker'].includes(type) && url.length <= 2048 && /^https:\/\//i.test(url)) {
      try {
        const parsed = new URL(url);
        if (!parsed.username && !parsed.password && /(^|\.)(qpic\.cn|qlogo\.cn|qq\.com|discordapp\.com|discordapp\.net)$/i.test(parsed.hostname))
          return { label, url: parsed.href };
      } catch {
        // Keep the media label for unavailable platform links.
      }
    }
    return { label };
  });
}

let nextCleanup = 0;
export function recordChat(address: Address, event: Record<string, unknown>) {
  const room = roomKey(address);
  const sender = String(event.UserId ?? '');
  const id = digest(room, sender, event.MessageId || randomUUID());
  const avatar = String(event.UserAvatar || '');
  const body = JSON.stringify({
    sender,
    avatar: avatar.length < 1024 && /^https:\/\/(?:[a-z0-9-]+\.)*(?:qlogo\.cn|qpic\.cn|discordapp\.com|discordapp\.net)\//i.test(avatar) ? avatar : undefined,
    media: mediaItems(event),
    name: String(event.UserName || sender).slice(0, 256),
    text: String(event.MessageText || '').slice(0, 16000),
    mine: event.IsBot === true || sender === address.botId
  });
  return write(async () => {
    const { chatMessages } = await sql();
    const at = Date.now();
    if (at >= nextCleanup) {
      await chatMessages.destroy({ where: { at: { [Op.lt]: at - retention } } });
      nextCleanup = at + 3600000;
    }
    if (event.MessageId && await chatMessages.findByPk(id, { attributes: ['id'] })) return;
    try {
      await chatMessages.create({ id, room, at, body });
    } catch (error) {
      if (!(error instanceof Error && error.name === 'SequelizeUniqueConstraintError')) throw error;
    }
  });
}

function decode(row: import('sequelize').Model) {
  return {
    ...JSON.parse(String(row.get('body'))),
    at: Number(row.get('at')),
    key: row.get('at') + '-' + row.get('id')
  };
}

export async function previews(account: Pick<Address, 'platform' | 'botId'>, contacts: import('../../infrastructure/storage.js').Contact[]) {
  const { chatMessages } = await sql();
  const since = Date.now() - retention;
  const rooms = new Map<string, (typeof contacts)[number]>();
  for (const row of contacts) {
    if (row.scope) rooms.set(roomKey({ ...account, id: row.id, scope: row.scope, destination: row.destination }), row);
  }
  if (!rooms.size) return [];
  // Select the last timestamp per conversation first, then break ties with the same ID order as history.
  const timestamps = await chatMessages.findAll({
    attributes: ['room', [fn('MAX', col('at')), 'latestAt']],
    where: { room: { [Op.in]: [...rooms.keys()] }, at: { [Op.gte]: since } },
    group: ['room']
  });
  if (!timestamps.length) return [];
  const rows = await chatMessages.findAll({
    where: { [Op.or]: timestamps.map(row => ({ room: String(row.get('room')), at: Number(row.get('latestAt')) })) },
    order: [['id', 'DESC']]
  });
  const items = [];
  for (const latest of rows) {
    const id = String(latest.get('room'));
    const row = rooms.get(id);
    if (!row) continue;
    rooms.delete(id);
    const message = decode(latest);
    const text = message.text || message.media?.map((m: {label: string}) => '[' + m.label + ']').join('') || '[非文本消息]';
    items.push({
      id: row.id, scope: row.scope, destination: row.destination,
      preview: { key: message.key, at: message.at, mine: message.mine, text: ((message.mine ? '我' : message.name) + '：' + text).slice(0, 120) }
    });
  }
  return items;
}

export async function history(address: Address, before: string, query = '', sender = '', around = '', direction = '', category = '') {
  const { chatMessages } = await sql();
  const room = roomKey(address);
  const since = Date.now() - retention;
  const needle = query.toLowerCase();
  const matches = [];
  let cursor = before;
  if (around && !before) {
    const [time,id] = around.split('-');
    const at = Number(time);
    const newer = await chatMessages.findAll({
      attributes: ['at','id'],
      where: {room, [Op.or]: [{at:{[Op.gt]:at}}, {at,id:{[Op.gt]:id}}]},
      order: [['at','ASC'],['id','ASC']],
      limit: 21
    });
    if (newer.length === 21) cursor = newer[20].get('at') + '-' + newer[20].get('id');
  }
  // Bound work for sparse searches. The cursor also advances over non-matching messages.
  for (let batch = 0; batch < 6; batch++) {
    const [time, id] = cursor.split('-');
    const rows = await chatMessages.findAll({
      where: {
        room,
        at: { [Op.gte]: since },
        ...(cursor ? { [Op.or]: [{ at: { [Op.lt]: Number(time) } }, { at: Number(time), id: { [Op.lt]: id } }] } : {})
      },
      order: [['at', 'DESC'], ['id', 'DESC']],
      limit: 51
    });
    let scanned = 0;
    for (const row of rows.slice(0, 50)) {
      scanned++;
      const message = decode(row);
      cursor = message.key;
      if (direction && message.mine !== (direction==='mine')) continue;
      if (category) {
        const has=(...types:string[])=>message.media?.some((item:{label:string})=>types.includes(item.label));
        if (category==='图片/视频' && !has('图片','视频','动图')) continue;
        if (category==='表情' && !has('表情','动图') && !/\p{Extended_Pictographic}/u.test(message.text)) continue;
        if (category==='链接' && !/https?:\/\//i.test(message.text)) continue;
        if ((category==='文件'||category==='语音') && !has(category)) continue;
      }
      if (sender && message.sender !== sender) continue;
      if (needle && ![message.text, message.name, message.sender].some(value => String(value).toLowerCase().includes(needle))) continue;
      matches.push(message);
      if (matches.length === 50) break;
    }
    const more = rows.length > scanned;
    if (!more || matches.length === 50 || batch === 5) return { more, cursor, items: matches.reverse() };
  }
  return { more: false, cursor, items: matches.reverse() };
}
