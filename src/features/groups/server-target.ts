import { ResultCode, useGuildDirectory, useMember } from 'alemonjs';
import { check } from 'alemonjs/panel';
import { settings, type Group } from './rules.js';

export function serverContext(g: Group) {
  return { Platform: g.platform, BotId: g.botId, GuildId: g.groupId, SpaceId: 'GUILD:' + g.groupId };
}

// Guild IDs and QQ ordinary group IDs may overlap. Keep this check in guild scope throughout.
export async function verifyServerTarget(g: Group, userId: string, authorize: () => void) {
  const allowed = () => {
    authorize();
    const { rules } = settings(g);
    check(userId !== g.botId && !rules.exempt.includes(userId) && !rules.admins.includes(userId), '目标为受保护成员', 403);
  };
  check([g.groupId, userId].every(id => /^[a-zA-Z0-9_-]+$/.test(id)), '服务器或成员 ID 无效');
  allowed();
  const ctx = serverContext(g);
  const guild = await useGuildDirectory(ctx)[0].info();
  allowed();
  check(guild.code === ResultCode.Ok && guild.data?.ownerId, '无法核实服务器所有者', 409);
  check(guild.data.ownerId !== userId, '不可操作服务器所有者', 403);
  const member = await useMember(ctx)[0].profile({ guildId: g.groupId, userId });
  allowed();
  check(member.code === ResultCode.Ok && member.data, '无法核对服务器成员身份', 409);
  check(!member.data.isBot && !member.data.isMaster && !['admin', 'administrator', 'owner', '群主', '管理员'].includes(member.data.role),
    '目标为受保护成员', 403);
}
