import { fallbackContacts } from '../../infrastructure/social-contacts.js';
import { serverContext, verifyServerTarget } from '../groups/server-target.js';
import { exempt, ordinaryMember } from '../groups/guard.js';
import { routable, liveRoute, ambiguous } from '../../infrastructure/routing.js';
import {
  contactRows,
  socialCapabilities,
  useSocial,
  useGuildDirectory,
  useGuild,
  useChannel,
  useMember,
  useMedia,
  useMe,
  ResultCode
} from 'alemonjs';
import { check, ConsoleError, home, connectionSnapshot, estimateMaterials } from 'alemonjs/panel';
import { decideRequest, listSocialRequests, requestAccounts } from './social-requests.js';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export { observeRequest } from './social-requests.js';

export async function social(input: Record<string, any>, authorize: () => void = () => {}, actor = 'service') {
  const { op, bot, group = '', user = '', value } = input;
  const refresh = input.refresh === true || (op === 'mediaInfo' && ambiguous(input.platform)) || !['bots', 'requests', 'mediaInfo'].includes(op);
  // Only expose social routing fields, independent of framework diagnostics.
  const bots = (await connectionSnapshot(refresh)).map(({ Platform, BotId, key, state, seen, canReconnect, canRouteByBotId }) => ({
    Platform, BotId, key, state, seen, canReconnect, canRouteByBotId
  }));
  authorize();
  if (op === 'bots' && input.profile === true) {
    const b = bots.find(row => row.key === bot);
    if (!b || !routable(bots, b.Platform, b.BotId)) return [];
    const [me] = useMe({ Platform: b.Platform, BotId: String(b.BotId) });
    const { data } = await me.info();
    authorize();
    const avatar = String(data?.UserAvatar || '').trim()
      .replace(/^http:\/\/((?:[a-z0-9-]+\.)*(?:qlogo\.cn|qpic\.cn|qq\.com))\//i, 'https://$1/')
      .replace(/^\/\//, 'https://');
    return [{ ...b, name: data?.UserName, avatar: /^https:\/\//i.test(avatar) ? avatar : '' }];
  }
  if (op === 'bots') return bots.map(b => {
    const blocked = liveRoute(b) && !routable(bots, b.Platform, b.BotId);
    const features = socialCapabilities(b.Platform).features;
    return { ...b, routingBlocked: blocked, requiresMemberRole: features.includes('admin'), features: blocked ? features.filter(key => key === 'requests') : features };
  });
  if (op === 'mediaInfo') {
    const { platform, uploads } = input;
    check(typeof platform === 'string' && Number.isSafeInteger(uploads) && uploads >= 0 && uploads <= 48, '无效的图片预判参数');
    const accounts = bots
      .filter((b) => b.Platform === platform && routable(bots, b.Platform, b.BotId))
      .map((b) => ({ key: b.key, id: b.BotId }));
    const selected = bot ? accounts.find((b) => b.key === bot) : accounts.length === 1 ? accounts[0] : undefined;
    if (!selected) return { accounts };
    const media = useMedia({ Platform: platform, BotId: selected.id })[0];
    const caps = await media.capabilities();
    const spec = caps.data?.usages?.markdown;
    if (!spec) return { accounts, bot: selected.key };
    authorize();
    const quota =
      uploads && spec.list && spec.available !== false ? await media.quota({ usage: 'markdown', snapshot: caps.data! }) : undefined;
    return {
      accounts,
      bot: selected.key,
      available: spec.available,
      estimated: estimateMaterials(uploads, spec),
      quota: quota?.code === ResultCode.Ok ? quota.data : undefined
    };
  }
  let account = bots.find((b) => b.key === bot);
  if (!account && op === 'requests') {
    const stored = (await requestAccounts()).find((a) => JSON.stringify([a.platform, a.botId]) === bot);
    if (stored) account = { Platform: stored.platform, BotId: stored.botId, key: bot, state: 'offline', seen: 0, canReconnect: false, canRouteByBotId: false };
  }
  check(account && socialCapabilities(account.Platform).features.includes(op), '当前账号不支持此操作');
  if (op === 'requests') {
    const result = await listSocialRequests({
      platform: account.Platform,
      botId: String(account.BotId),
      history: input.history,
      limit: 200,
      offset: input.offset
    });
    authorize();
    return result.items.map((r) => ({
      id: r.id,
      state: r.state,
      requestKind: r.kind,
      time: r.time,
      name: r.kind === 'friend' ? '好友申请' : '群邀请',
      note: [
        r.userId,
        r.groupId,
        new Date(r.time).toLocaleString(),
        { pending: '', processing: '处理中', accepted: '已同意', rejected: '已拒绝', unconfirmed: '结果未确认，请在平台核对' }[r.state]
      ]
        .filter(Boolean)
        .join(' · ')
    }));
  }
  const { Platform, BotId } = account;
  check(liveRoute(account), '机器人已离线');
  check(routable(bots, Platform, BotId), '该适配器存在多个账号，无法确认操作目标');
  const event = { Platform, BotId };
  const api = useSocial(event)[0];

  check(typeof group === 'string' && typeof user === 'string' && group.length <= 256 && user.length <= 256, '无效操作对象');
  const target = (v: unknown) => typeof v === 'string' && v.trim() && v.length <= 256;

  if (!['friends', 'groups', 'sendUser', 'deleteFriend', 'decide'].includes(op)) {
    check(target(group), '缺少群 ID');
  }
  if (['sendUser', 'deleteFriend', 'mute', 'kick', 'admin', 'card'].includes(op)) {
    check(target(user), '缺少用户 ID');
  }
  if (op === 'channels') {
    const result = await useGuildDirectory({ ...event, GuildId: group })[0].channels();
    check(result.code === ResultCode.Ok && result.data, '无法读取频道', 502);
    return result.data.items.filter((c) => c.text);
  }

  if (op === 'friends' || op === 'groups') return (await api.directory(op, authorize)).rows;
  const g = { platform: Platform, botId: String(BotId), groupId: group };
  const server = ['discord', 'kook', 'qq-bot'].includes(Platform);
  const context = server ? serverContext(g) : { ...event, GuildId: group, ChannelId: group };
  const member = useMember(context)[0];
  if (op === 'members') {
    if (input.after !== undefined) check(target(input.after), '无效游标');
    const r = await member.list({ pagination: input.after ? { After: input.after, Limit: 100 } : undefined });
    check(r.code === ResultCode.Ok && r.data, '成员列表读取失败', 502);
    return contactRows(r.data, 'members');
  }
  check(input.confirm === true, '请确认操作');
  if (['kick', 'mute', 'admin', 'card'].includes(op)) {
    check(!exempt(g, user), '目标为受保护成员', 403);
    if (server) await verifyServerTarget(g, user, authorize);
    else if (['onebot', 'milky', 'icqq'].includes(Platform)) {
      const result = await member.profile({ guildId: group, userId: user });
      authorize();
      const identity = result.data;
      check(result.code === ResultCode.Ok && identity, '无法核对目标成员身份', 409);
      const demote = op === 'admin' && value === false;
      const allowed = demote ? ['admin', 'administrator', '管理员'].includes(identity.role) : ordinaryMember(identity.role);
      check(allowed && !identity.isBot && !identity.isMaster && !exempt(g, user), '成员身份不符或受保护', 403);
    }
  }
  const guild = useGuild(context)[0];
  function operation() {
    switch (op) {
      case 'deleteFriend':
        return api.deleteFriend(user);
      case 'rename':
        check(target(value), '请填写名称');
        return ['feishu', 'slack', 'matrix', 'mattermost'].includes(Platform)
          ? useChannel(context)[0].update({ channelId: group, name: value })
          : guild.update({ name: value });
      case 'card':
        check(target(value), '请填写名称');
        return member.card({ userId: user, card: value });
      case 'leave':
        return guild.leave({ isDismiss: false });
      case 'kick':
        return member.kick({ userId: user });
      case 'mute':
        check(Number.isInteger(value) && value >= 0 && value <= 2592000, '禁言时长无效');
        return member.mute({ userId: user, duration: value });
      case 'admin':
        check(typeof value === 'boolean', '无效管理权限');
        return member.admin({ userId: user, enable: value });
      default:
        throw new ConsoleError('不支持的操作');
    }
  }
  const audit = (status: string) => {
    mkdirSync(home(), { recursive: true, mode: 0o700 });
    appendFileSync(
      join(home(), 'audit.jsonl'),
      JSON.stringify({ time: Date.now(), action: op, Platform, BotId, group, user, status, actor }) + '\n',
      { mode: 0o600 }
    );
  };
  authorize();
  audit('start');
  try {
    if (op === 'decide') {
      const receipt = await decideRequest(
        { platform: Platform, botId: String(BotId), id: input.id, approve: value, confirm: input.confirm },
        authorize,
        actor
      );
      audit('ok');
      return receipt;
    }
    const started = Date.now();
    const result = await operation();
    check(result.code === ResultCode.Ok && result.data !== false, '平台未确认成功，请检查机器人权限、连接和适配器支持情况', 502);
    // A local cache error cannot undo a confirmed platform operation.
    try {
      if (op === 'deleteFriend') fallbackContacts?.recordRemoval(g, { scope: 'user', id: user }, started);
      if (op === 'leave') fallbackContacts?.recordRemoval(g, { scope: 'group', id: group }, started);
    } catch {
      console.warn('[alemonjs-console] 联系人移除状态写入失败');
    }
  } catch (error) {
    audit('failed');
    throw error;
  }
  audit('ok');
  return [];
}
