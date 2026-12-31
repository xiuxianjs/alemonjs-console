import { action, pages, panel } from './management-cards.js';
import { deliverCard } from '../card-delivery.js';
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
type Button = { title: string; command: string; muteId?: string };
export type Card = {
  layout?: 'list' | 'result' | 'words' | 'cleanup';
  offset?: number;
  title: string;
  subtitle: string;
  rows: Row[];
  buttons: Button[];
  trend?: { label: string; counts: number[] };
};
const navigation = [
  { title: '发言榜', command: '发言榜 7' },
  { title: '潜水榜', command: '潜水榜 7' },
  { title: '入群申请', command: '入群申请' },
  { title: '审批策略', command: '自动审批' }
];
export async function getGroupCard(input: CardQuery): Promise<Card> {
  const g = group(input),
    { view, days = 7, page = 1 } = input;
  const { rules: r } = settings(g);
  const profile = support(g.platform),
    approval = profile.approval;
  const shortcuts = [
    action('统计'),
    ...(!profile.room ? [action('成员')] : []),
    ...(profile.joinEvents ? [action('验证状态')] : []),
    action('违禁词'),
    action('刷屏设置'),
    ...(profile.managed ? [action('开关')] : [])
  ];
  if (!approval && (view === 'requests' || view === 'policy')) throw Error('当前平台不支持申请管理');
  if (view === 'help')
    return {
      title: '管理帮助',
      subtitle: '指令以 /管理 开头 · 发送 /管理帮助 文字 查看完整列表',
      rows: [
        { label: '查看群状态', value: '面板' },
        ...(support(g.platform).managed ? [{ label: '按成员管理', value: '禁言 ID 10m' }] : []),
        ...(approval ? [{ label: '查看申请', value: '入群申请' }] : []),
        { label: '发言统计', value: '发言榜 7' },
        { label: '昵称历史', value: '查昵称 ID' }
      ],
      buttons: [{ title: '管理面板', command: '面板' }, { title: '发言榜', command: '发言榜 7' }, ...shortcuts]
    };
  if (view === 'ranking' || view === 'inactive') {
    const inactive = view === 'inactive',
      offset = (page - 1) * 10,
      result = await listSpeakers({ ...g, days, inactive, limit: 10, offset });
    return {
      ...(offset ? { offset } : {}),
      title: inactive ? '潜水榜' : '发言排行榜',
      subtitle:
        (result.enabled ? '' : '统计暂停 · ') +
        (inactive ? days + ' 天未发言' : '近 ' + days + ' 天活跃 · 按累计发言排序') +
        ' · ' +
        result.total +
        ' 人 · 第 ' +
        page +
        ' 页',
      rows: result.items.map(x => ({
        label: x.name,
        value: inactive ? new Date(x.lastSeen).toLocaleDateString('zh-CN') : x.messages + ' 次'
      })),
      buttons: [panel, navigation[inactive ? 0 : 1], ...pages((inactive ? '潜水榜 ' : '发言榜 ') + days, page, result.total, 10)]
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
            { title: '同意 ' + (i + 1), command: '同意 ' + x.id },
            { title: '拒绝 ' + (i + 1), command: '拒绝 ' + x.id }
          ])
    };
  }
  if (view === 'policy') {
    const rows = [
      { label: '本地白名单审批', value: r.autoApprove ? '已开启' : '已关闭' },
      { label: '白名单成员', value: r.allow.length + ' 人' }
    ];
    const buttons = [panel];
    if (g.platform === 'qq-bot') {
      const p = await getJoinPolicy(g);
      if (!p.shared) buttons.push(p.enabled ? action('关闭审批', '自动审批 关闭') : action('开启审批', '自动审批 开启'));
      rows.push(
        { label: 'QQ 平台策略', value: p.enabled ? '已开启' : '已关闭' },
        { label: '策略范围', value: p.shared ? '多群共享' : p.id ? '当前群' : '未设置' }
      );
    }
    return { title: '自动审批', subtitle: '策略修改仅限群主和机器人主人', rows, buttons };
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
export function issueButton(g: Group, actor: string, command: string, muteId?: string, interactive = false) {
  if (tokens.size >= 2000) tokens.delete(tokens.keys().next().value!);
  const key = (interactive ? 'aci:' : 'acg:') + randomUUID();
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
    const commands = cleanup
      ? card.buttons.map(b => '/管理' + b.command)
      : card.buttons
          .filter(
            b =>
              !b.muteId &&
              (interactive
                ? b.command.startsWith('/')
                : /^(?:(?:面板|统计|群信息|进群验证|开关|刷屏设置|自动审批|违禁词)|(?:成员|管理员|黑名单|禁言状态|验证状态|入群申请|(?:发言榜|潜水榜)(?: \d+)?|违禁词 列表)(?: \d+)?)$/.test(
                    b.command
                  )) &&
              !card.rows.some(row => row.label === b.command)
          )
          .map(b => (interactive ? b.command : '/管理' + b.command));
    const fallback = [
      card.title,
      card.subtitle,
      ...card.rows.map((x, i) => (interactive ? '' : (card.offset ?? 0) + i + 1 + '. ') + x.label + '  ' + x.value),
      ...(card.trend ? [card.trend.label + '：' + card.trend.counts.join(' · ')] : []),
      ...commands
    ].join('\n');
    if (showCard || (!event && !interactive)) {
      const platform = support(g.platform);
      const enabled = showCard && (interactive ? rules.interaction : rules.chat);
      const result = await deliverCard({
        source,
        card,
        actor,
        authorize,
        commands,
        footer: interactive ? '群聊互动' : '群聊管理',
        issue: enabled ? b => issueButton(g, actor, b.command, b.muteId, interactive) : undefined,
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
