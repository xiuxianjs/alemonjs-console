import { field, action, callback, pages, panel } from './management-cards.js';
import { commandText, deliverCard, platformCallbacks } from '../card-delivery.js';
import { support } from './support.js';
import { rememberReply } from './details.js';
import { randomUUID } from 'node:crypto';
import { MessageDirect } from 'alemonjs';
import { available } from '../contacts/worker.js';
import { messageContext, groupPlatform, type Event } from './platform.js';
import { directory, settings, group, type Group } from './rules.js';
import { records } from './records.js';
import { listSpeakers } from './stats.js';
import { getJoinPolicy } from './policy.js';

export type CardQuery = Group & { view: 'help' | 'panel' | 'ranking' | 'inactive' | 'requests' | 'policy'; days?: number; page?: number };
type Row = { label: string; value: string };
type Button = ReturnType<typeof action> | ReturnType<typeof callback>;
export type Card = {
  layout?: 'navigation' | 'list' | 'result' | 'words' | 'cleanup';
  text?: string;
  manualText?: string;
  caption?: string;
  offset?: number;
  title: string;
  subtitle: string;
  rows: Row[];
  buttons: Button[];
  trend?: { label: string; counts: number[] };
};
const navigation = [
  action('发言榜', '发言榜'),
  action('潜水榜', '潜水榜'),
  action('入群申请', '入群申请'),
  action('审批策略', '自动审批')
];
export async function getGroupCard(input: CardQuery): Promise<Card> {
  const g = group(input),
    { view, days = 7, page = 1 } = input;
  const { rules: r } = settings(g);
  const profile = support(g.platform),
    approval = profile.approval;
  const shortcuts = [
    action('群管统计', '统计'),
    ...(!profile.room ? [action('成员')] : []),
    ...(profile.joinEvents ? [action('验证状态')] : []),
    action('违禁词'),
    action('刷屏设置'),
    ...(profile.managed ? [action('自动群管', '开关')] : [])
  ];
  if (!approval && (view === 'requests' || view === 'policy')) throw Error('当前平台不支持申请管理');
  if (view === 'help')
    return {
      title: '管理帮助',
      subtitle: '操作成员时可直接 @ 对方，或填写成员 ID',
      rows: [
        ...(profile.managed ? [
          field('禁言十分钟', '/群管禁言 @成员 10分钟'),
          field('解除禁言', '/群管解禁 @成员'),
          field('移出本群', '/群管踢人 @成员'),
          field('全员禁言', '/群管全员禁言')
        ] : []),
        ...(approval ? [field('同意申请', '/群管同意 申请编号')] : []),
        ...(profile.joinEvents ? [field('开启验证', '/群管开启验证')] : []),
        field('查昵称历史', '/群管查昵称 @成员'),
        field('全部指令', '/群管帮助 文字')
      ],
      buttons: [
        ...navigation.slice(0, approval ? 3 : 2),
        ...(!profile.room ? [action('群信息'), action('群成员', '成员')] : []),
        ...(profile.managed ? [action('禁言状态')] : []),
        action('群管设置', '面板'), action('全部指令', '帮助 文字')
      ]
    };
  if (view === 'ranking' || view === 'inactive') {
    const inactive = view === 'inactive',
      offset = (page - 1) * 10,
      result = await listSpeakers({ ...g, days, inactive, limit: 10, offset });
    return {
      ...(offset ? { offset } : {}),
      title: inactive ? '潜水榜' : '发言排行榜',
      subtitle:
        !result.enabled && !result.total
          ? '请在 Console 插件设置开启「成员活跃度」并重载插件'
          : (result.enabled ? '' : '统计暂停 · ') +
            (inactive ? days + ' 天未发言' : '近 ' + days + ' 天活跃 · 按累计发言排序') +
            ' · ' +
            result.total +
            ' 人 · 第 ' +
            page +
            ' 页',
      ...(!result.total ? { text: !result.enabled
        ? '本群已关闭发言统计，请在插件配置中开启「成员活跃度」并重载插件。'
        : inactive ? '暂无符合条件的成员，仅统计有发言记录的成员。' : '近 ' + days + ' 天暂无发言，收到群消息后再刷新。' } : {}),
      rows: !result.total ? [] : result.items.map(x => ({
        label: x.name,
        value: inactive ? new Date(x.lastSeen).toLocaleDateString('zh-CN') : x.messages + ' 次'
      })),
      buttons: [navigation[inactive ? 0 : 1], ...(days === 7 && page === 1 && result.total <= 10 ? [action('刷新', inactive ? '潜水榜' : '发言榜')] : pages((inactive ? '潜水榜 ' : '发言榜 ') + days, page, result.total, 10))]
    };
  }
  if (view === 'requests') {
    const { items, total } = await records('requests', { ...g, state: 'pending', limit: 10 });
    return {
      title: '入群申请',
      subtitle: '待审批 ' + total + ' 人' + (g.platform === 'qq-bot' ? ' · 按钮有效期 5 分钟' : ''),
      rows: items.map(x => ({ label: x.name, value: x.userId })),
      buttons: !r.requestButtons
        ? []
        : items.slice(0, 5).flatMap((x, i) => [
            callback('同意 ' + (i + 1), '同意 ' + x.id),
            callback('拒绝 ' + (i + 1), '拒绝 ' + x.id)
          ])
    };
  }
  if (view === 'policy') {
    const rows = [
      { label: '本地白名单审批', value: r.autoApprove ? '已开启' : '已关闭' },
      { label: '白名单成员', value: r.allow.length + ' 人' }
    ];
    const buttons: Button[] = [panel];
    if (g.platform === 'qq-bot') {
      const p = await getJoinPolicy(g);
      if (!p.shared) buttons.push(p.enabled ? callback('关闭审批', '自动审批 关闭') : callback('开启审批', '自动审批 开启'));
      rows.push(
        { label: 'QQ 平台策略', value: p.enabled ? '已开启' : '已关闭' },
        { label: '策略范围', value: p.shared ? '多群共享' : p.id ? '当前群' : '未设置' }
      );
    }
    return { title: '自动审批', subtitle: '入群申请处理方式', rows, buttons };
  }
  if (view !== 'panel') throw Error('卡片类型无效');
  const pending = await records('requests', { ...g, limit: 1, state: 'pending' });
  return {
    title: '管理面板',
    subtitle: '群 ' + g.groupId,
    rows: [
      ...(approval ? [{ label: '入群申请', value: pending.total + ' 待处理' }] : []),
      { label: '入群验证', value: r.verify ? '已开启' : '已关闭' },
      { label: '自动群管', value: r.guard ? '已开启' : '已关闭' },
      { label: '本群管理员', value: r.admins.length + ' 人' },
      ...(approval ? [{ label: '本地黑名单', value: r.blacklist.length + ' 人' }] : [])
    ],
    buttons: [...(approval ? navigation : navigation.slice(0, 2)), ...shortcuts]
  };
}

