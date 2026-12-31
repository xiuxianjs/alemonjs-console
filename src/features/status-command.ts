import { randomUUID } from 'node:crypto';
import { Format, ResultCode, socialConversation, useMedia, useMessage } from 'alemonjs';
import { robotStatus, type RobotStatus } from './runtime-status.js';
import { renderCard } from './groups/render.js';
import type { Card } from './groups/cards.js';

type Event = Record<string, any>;
const views = ['概览', '账号', '应用', '今日', '异常'];
const tokens = new Map<string, { owner: string; view: string; until: number }>();
function issue(owner: string, view: string) {
  const id = 'acs:' + randomUUID();
  if (tokens.size >= 1000) tokens.delete(tokens.keys().next().value!);
  tokens.set(id, { owner, view, until: Date.now() + 300000 });
  return id;
}
function identity(e: Event) {
  return JSON.stringify([e.Platform, e.BotId, e.UserId]);
}
export function statusView(e: Event) {
  if (e.IsMaster !== true || e.IsBot || !e.Platform || !e.BotId || !e.UserId) return;
  if (e.name !== 'message.create' && (e.GuildId || e.ChannelId || /^(GROUP|GUILD):/.test(e.SpaceId || ''))) return;
  const raw = String(e.MessageText ?? '').trim();
  if (e.name === 'private.interaction.create') {
    const key = raw.replace(/^notAutoConfirmation:/, '');
    const ticket = tokens.get(key);
    if (
      !ticket ||
      ticket.owner !== identity(e) ||
      ticket.until <= Date.now() ||
      e.IsPrivate !== true ||
      e.Target?.scope !== 'c2c' ||
      e.Target.targetId !== e.UserId ||
      (e.Target.BotId && e.Target.BotId !== e.BotId)
    )
      return;
    tokens.delete(key);
    return ticket.view;
  }
  const match = /^\/机器人状态(?:\s+(概览|账号|应用|今日|异常))?$/.exec(raw);
  if (!match) return;
  if (e.name === 'message.create') return '群聊';
  if (
    e.name === 'private.message.create' &&
    e.IsPrivate !== false &&
    socialConversation(e)?.scope === 'user' &&
    (!e.Target ||
      (['c2c', 'user', 'private'].includes(e.Target.scope) &&
        e.Target.targetId === e.UserId &&
        (!e.Target.BotId || e.Target.BotId === e.BotId)))
  )
    return match[1] || '概览';
}
export function statusCard(s: RobotStatus, view: string): Card {
  const rows: Card['rows'] = [];
  const add = (label: string, value: string | number) => rows.push({ label, value: String(value) });
  const t = s.today;
  const absent = s.enabled ? '查询失败' : '未开启统计';
  const states: Record<string, string> = {
    ready: '就绪',
    online: '在线',
    connected: '已连接',
    offline: '离线',
    failed: '失败',
    connecting: '连接中',
    observed: '已观测',
    stopped: '已停止',
    disposed: '已卸载'
  };
  if (view === '账号' || view === '应用') {
    const items = view === '账号' ? s.accounts?.map(a => [a.platform + ' · ' + a.botId, a.state]) : s.apps.map(a => [a.name, a.status]);
    if (!items?.length) add(view, items ? '暂无记录' : '查询失败');
    else {
      for (const [name, state] of items.slice(0, 12)) add(name, states[state] || state);
      if (items.length > 12) add('其余请查看工作台', items.length - 12);
    }
  } else if (view === '今日') {
    if (t) {
      add('收到消息', t.messages);
      add('成功回复的消息', t.replied);
      add('活跃用户', t.users);
      add('回复失败', t.failed);
      add('处理异常', t.errors);
    } else add('今日统计', absent);
  } else if (view === '异常') {
    add('本分钟处理异常', s.minuteErrors);
    add('应用加载失败', s.apps.filter(a => a.status === 'failed').length);
    add('账号离线或停止', s.accounts?.filter(a => ['offline', 'stopped', 'failed'].includes(a.state)).length ?? '未知');
    add('今日处理异常', t?.errors ?? absent);
    add('今日回复失败', t?.failed ?? absent);
  } else {
    add('框架版本', s.version ?? '未知');
    add(
      '运行时长',
      Math.floor(s.uptime / 86400) + '天 ' + (Math.floor(s.uptime / 3600) % 24) + '时 ' + (Math.floor(s.uptime / 60) % 60) + '分'
    );
    add('进程 CPU（单核基准）', s.cpu + '%');
    add('常驻内存', Math.round(s.rss / 1048576) + ' MiB');
    add('事件循环延迟 P99', s.loopP99 === null ? '采样中' : s.loopP99 + ' ms');
    add('在线账号', s.accounts?.length ? s.online + ' / ' + s.accounts.length : s.accounts ? '暂无记录' : '未知');
    add('就绪应用', s.loaded + ' / ' + s.apps.length);
    add('今日接收 / 回复 / 活跃', t ? [t.messages, t.replied, t.users].join(' / ') : absent);
    add('本分钟处理异常', s.minuteErrors);
  }
  return {
    title: '机器人状态 · ' + view,
    subtitle: new Date(s.at).toISOString().slice(0, 19).replace('T', ' ') + ' UTC',
    rows,
    buttons: [...views.filter(v => v !== view), view].map(v => ({ title: v === view ? '刷新' : v, command: v }))
  };
}
export function statusButtons(card: Card, e: Event) {
  const keys = Format.createButtonGroup();
  card.buttons.forEach((b, i) => {
    if (i % 2 === 0) keys.addRow();
    keys.addButton(b.title, issue(identity(e), b.command), { type: 'call', rawData: {}, permission: { type: 0, userIds: [e.UserId] } });
  });
  return keys;
}
export async function handleStatus(e: Event) {
  const view = statusView(e);
  if (!view) return false;
  const message = useMessage(e)[0];
  const eventId = e.name === 'private.interaction.create' ? e.EventId || e.MessageId : undefined;
  const text = (content: string) => message.send({ format: Format.create().addText(content), eventId });
  if (view === '群聊') {
    await text('机器人当前可响应，详细运行状态请私聊发送 /机器人状态。');
    return true;
  }
  const card = statusCard(await robotStatus(), view);
  const fallback = () =>
    text(
      [card.title, card.subtitle, ...card.rows.map(r => r.label + '  ' + r.value), '/机器人状态 账号、应用、今日、异常（任选一项）'].join(
        '\n'
      )
    );
  let submitted = false;
  try {
    const media = useMedia(e)[0];
    const caps = (await media.capabilities().catch(() => null))?.data?.combinations;
    const buttons = e.Platform === 'qq-bot' && !caps?.buttonGroup?.asText && (caps?.image?.buttonGroup || caps?.markdown?.buttonGroup);
    const image = await renderCard(buttons ? card : { ...card, subtitle: '/机器人状态 + 空格 + 账号、应用、今日或异常' }, '运行监控');
    const format = Format.create();
    if (buttons && !caps?.image?.buttonGroup) {
      const md = Format.createMarkdown();
      md.addImage(media.create({ data: image.toString('base64') }), { width: image.readUInt32BE(16), height: image.readUInt32BE(20) });
      format.addMarkdown(md);
    } else format.addImage(image);
    if (buttons) format.addButtonGroup(statusButtons(card, e));
    submitted = true;
    const receipts = await message.send({ format, eventId, strategy: 'strict' });
    const first = receipts[0] as any;
    if (
      receipts.length === 1 &&
      first?.code !== ResultCode.Ok &&
      (first?.media?.stage === 'prepare' || first?.media?.rejectedBeforeDelivery || first?.message === '媒体上传失败')
    )
      await fallback();
  } catch (error) {
    if (submitted) throw error;
    await fallback();
  }
  return true;
}
