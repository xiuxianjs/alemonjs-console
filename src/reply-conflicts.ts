type Command = {
  enabled: boolean;
  trigger?: string;
  aliases?: string[];
  permission?: {
    enabled: boolean;
    scope: string;
    platforms?: string[];
    bots?: string[];
    master?: boolean;
    mention?: boolean;
    users?: string[];
    deniedUsers?: string[];
    channels?: string[];
    deniedChannels?: string[];
  };
};
type Response = { event: string; enabled: boolean; forward: boolean; blocks: readonly unknown[] };
type GroupRules = {
  welcome: string;
  leave: string;
  verify: boolean;
  chat?: boolean;
  interaction?: boolean;
  guard?: boolean;
  words?: readonly string[];
  floodCount?: number;
};
export type GroupReplies = {
  welcome: number;
  leave: number;
  verify: number;
  chat?: number;
  interaction?: number;
  guard?: number;
  verifiedWelcome?: number;
};

export function groupReplies(groups: Iterable<GroupRules>): GroupReplies {
  const counts: GroupReplies = { welcome: 0, leave: 0, verify: 0 };
  for (const group of groups) {
    if (group.welcome) counts.welcome++;
    if (group.leave) counts.leave++;
    if (group.verify) counts.verify++;
    if (group.guard && (group.words?.length || group.floodCount)) counts.guard = (counts.guard ?? 0) + 1;
    for (const key of ['chat', 'interaction'] as const) if (group[key]) counts[key] = (counts[key] ?? 0) + 1;
    if (group.verify && group.welcome) counts.verifiedWelcome = (counts.verifiedWelcome ?? 0) + 1;
  }
  return counts;
}

const chatCommands = new Set(
  (
    '帮助 我的openid 统计 群信息 撤回 开关 进群验证 开启验证 关闭验证 违禁词 刷屏设置 验证状态 重新验证 绕过验证 ' +
    '面板 发言榜 潜水榜 自动审批 查昵称 管理员 黑名单 平台黑名单 禁言状态 刷新成员 成员 入群申请 同意 通过 拒绝 ' +
    '确认清理 取消清理 全员禁言 解除全员禁言 授权 撤权 拉黑 解除拉黑 平台拉黑 平台解除拉黑 禁言 解禁 踢人'
  ).split(' ')
);
export const cleanupCommand = /^(?:查看|清理)(从未|\d+天未)发言的人$/;
export function groupCommand(text: string) {
  const raw = text
    .trim()
    .replace(/^\/群成员(?=\s|$)/, '/管理成员')
    .replace(/^\/(群信息|入群申请|进群验证|(?:查看|清理)(?:从未|\d+天未)发言的人)(?=\s|$)/, '/管理$1');
  const match = /^\/管理\s*(\S*)\s*(.*)$/u.exec(raw);
  if (!match || (match[1] && !chatCommands.has(match[1]) && !cleanupCommand.test(match[1]))) return;
  return { raw, match };
}
export const statusCommand = /^\/机器人状态(?:\s+(概览|账号|应用|今日|异常))?$/;

