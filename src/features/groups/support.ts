import { guildCapabilities } from 'alemonjs';
import { sql } from '../../infrastructure/sql.js';
import { key, type Account } from '../../infrastructure/storage.js';
export function support(...args: Parameters<typeof guildCapabilities>) {
  const platform = args[0],
    c = guildCapabilities(...args);
  return {
    ...c,
    room: c.scoped,
    guild: c.channels,
    telegram: platform === 'telegram',
    douyin: platform === 'douyin',
    official: c.approvalHistory,
    extended: c.muteState === 'derived',
    managed: c.muteState !== 'none',
    kick: c.scoped && c.kick,
    rename: c.scoped && c.rename,
    ban: c.scoped && c.ban,
    pins: c.scoped && c.pins,
    memberInfo: c.scoped && c.memberInfo,
    groupInfo: c.scoped && c.groupInfo,
    deleteMessage: c.scoped && c.deleteMessage
  };
}
// QQ guild.list enumerates channels. Ordinary groups come from group events.
export async function isChannel(g: Account & { groupId: string }) {
  if (g.platform !== 'qq-bot') return false;
  const { entries } = await sql();
  return !!(await entries.findOne({ where: { directory: key(g, 'groups'), id: g.groupId }, attributes: ['id'] }));
}
