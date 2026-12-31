import { listCommunityMembers } from './community.js';
import { getGroupInfo } from './details.js';
import { support } from './support.js';
import { useMember, useGuild, ResultCode } from 'alemonjs';
import { validId, hash } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { available, refreshGroup } from '../contacts/worker.js';
import { base } from './records.js';
import { context, groupPlatform } from './platform.js';
import { settings, group, directory, update, type Group } from './rules.js';
import { exempt, ordinaryMember } from './guard.js';

export async function checkGroupPermission(input: Group & { userId: string }) {
  const g = group(input),
    { userId } = input;
  if (!validId(userId)) throw Error('成员 ID 无效');
  const { rules } = settings(g);
  let role = 'unknown';
  if (userId !== g.botId && available(g)) {
    try {
      const p = support(g.platform);
      if (p.room && !p.memberInfo) {
        if (rules.admins.includes(userId) && (await listCommunityMembers(g)).items.some((x) => x.id === userId)) role = 'member';
      } else {
        const info = await groupPlatform.info(g, userId);
        if (!support(g.platform).managed && g.platform !== 'telegram' && !info.protected) {
          role = 'member';
          const guild = await getGroupInfo(g).catch(() => undefined);
          if (guild?.ownerId === userId) role = 'owner';
        } else if (info.master) role = 'owner';
        else if (!info.protected) {
          if (['owner', '群主'].includes(info.role)) role = 'owner';
          else if (['admin', '管理员'].includes(info.role)) role = 'admin';
          else if (['member', 'normal', 'ordinary', '成员'].includes(info.role)) role = 'member';
        }
      }
    } catch {}
  }
  const delegated = rules.admins.includes(userId);
  return {
    role,
    delegated,
    canManage: role === 'owner' || role === 'admin' || (role === 'member' && delegated),
    canGrant: role === 'owner'
  };
}
export function getGroupAccess(input: Group) {
  const { revision, rules } = settings(group(input));
  return { revision, admins: [...rules.admins], blacklist: [...rules.blacklist], chat: rules.chat };
}
export async function setGroupAccess(
  input: Group & { list: 'admins' | 'blacklist'; userId: string; enabled: boolean; revision: number; confirm: boolean },
  caller: string,
  authorize: () => void = () => {}
) {
  const g = group(input),
    { list, userId, enabled } = input;
  if (!['admins', 'blacklist'].includes(list) || !validId(userId) || typeof enabled !== 'boolean') throw Error('无效名单参数');
  const ids = new Set(settings(g).rules[list]);
  if (enabled) ids.add(userId);
  else ids.delete(userId);
  await update({ ...g, revision: input.revision, patch: { [list]: [...ids] }, confirm: input.confirm }, caller, authorize);
  return getGroupAccess(g);
}
function official(g: Group) {
  if (g.platform !== 'qq-bot' || !available(g)) throw Error('需要在线的 QQ 官方普通群');
  return useMember(context(g))[0];
}
export async function listPlatformBlacklist(input: Group & { after?: string }) {
  const g = group(input);
  const result = await official(g).blacklist({ guildId: g.groupId, pagination: { Limit: 20, After: input.after || '0' } });
  if (result.code !== ResultCode.Ok || !Array.isArray(result.data?.Items)) throw Error('平台黑名单不可用');
  const items = result.data.Items.map((x) => ({ userId: x.userId, name: x.userName || x.userId, bannedAt: x.bannedAt || '' }));
  return { items, next: result.data.HasMore === false ? '' : result.data.NextCursor || (items.length === 20 ? items.at(-1)!.userId : '') };
}
export async function platformAction(
  input: Group & {
    action: 'ban' | 'unban' | 'muteAll' | 'unmuteAll' | 'rename' | 'card' | 'title' | 'grantAdmin' | 'revokeAdmin';
    value?: string;
    userId?: string;
    requestId: string;
    confirm: boolean;
  },
  caller: string,
  authorize: () => void = () => {}
) {
  const g = group(input),
    { action, requestId, confirm } = input;
  const v12Rename = action === 'rename' && support(g.platform).v12;
  const all = action === 'muteAll' || action === 'unmuteAll',
    userId = all || action === 'rename' ? g.groupId : input.userId;
  if (
    !available(g) ||
    (!support(g.platform).managed && !v12Rename) ||
    !validId(userId) ||
    !validId(requestId) ||
    confirm !== true ||
    (!all && !['ban', 'unban', 'rename', 'card', 'title', 'grantAdmin', 'revokeAdmin'].includes(action))
  )
    throw Error('操作参数无效或账号不可用');
  const edit = !all && action !== 'ban' && action !== 'unban';
  const value = typeof input.value === 'string' ? input.value.trim() : '';
  if (v12Rename) {
    if (!value || value.length > 128 || /[\x00-\x1f]/.test(value) || !(await useGuild(context(g))[0].capabilities()).rename)
      throw Error('群名无效或平台未声明改名能力');
  } else if (edit) {
    if (!support(g.platform).extended) throw Error('平台不支持此修改');
    if (![g.groupId, g.botId, userId].every((id) => /^[1-9][0-9]*$/.test(id) && Number.isSafeInteger(Number(id))))
      throw Error('需要有效的数字 ID');
    if (
      ['rename', 'card', 'title'].includes(action) &&
      (typeof input.value !== 'string' || value.length > 128 || /[\x00-\x1f]/.test(value) || (action === 'rename' && !value))
    )
      throw Error('修改内容无效');
    const bot = (await groupPlatform.info(g, g.botId)).role;
    const owner = ['owner', '群主'].includes(bot);
    if (!owner && (!['admin', '管理员'].includes(bot) || !['rename', 'card'].includes(action))) throw Error('机器人权限不足或无法核实');
    if (action !== 'rename') {
      if (userId === g.botId) throw Error('不可修改机器人自身');
      const role = await groupPlatform.role(g, userId);
      const admin = ['admin', '管理员'].includes(role);
      const member = ordinaryMember(role);
      if (action === 'revokeAdmin' ? !admin : !member && !(admin && owner && ['card', 'title'].includes(action)))
        throw Error('目标成员身份不符');
    }
  }
  if (!all && !edit && g.platform !== 'qq-bot') throw Error('平台黑名单仅支持 QQ 官方普通群');
  if (
    action === 'ban' &&
    (exempt(g, userId) || !ordinaryMember(await groupPlatform.role(g, userId)) || exempt(g, userId))
  )
    throw Error('仅可拉黑已核实的普通成员');
  const { logs } = await sql(),
    id = hash(directory(g), caller, 'platform', requestId);
  await write(async () => {
    if (await logs.findByPk(id)) throw Error('请求已提交，请核对处置记录');
    authorize();
    await logs.create({ ...base(g, id, userId, userId, action), action, actor: caller, state: 'processing', seconds: 0 });
  });
  let state = 'skipped';
  try {
    authorize();
    if (!available(g) || ((action === 'ban' || (edit && action !== 'rename')) && exempt(g, userId))) state = 'skipped';
    else {
      const guildId = g.groupId;
      const [member] = useMember(context(g));
      state = 'unconfirmed';
      const r =
        action === 'rename'
          ? await useGuild(context(g))[0].update({ guildId, name: value })
          : action === 'card'
          ? await member.card({ guildId, userId, card: value })
          : action === 'title'
          ? await member.title({ guildId, userId, title: value })
          : action === 'grantAdmin' || action === 'revokeAdmin'
          ? await member.admin({ guildId, userId, enable: action === 'grantAdmin' })
          : all
          ? await useGuild(context(g))[0].mute({ guildId: g.groupId, enable: action === 'muteAll' })
          : action === 'ban'
          ? await official(g).ban({ userId, guildId: g.groupId })
          : await official(g).unban({ userId, guildId: g.groupId });
      const d = r.data as any;
      if (r.code === ResultCode.Ok && d !== false && !d?.failedBlacklistIds?.length && !d?.failedUserIds?.length) state = 'confirmed';
      if (action === 'ban' || edit) refreshGroup(g, g.groupId);
    }
  } catch {
  } finally {
    await write(() => logs.update({ state, updatedAt: Date.now() }, { where: { id } }));
  }
  return { id, state };
}
export async function getGroupMuteState(input: Group) {
  const g = group(input);
  if (!available(g)) throw Error('机器人未就绪');
  const profile = support(g.platform);
  if (!profile.managed) throw Error('平台不支持禁言查询');
  const r = await useGuild(context(g))[0].muteState({ guildId: g.groupId });
  if (r.code !== ResultCode.Ok || !Array.isArray(r.data?.members)) throw Error('平台不支持读取禁言状态或未授权');
  return {
    mode: r.data.global?.mode || 'unknown',
    members: r.data.members.map((m) => ({ userId: m.userId, name: m.userName || m.userId, expiresAt: String(m.expiresAt || '') }))
  };
}