import { renderCard } from './render.js';
export { renderCard };
type Shortcut = { muteId?: string; scope: string; actor: string; command: string; until: number; revision: number };
const tokens = new Map<string, Shortcut>();
export function clearButtons() {
  tokens.clear();
}
export function expireButtons(now: number) {
  for (const [k, b] of tokens) if (b.until <= now) tokens.delete(k);
}
export function takeButton(g: Group, u: string, raw: string, consume = false) {
  const key = raw.replace(/^notAutoConfirmation:/, '');
  const b = tokens.get(key);
  if (!b || b.scope !== directory(g) || (b.actor && b.actor !== u) || b.until <= Date.now() || settings(g).revision !== b.revision) return;
  if (consume) tokens.delete(key);
  return b;
}
export function issueButton(g: Group, actor: string, command: string, muteId?: string) {
  if (tokens.size >= 2000) tokens.delete(tokens.keys().next().value!);
  const key = 'acg:' + randomUUID();
  tokens.set(key, { actor, command, muteId, scope: directory(g), until: Date.now() + 300000, revision: settings(g).revision });
  return key;
}
export const transport = {
  async send(g: Group, card: Card, event?: Event, actor = '', authorize: () => void = () => {}, interactive = false, receipt?: (code: number) => void) {
    if (!available(g)) throw Error('机器人未就绪');
    const source = messageContext(g, event);
    const rules = settings(g).rules;
    const showCard = interactive ? rules.interactionCards : rules.cards;
    const cleanup = card.layout === 'cleanup' && !!card.rows.length;
    // Help navigation only emits public command strings, never moderation tickets.
    const navigationOnly = card.layout === 'navigation';
    const command = (b: Button) => interactive || navigationOnly || b.command.startsWith('/') ? b.command : '/群管' + b.command;
    // Cleanup plans have a separate, actor-bound confirmation code for clients without buttons.
    const commands = card.buttons
      .filter(b => cleanup || (b.type === 'command' && !card.rows.some(row => row.label === b.command)))
      .map(command);
    const fallback = [
      ...(card.text ? [card.text, ...(card.manualText ? [card.manualText] : [])] : [card.title, card.subtitle]),
      ...(card.caption ? [card.caption] : []),
      ...(card.text ? [] : card.rows).map((x, i) => (interactive ? '' : (card.offset ?? 0) + i + 1 + '. ') + x.label + '  ' + x.value),
      ...(card.trend ? [card.trend.label + '：' + card.trend.counts.join(' · ')] : []),
      ...(navigationOnly || card.text ? [] : commands.map(commandText))
    ].join('\n');
    if ((showCard && (!card.text || card.buttons.length)) || (!event && !interactive)) {
      const platform = support(g.platform);
      const enabled = showCard && (interactive ? rules.interaction : rules.chat || navigationOnly);
      const result = await deliverCard({
        source,
        card,
        actor,
        authorize,
        commands,
        footer: navigationOnly ? '指令帮助' : interactive ? '群聊互动' : '群聊管理',
        fallback,
        keyboard: enabled ? {
          command,
          // Only adapters with a matching interaction route may receive opaque tickets.
          issue: !navigationOnly && platformCallbacks(g.platform) ? b => issueButton(g, actor, b.command, b.muteId) : undefined
        } : undefined,
        direct:
          platform.room || platform.guild || platform.v12
            ? format => MessageDirect.create().sendToChannel({ SpaceId: source.ChannelId, BotId: g.botId, format })
            : undefined,
        delivered: receipts => rememberReply(g, receipts, source.ChannelId)
      });
      if (result) {
        if (result.state === 'unconfirmed' && result.code !== undefined) receipt?.(result.code);
        return { state: result.state, mode: result.mode };
      }
    }
    authorize();
    return { state: (await groupPlatform.say(g, fallback, event, undefined, undefined, receipt)) ? 'confirmed' : 'unconfirmed', mode: 'text' };
  }
};
export async function sendGroupCard(input: CardQuery & { confirm: boolean }, _caller?: string, authorize: () => void = () => {}) {
  if (input.confirm !== true) throw Error('请确认发送到目标群');
  const card = await getGroupCard(input);
  authorize();
  return transport.send(group(input), card, undefined, '', authorize);
}
