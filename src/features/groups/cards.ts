import { support } from './support.js';
import { rememberReply } from './details.js';
import { randomUUID } from 'node:crypto';
import { MessageDirect, Format, ResultCode, useMessage, useMedia } from 'alemonjs';
import { available } from '../contacts/worker.js';
import { messageContext, groupPlatform, type Event } from './platform.js';
import { directory, settings, group, type Group } from './rules.js';
import { records } from './records.js';
import { listSpeakers } from './stats.js';
import { getJoinPolicy } from './policy.js';

export type CardQuery = Group & { view: 'help' | 'panel' | 'ranking' | 'inactive' | 'requests' | 'policy'; days?: number };
type Row = { label: string; value: string };
type Button = { title: string; command: string; muteId?: string };
export type Card = { title: string; subtitle: string; rows: Row[]; buttons: Button[]; trend?: {label:string;counts:number[]} };
const navigation = [
  { title: '发言榜', command: '发言榜 7' },
  { title: '潜水榜', command: '潜水榜 7' },
  { title: '入群申请', command: '入群申请' },
  { title: '审批策略', command: '自动审批' }
];
export async function getGroupCard(input: CardQuery): Promise<Card> {
  const g = group(input),
    { view, days = 7 } = input;
  const { rules: r } = settings(g);
  const approval = support(g.platform).approval;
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
      buttons: [
        { title: '管理面板', command: '面板' },
        { title: '发言榜', command: '发言榜 7' }
      ]
    };
  if (view === 'ranking' || view === 'inactive') {
    const inactive = view === 'inactive',
      result = await listSpeakers({ ...g, days, inactive, limit: 10 });
    return {
      title: inactive ? '潜水榜' : '发言排行榜',
      subtitle:
        (result.enabled ? '' : '统计暂停 · ') +
        (inactive ? days + ' 天未发言' : '近 ' + days + ' 天活跃 · 按累计发言排序') +
        ' · ' +
        result.total +
        ' 人',
      rows: result.items.map((x) => ({
        label: x.name,
        value: inactive ? new Date(x.lastSeen).toLocaleDateString('zh-CN') : x.messages + ' 次'
      })),
      buttons: [{ title: '管理面板', command: '面板' }, navigation[inactive ? 0 : 1]]
    };
  }
  if (view === 'requests') {
    const { items, total } = await records('requests', { ...g, state: 'pending', limit: 10 });
    return {
      title: '入群申请',
      subtitle: '待审批 ' + total + ' 人' + (g.platform === 'qq-bot' ? ' · 按钮有效期 5 分钟' : ''),
      rows: items.map((x) => ({ label: x.name, value: x.userId })),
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
    if (g.platform === 'qq-bot') {
      const p = await getJoinPolicy(g);
      rows.push(
        { label: 'QQ 平台策略', value: p.enabled ? '已开启' : '已关闭' },
        { label: '策略范围', value: p.shared ? '多群共享' : p.id ? '当前群' : '未设置' }
      );
    }
    return { title: '自动审批', subtitle: '策略修改仅限群主和机器人主人', rows, buttons: [{ title: '管理面板', command: '面板' }] };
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
    buttons: approval ? navigation : navigation.slice(0, 2)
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
  async send(g: Group, card: Card, event?: Event, actor = '', authorize: () => void = () => {}, interactive = false, receipt?: (code:number)=>void) {
    if (!available(g)) throw Error('机器人未就绪');
    const source = messageContext(g, event);
    const rules = settings(g).rules;
    const showCard = interactive ? rules.interactionCards : rules.cards;
    const fallback = [
      card.title,
      card.subtitle,
      ...card.rows.map((x, i) => (interactive ? '' : i + 1 + '. ') + x.label + '  ' + x.value),
      ...(card.trend?[card.trend.label+'：'+card.trend.counts.join(' · ')]:[]),
      ...card.buttons.filter((x) => !/^(同意|拒绝)/.test(x.command) && (!interactive || !card.rows.some(row=>row.label===x.command))).map((x) => (interactive ? '' : '/管理') + x.command)
    ].join('\n');
    if ((event || interactive) && !showCard)
      return { state: (await groupPlatform.say(g, fallback, event,undefined,undefined,receipt)) ? 'confirmed' : 'unconfirmed', mode: 'text' };
    let submitted = false;
    try {
      const image = await renderCard(card, interactive ? '群聊互动' : '群聊管理');
      const format = Format.create();
      const media = g.platform === 'qq-bot' ? useMedia(source)[0] : undefined;
      const caps = (await media?.capabilities().catch(() => null))?.data?.combinations;
      const buttons =
        (interactive ? rules.interaction : rules.chat) &&
        showCard &&
        card.buttons.length > 0 &&
        !!caps &&
        !caps.buttonGroup?.asText &&
        (caps.image?.buttonGroup === true || caps.markdown?.buttonGroup === true);
      if (buttons && media && caps?.image?.buttonGroup !== true) {
        const md = Format.createMarkdown();
        md.addImage(media.create({ data: image.toString('base64') }), { width: image.readUInt32BE(16), height: image.readUInt32BE(20) });
        format.addMarkdown(md);
      } else format.addImage(image);
      if (buttons) {
        const keys = Format.createButtonGroup();
        card.buttons.slice(0, 10).forEach((b, i) => {
          if (i % 2 === 0) keys.addRow();
          keys.addButton(b.title, issueButton(g, actor, b.command, b.muteId, interactive), {
            type: 'call',
            rawData: {},
            permission: actor ? { type: 0, userIds: [actor] } : { type: 1 }
          });
        });
        format.addButtonGroup(keys);
      }
      authorize();
      const message = useMessage(source)[0];
      submitted = true;
      const receipts =
        support(g.platform).room || support(g.platform).guild || support(g.platform).v12
          ? await MessageDirect.create().sendToChannel({ SpaceId: source.ChannelId, BotId: g.botId, format })
          : await message.send({
              format,
              strategy: 'strict',
              ...(event?.name === 'interaction.create' ? { eventId: event.EventId || event.MessageId } : {})
            });
      rememberReply(g, receipts, source.ChannelId);
      if (receipts.some((r) => r.code === ResultCode.Ok)) return { state: 'confirmed', mode: buttons ? 'buttons' : 'image' };
      const first = receipts[0] as any;
      if (
        receipts.length !== 1 ||
        !(first?.media?.stage === 'prepare' || first?.media?.rejectedBeforeDelivery === true || first?.message === '媒体上传失败')
      ){
        if(receipts.length===1)receipt?.(first.code);
        return { state: 'unconfirmed', mode: buttons ? 'buttons' : 'image' };
      }
    } catch {
      if (submitted) return { state: 'unconfirmed', mode: 'image' };
    }
    authorize();
    return { state: (await groupPlatform.say(g, fallback, event,undefined,undefined,receipt)) ? 'confirmed' : 'unconfirmed', mode: 'text' };
  }
};
export async function sendGroupCard(input: CardQuery & { confirm: boolean }, _caller?: string, authorize: () => void = () => {}) {
  if (input.confirm !== true) throw Error('请确认发送到目标群');
  const card = await getGroupCard(input);
  authorize();
  return transport.send(group(input), card, undefined, '', authorize);
}
