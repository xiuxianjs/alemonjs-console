import {
  contactRows,
  socialCapabilities,
  useSocial,
  useGuildDirectory,
  useGuild,
  useChannel,
  useMember,
  useMedia,
  useRequest,
  ResultCode
} from 'alemonjs';
import { check, ConsoleError, home, connectionSnapshot, estimateMaterials } from 'alemonjs/panel';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const requests = new Map<
  string,
  { bot: string; kind: string; flag: string; user: string; group: string; subType: string; time: number; filtered: boolean }
>();

export function observeRequest(event: Record<string, any>) {
  if (!['private.friend.add', 'private.guild.add'].includes(event.name)) return;
  if (!event.Platform || !event.BotId || !socialCapabilities(event.Platform).features.includes('requests')) return;
  const bot = JSON.stringify([String(event.Platform), String(event.BotId)]);
  const raw = event['value'];
  const tag = String(event['tag'] || '');

  if (event.Platform === 'onebot' && !raw?.flag && !tag.startsWith('REQUEST_')) {
    return;
  }
  if (tag === 'milky.group_invitation') {
    return;
  }
  const flag = String(raw?.flag || event['MessageId'] || '');

  if (!flag || [...requests.values()].some((x) => x.bot === bot && x.kind === event.name && x.flag === flag)) {
    return;
  }
  if (requests.size >= 200) {
    requests.delete(requests.keys().next().value!);
  }
  requests.set(randomUUID(), {
    bot,
    kind: event.name,
    flag,
    user: String(event['UserId'] ?? ''),
    group: String(raw?.data?.group_id ?? raw?.group_id ?? event['GuildId'] ?? ''),
    subType: raw?.sub_type === 'invite' || tag.includes('invited') ? 'invite' : 'add',
    time: Date.now(),
    filtered: !!raw?.data?.is_filtered
  });
}

export function clearRequests() {
  requests.clear();
}

export async function social(input: Record<string, any>, authorize: () => void = () => {}, actor = 'service') {
  const { op, bot, group = '', user = '', value } = input;
  const bots = await connectionSnapshot(input.refresh === true && (op === 'bots' || op === 'mediaInfo'));
  authorize();
  if (op === 'bots') return bots.map((b) => ({ ...b, features: socialCapabilities(b.Platform).features }));
  if (op === 'mediaInfo') {
    const { platform, uploads } = input;
    check(typeof platform === 'string' && Number.isSafeInteger(uploads) && uploads >= 0 && uploads <= 48, '无效的图片预判参数');
    const accounts = bots
      .filter((b) => b.Platform === platform && !['offline', 'stopped'].includes(b.state))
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
  const account = bots.find((b) => b.key === bot);
  check(account && socialCapabilities(account.Platform).features.includes(op), '当前账号不支持此操作');
  if (op === 'requests') {
    const list = [];

    for (const [id, r] of requests) {
      if (Date.now() - r.time > 86400000) {
        requests.delete(id);
        continue;
      }
      if (r.bot === bot) {
        list.push({
          id,
          name: r.kind === 'private.friend.add' ? '好友申请' : r.subType === 'invite' ? '群邀请' : '入群申请',
          note: [r.user, r.group, new Date(r.time).toLocaleString()].filter(Boolean).join(' · ')
        });
      }
    }

    return list.reverse();
  }
  const { Platform, BotId } = account;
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
  const context = { ...event, GuildId: group, ChannelId: group };
  const member = useMember(context)[0];
  if (op === 'members') {
    if (input.after !== undefined) check(target(input.after), '无效游标');
    const r = await member.list({ pagination: input.after ? { After: input.after, Limit: 100 } : undefined });
    check(r.code === ResultCode.Ok && r.data, '成员列表读取失败', 502);
    return contactRows(r.data, 'members');
  }
  check(input.confirm === true, '请确认操作');
  check(!['offline', 'stopped'].includes(account.state), '机器人已离线');
  check(
    !['onebot', 'milky'].includes(Platform) || bots.filter((b) => b.Platform === Platform).length === 1,
    '该适配器存在多个账号，无法确认操作目标'
  );
  const pending = requests.get(input.id);
  const guild = useGuild(context)[0];
  const request = useRequest(event)[0];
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
      case 'decide':
        check(pending && pending.bot === bot && Date.now() - pending.time < 86400000 && typeof value === 'boolean', '申请已失效');
        requests.delete(input.id);
        return pending.kind === 'private.friend.add'
          ? request.friend({ flag: pending.flag, approve: value })
          : request.guild({
              flag: pending.flag,
              subType: pending.subType,
              approve: value,
              guildId: pending.group,
              filtered: pending.filtered
            });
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
    const result = await operation();
    check(result.code === ResultCode.Ok && result.data !== false, '平台未确认成功，请检查机器人权限、连接和适配器支持情况', 502);
  } catch (error) {
    if (op === 'decide' && pending && pending.bot === bot) requests.set(input.id, pending);
    audit('failed');
    throw error;
  }
  audit('ok');
  return [];
}