function fullyDenied(allow?: string[], deny?: string[]) {
  return !!allow?.length && !!deny?.length && allow.every(id => deny.includes(id));
}
function reachable(c: Command, direct: boolean) {
  const p = c.permission;
  return (
    c.enabled &&
    (!p ||
      (p.enabled &&
        p.scope !== (direct ? 'channel' : 'private') &&
        !fullyDenied(p.users, p.deniedUsers) &&
        (direct || !fullyDenied(p.channels, p.deniedChannels))))
  );
}
function names(c: Command) {
  return [c.trigger ?? '', ...(c.aliases ?? [])].map(s => s.trim()).filter(Boolean);
}
// A potential overlap is advisory. Per-event permissions and exemptions still apply at dispatch.
export function replyConflicts(events: readonly Response[], commands: readonly Command[], groups?: GroupReplies, commandsOnly = false) {
  const warnings: string[] = [];
  const blocked = (event: string) => events.some(e => e.event === event && e.enabled && !e.forward);
  if (
    commandsOnly &&
    commands.some(
      c =>
        names(c).some(n => statusCommand.test(n)) &&
        ((reachable(c, false) && !blocked('message.create')) || (reachable(c, true) && !blocked('private.message.create')))
    )
  )
    warnings.push('指令或别名与 /机器人状态 重名。主人触发时优先处理状态查询，自定义回复不会执行。');
  if (commandsOnly && groups?.chat && !blocked('message.create') && commands.some(c => reachable(c, false) && names(c).some(groupCommand)))
    warnings.push('指令或别名与群管理指令重名。在启用聊天管理且满足权限的群中，可能同时触发两种回复。');
  for (const rule of events) {
    if (!rule.enabled || (rule.forward && !rule.blocks.length)) continue;
    const { event, forward } = rule;
    const direct = event === 'private.message.create';
    if (direct || event === 'message.create') {
      const count = commands.filter(c => reachable(c, direct)).length;
      const title = direct ? '私聊消息' : '群聊消息';
      if (count)
        warnings.push(
          forward
            ? title + '已配置自动回复。命中 ' + count + ' 条已启用指令中的任一条时，可能收到两份回复。如只需指令回复，请停用该事件响应。'
            : title + '已阻止传递，' + count + ' 条指令在此会话类型下无法执行。需要指令时请继续传递或停用响应。'
        );
      if (!direct && !commandsOnly && groups) {
        if (forward && groups.guard) warnings.push('命中自动群管且处理方式为警告时，成员还可能收到群规提醒。');
        if (groups.verify) warnings.push(forward ? '成员提交验证答案时，可能同时收到群消息回复和验证结果。' : '群消息被拦截，可能导致入群验证答案无法处理。');
        const features = [groups.chat && '群管理指令', groups.interaction && '群聊互动', groups.guard && !forward && '自动群管'].filter(Boolean).join('、');
        if (features)
          warnings.push(forward ? '在启用' + features + '的群中，命中相关指令时可能另外收到群消息回复。' : '群消息被拦截，' + features + '无法处理这些消息。');
      }
    }
    if (!groups || commandsOnly) continue;
    if (event === 'member.add') {
      if (groups.welcome)
        warnings.push(
          forward
            ? groups.verifiedWelcome === groups.welcome
              ? '配置欢迎语的群均启用验证。免验证成员可能重复欢迎，其他成员先收到验证提示。'
              : '入群事件与群管欢迎同时启用，可能重复欢迎。建议只保留一处欢迎语。'
            : '入群事件已阻止传递，群管欢迎不会执行。'
        );
      if (groups.verify)
        warnings.push(forward ? '启用验证的群可能同时收到入群回复和验证提示。' : '入群事件已阻止传递，群管无法启动入群验证。请继续传递或停用响应。');
    }
    if (event === 'member.remove' && groups.leave)
      warnings.push(forward ? '退群事件与群管退群通知同时启用，可能重复通知。建议只保留一处。' : '退群事件已阻止传递，群管退群通知不会执行。');
  }
  return warnings;
}

type DiagnosisTarget = {
  platform: string;
  botId: string;
  groupId: string;
  channelId?: string;
  userId?: string;
  master?: boolean;
  mention?: boolean;
};

export function diagnoseGroup(
  target: DiagnosisTarget,
  events: readonly Response[],
  commands: readonly Command[],
  rules: GroupRules & { channelId?: string },
  interactionMatch: (trigger: string) => boolean = () => false
) {
  const channel = target.channelId || rules.channelId || target.groupId;
  const include = (list: string[] | undefined, value: string) => !list?.length || list.includes(value);
  const eligible = commands.filter(c => {
    if (target.userId === target.botId || !reachable(c, false)) return false;
    const p = c.permission;
    return (
      !p ||
      (include(p.platforms, target.platform) &&
        include(p.bots, target.botId) &&
        include(p.channels, channel) &&
        !p.deniedChannels?.includes(channel) &&
        (!target.userId || (include(p.users, target.userId) && !p.deniedUsers?.includes(target.userId))) &&
        !(p.master && target.master === false) &&
        !(p.mention && target.mention === false))
    );
  });
  const selected = events.filter(r => ['message.create', 'member.add', 'member.remove'].includes(r.event));
  const message = selected.find(r => r.event === 'message.create' && r.enabled);
  const group = groupReplies([rules]);
  const shadowed = (c: Command, n: string) => (target.master === true || c.permission?.master === true) && statusCommand.test(n);
  const warnings = replyConflicts(
    selected,
    eligible.filter(c => names(c).some(n => !shadowed(c, n)) || !message?.forward),
    group
  );
  if (!message?.forward && message) warnings.push('拦截发生在群管理和自定义指令之前，需继续传递才能执行后续处理。');
  const hits = eligible.flatMap(c =>
    names(c).flatMap(trigger => {
      const reasons: string[] = [];
      if (message && !message.forward) reasons.push('群消息被拦截');
      else {
        if (message?.blocks.length && !shadowed(c, trigger)) reasons.push('可能重复：群消息自动回复');
        if (rules.chat && groupCommand(trigger)) reasons.push('可能重复：群管理指令重名');
        if (rules.interaction && interactionMatch(trigger)) reasons.push('可能重复：群聊互动指令重名');
        if (target.master !== false && statusCommand.test(trigger))
          reasons.push(shadowed(c, trigger) ? '优先级覆盖：主人状态指令优先' : '主人触发时状态指令优先');
      }
      return reasons.length ? [{ trigger, command: c.trigger, reasons }] : [];
    })
  );
  return { channel, checked: eligible.length, warnings, hits };
}
