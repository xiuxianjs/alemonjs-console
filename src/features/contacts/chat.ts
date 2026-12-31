import { createHash, randomUUID } from 'node:crypto';
import { Op } from 'sequelize';
import type { SocialDestination } from 'alemonjs';
import { sql, write } from '../../infrastructure/sql.js';

type Address = { platform: string; botId: string; scope: 'group' | 'user'; id: string; destination?: SocialDestination };
function digest(...parts: unknown[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
function roomKey({ platform, botId, scope, id, destination }: Address) {
  return digest(platform, botId, scope, id, destination?.scope, destination?.id, destination?.guildId, destination?.topic);
}

let nextCleanup = 0;
export function recordChat(address: Address, event: Record<string, unknown>) {
  const room = roomKey(address);
  const sender = String(event.UserId ?? '');
  const id = digest(room, sender, event.MessageId || randomUUID());
  const at = Date.now();
  const body = JSON.stringify({
    sender,
    name: String(event.UserName || sender).slice(0, 256),
    text: String(event.MessageText || '').slice(0, 16000),
    mine: event.IsBot === true || sender === address.botId
  });
  return write(async () => {
    const { chatMessages } = await sql();
    if (at >= nextCleanup) {
      await chatMessages.destroy({ where: { at: { [Op.lt]: at - 30 * 86400000 } } });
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

export async function history(address: Address, before: string) {
  const { chatMessages } = await sql();
  const [time, id] = before.split('-');
  const rows = await chatMessages.findAll({
    where: {
      room: roomKey(address),
      at: { [Op.gte]: Date.now() - 30 * 86400000 },
      ...(before ? { [Op.or]: [{ at: { [Op.lt]: Number(time) } }, { at: Number(time), id: { [Op.lt]: id } }] } : {})
    },
    order: [['at', 'DESC'], ['id', 'DESC']],
    limit: 51
  });
  return {
    more: rows.length > 50,
    items: rows.slice(0, 50).reverse().map(row => ({
      ...JSON.parse(String(row.get('body'))),
      at: Number(row.get('at')),
      key: row.get('at') + '-' + row.get('id')
    }))
  };
}
