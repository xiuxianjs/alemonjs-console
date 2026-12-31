import { useGuildDirectory, ResultCode, useRole, useChannel, useGuild, useMessage, useMember } from 'alemonjs';
import { group, directory, settings, type Group } from './rules.js';
import { context, groupPlatform } from './platform.js';
import { verifyServerTarget } from './server-target.js';
import { support } from './support.js';
import { available, refreshGroup } from '../contacts/worker.js';
import { validId, hash } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { base } from './records.js';

function data<T>(r: { code: number; data: T | null }) {
  if (r.code !== ResultCode.Ok || !r.data) throw Error('平台未返回可用列表');
  return r.data;
}
function directoryHook(input: Group, kind: 'guild' | 'room' | 'memberSearch') {
  const g = group(input);
  if (!available(g) || !support(g.platform)[kind]) throw Error('账号离线或平台不支持');
  return useGuildDirectory(context(g))[0];
}
export async function listGroupChannels(input: Group) {
  return data(await directoryHook(input, 'guild').channels());
}
export async function listGroupRoles(input: Group) {
  return data(await directoryHook(input, 'guild').roles());
}
export async function listCommunityMembers(input: Group) {
  return data(await directoryHook(input, 'room').members({ limit: 100 }));
}
export async function searchGroupMembers(input: Group & { keyword: string }) {
  const keyword = typeof input.keyword === 'string' ? input.keyword.trim() : '';
  if (!keyword || keyword.length > 80) throw Error('关键词无效');
  return data(await directoryHook(input, 'memberSearch').members({ keyword, limit: 50 }));
}
export const communityActions = [
  'muteAll',
  'unmuteAll',
  'promote',
  'demote',
  'adminTitle',
  'rename',
  'card',
  'kick',
  'ban',
  'unban',
  'timeout',
  'clearTimeout',
  'voiceMute',
  'voiceUnmute',
  'createRole',
  'renameRole',
  'deleteRole',
  'assignRole',
  'removeRole',
  'createChannel',
  'renameChannel',
  'deleteChannel',
  'pin',
  'unpin',
  'deleteMessage'
] as const;
type Action = (typeof communityActions)[number];
export type CommunityCommand = Group & {
  action: Action;
  requestId: string;
  confirm: boolean;
  userId?: string;
  resourceId?: string;
  messageId?: string;
  value?: string;
  seconds?: number;
};
export async function communityAction(input: CommunityCommand, caller: string, authorize: () => void = () => {}) {
  const g = group(input),
    p = support(g.platform);
  const { action: a, userId = '', resourceId = '', requestId, seconds = 0 } = input;
  const value = input.value?.trim() ?? '';
  const tgAdmin = ['promote', 'demote', 'adminTitle'].includes(a);
  const roomAction =
    (p.rename && a === 'rename') ||
    (p.kick && a === 'kick') ||
    (p.ban && ['ban', 'unban'].includes(a)) ||
    (p.pins && ['pin', 'unpin'].includes(a)) ||
    (p.deleteMessage && a === 'deleteMessage') ||
    (p.telegram && (tgAdmin || ['timeout', 'clearTimeout', 'muteAll', 'unmuteAll'].includes(a)));
  if (p.telegram && (!/^-\d+$/.test(g.groupId) || (a === 'timeout' && seconds < 60)))
    throw Error('请确认 Telegram 群 ID，限时禁言至少 60 秒');
  if (p.guild && [g.groupId, userId, resourceId, input.messageId].some((x) => x && !/^[a-zA-Z0-9_-]+$/.test(x)))
    throw Error('无效的服务器、成员、消息或资源 ID');
  if (p.telegram && userId && !/^[1-9]\d{0,15}$/.test(userId)) throw Error('Telegram 用户 ID 无效');
  if ((tgAdmin || ['muteAll', 'unmuteAll'].includes(a)) && !p.telegram) throw Error('仅适用于 Telegram 管理员');
  if (
    !available(g) ||
    input.confirm !== true ||
    !validId(requestId) ||
    !communityActions.includes(a) ||
    !(roomAction || p.guild || (p.douyin && a === 'rename'))
  )
    throw Error('平台不支持或操作未确认');
  if (['muteAll', 'unmuteAll'].includes(a) && !(await useGuild(context(g))[0].capabilities()).muteAll)
    throw Error('请升级 Telegram 适配器');
  if (
    (['timeout', 'clearTimeout', 'rename'].includes(a) && g.platform === 'kook') ||
    (['voiceMute', 'voiceUnmute'].includes(a) && g.platform !== 'kook')
  )
    throw Error('操作与平台不匹配');
  if (a === 'timeout' && (!Number.isInteger(seconds) || seconds < 1 || seconds > 2419200)) throw Error('禁言时长须为 1 至 2419200 秒');
  if (
    ['adminTitle', 'rename', 'card', 'createRole', 'renameRole', 'createChannel', 'renameChannel'].includes(a) &&
    (typeof input.value !== 'string' || (!value && a !== 'card') || value.length > 100 || /[\x00-\x1f]/.test(value))
  )
    throw Error('名称无效');
  const member =
    tgAdmin ||
    ['card', 'kick', 'ban', 'unban', 'timeout', 'clearTimeout', 'voiceMute', 'voiceUnmute', 'assignRole', 'removeRole'].includes(a);
  const role = a.endsWith('Role') && a !== 'createRole';
  const message = ['pin', 'unpin', 'deleteMessage'].includes(a);
  if (
    message &&
    (!validId(input.messageId) || (!p.room && g.platform !== 'discord') || (p.telegram && !/^[1-9]\d{0,14}$/.test(input.messageId)))
  )
    throw Error('无效的频道消息 ID');
  const channel = (message && !p.room) || ['renameChannel', 'deleteChannel'].includes(a);
  if (role && !(await listGroupRoles(g)).items.some((x) => x.id === resourceId && !x.locked)) throw Error('身份组不存在或受保护');
  if (channel) {
    if (!(await listGroupChannels(g)).items.some((x) => x.id === resourceId && x.text)) throw Error('仅允许修改本服务器的文字频道');
    if (a === 'deleteChannel' && settings(g).rules.channelId === resourceId) throw Error('请先更换通知频道');
  }
  const verifyMember = async () => {
    if (!member) return;
    if (!validId(userId) || userId === g.botId) throw Error('成员 ID 无效或目标是机器人自身');
    if (a === 'unban') return;
    authorize();
    if (!p.room) return verifyServerTarget(g, userId, authorize);
    const r = settings(g).rules;
    if (r.exempt.includes(userId) || r.admins.includes(userId)) throw Error('受保护的成员');
    if (p.telegram) {
      const target = await groupPlatform.info(g, userId);
      if (
        target.protected ||
        (['adminTitle', 'demote'].includes(a) ? target.role !== 'admin' : !['member', 'restricted'].includes(target.role))
      )
        throw Error('成员身份不符');
    } else if (!(await listCommunityMembers(g)).items.some((x) => x.id === userId)) throw Error('当前成员列表中无法核实此人');
  };
  await verifyMember();
  const id = hash(directory(g), caller, 'community', requestId),
    { logs } = await sql();
  const target = member ? userId : role || channel ? resourceId : g.groupId;
  await write(async () => {
    if (await logs.findByPk(id)) throw Error('操作已提交，请检查处置记录');
    authorize();
    await logs.create({
      ...base(g, id, target, target, [a, resourceId, input.messageId, value].filter(Boolean).join(' ')),
      action: a,
      actor: caller,
      state: 'processing',
      seconds: a === 'timeout' ? seconds : 0
    });
  });
  const guildId = g.groupId,
    ctx = context(g),
    who = { guildId, userId };
  const perform = () => {
    const [m] = useMember(ctx),
      [r] = useRole(ctx),
      [c] = useChannel(ctx);
    const [msg] = useMessage({ ...ctx, ChannelId: p.room ? g.groupId : resourceId });
    switch (a) {
      case 'pin':
        return msg.pin({ messageId: input.messageId });
      case 'unpin':
        return msg.unpin({ messageId: input.messageId });
      case 'deleteMessage':
        return msg.delete({ messageId: input.messageId! });
      case 'promote':
      case 'demote':
        return m.admin({ ...who, enable: a === 'promote' });
      case 'adminTitle':
        return m.title({ ...who, title: value });
      case 'rename':
        if (p.room && !p.telegram) return c.update({ channelId: g.groupId, name: value });
        return useGuild(ctx)[0].update({ guildId, name: value });
      case 'card':
        return m.card({ ...who, card: value });
      case 'kick':
        return m.kick(who);
      case 'ban':
        return m.ban(who);
      case 'unban':
        return m.unban(who);
      case 'timeout':
      case 'clearTimeout':
        return m.mute({ ...who, duration: a === 'timeout' ? seconds : 0 });
      case 'muteAll':
      case 'unmuteAll':
        return useGuild(ctx)[0].mute({ guildId, enable: a === 'muteAll' });
      case 'voiceMute':
      case 'voiceUnmute':
        return m.voiceMute({ ...who, enable: a === 'voiceMute' });
      case 'createRole':
        return r.create({ guildId, name: value });
      case 'renameRole':
        return r.update({ guildId, roleId: resourceId, name: value });
      case 'deleteRole':
        return r.delete({ guildId, roleId: resourceId });
      case 'assignRole':
        return r.assign({ ...who, roleId: resourceId });
      case 'removeRole':
        return r.remove({ ...who, roleId: resourceId });
      case 'createChannel':
        return c.createText({ guildId, name: value });
      case 'renameChannel':
        return c.update({ channelId: resourceId, name: value });
      case 'deleteChannel':
        return c.delete({ channelId: resourceId });
    }
  };
  let state = 'skipped';
  try {
    authorize();
    if (a === 'deleteChannel' && settings(g).rules.channelId === resourceId) return { id, state };
    if (role && !(await listGroupRoles(g)).items.some(x => x.id === resourceId && !x.locked)) return { id, state };
    if (channel && !(await listGroupChannels(g)).items.some(x => x.id === resourceId && x.text)) return { id, state };
    // SQL 认领期间，目标可能已离群、升为管理员或被列入保护名单。
    await verifyMember();
    authorize();
    const rules = settings(g).rules;
    if (a === 'deleteChannel' && rules.channelId === resourceId) return { id, state };
    if (available(g) && !(member && a !== 'unban' && (rules.admins.includes(userId) || rules.exempt.includes(userId)))) {
      state = 'unconfirmed';
      const result = await perform();
      const data = result.data as any;
      if (
        result.code === ResultCode.Ok &&
        data !== false &&
        !(p.telegram && a === 'rename' && (!Array.isArray(data) || data[0] !== true)) &&
        !data?.code &&
        !data?.error
      ) {
        state = 'confirmed';
        if (member && !p.room) refreshGroup(g, g.groupId);
      }
    }
  } catch {
  } finally {
    await write(() => logs.update({ state, updatedAt: Date.now() }, { where: { id } }));
  }
  return { id, state };
}
