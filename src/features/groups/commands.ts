import { groupCommand, cleanupCommand } from '../../command-patterns.js';
import { action as shortcutButton, callback, panel, field, pages, pageNumber, configCard, listCard, resultCard, stateText } from './management-cards.js';
import { support } from '../groups/support.js';
import { canUndo } from './mutes.js';
import { takeButton, transport, getGroupCard, type Card } from './cards.js';
import { getNicknameHistory } from './stats.js';
import { getJoinPolicy, setJoinPolicy } from './policy.js';
import { restartVerification, bypassVerification } from './engine.js';
import { getGroupInfo, getGroupBotInfo, recallGroupReply } from './details.js';
import { groupStats } from './legacy.js';
import { update, type Rules } from './rules.js';
import { randomUUID } from 'node:crypto';
import { useMention } from 'alemonjs';
import { hash, validId } from '../../infrastructure/storage.js';
import { available, refreshGroup } from '../contacts/worker.js';
import { platform } from '../../infrastructure/platform.js';
import { groupPlatform, type Event } from './platform.js';
import { directory, settings, type Group } from './rules.js';
import { apply, exempt, ordinaryMember } from './guard.js';
import { getGroupMuteState, checkGroupPermission, setGroupAccess, platformAction, listPlatformBlacklist } from './access.js';
import { listInactive, previewCleanup, resolveCleanup } from './cleanup.js';
import { records, decide } from './records.js';
const indexes = new Map<string, { until: number; ids: Map<number, string> }>();
function saveIndex(key: string, offset: number, ids: string[]) {
  if (indexes.size >= 1000) indexes.delete(indexes.keys().next().value!);
  indexes.set(key, { until: Date.now() + 300000, ids: new Map(ids.map((id, i) => [offset + i + 1, id])) });
}
function lookup(key: string, n: number) {
  const entry = indexes.get(key),
    id = entry?.ids.get(n);
  if (!entry || entry.until <= Date.now() || !id) throw Error('编号无效，请先重新查看本群列表');
  return id;
}
const seen = new Map<string, number>();
export function resetChat() {
  indexes.clear();
  clearWords.clear();
  seen.clear();
}
const clearWords = new Map<string, { revision: number; until: number; code: string }>();
export function getGroupHelp(g: Group) {
  return {
    text:
      !support(g.platform).managed && support(g.platform).events
        ? [
            '群管帮助',
            '统计' + (support(g.platform).recall ? '、撤回' : '') + (support(g.platform).room ? '' : '、群信息、成员、刷新成员'),
            ...(support(g.platform).joinEvents
              ? ['进群验证、验证状态、绕过验证 ID' + (!support(g.platform).room || support(g.platform).memberInfo ? '、重新验证 ID' : '')]
              : []),
            '面板、发言榜、潜水榜、查昵称、违禁词、刷屏设置',
            ...(support(g.platform).approval ? ['入群申请、同意 申请编号、拒绝 申请编号'] : [])
          ].map(helpLine).join('\n')
        : support(g.platform).managed
          ? groupManual(g)
          : '当前平台仅支持资料查询'
  };
}
function helpLine(line: string) {
  if (line === '群管帮助') return line;
  return line.split('、').map(part => '/群管' + part).join('\n');
}
function groupManual(g: Group) {
  const profile = support(g.platform);
  const sections = [
    ['常用查询', '群信息、成员、统计、发言榜、潜水榜、查昵称 @成员、我的openid'],
    ['成员管理', '禁言 @成员 10分钟、解禁 @成员、踢人 @成员、禁言状态、全员禁言、解除全员禁言'],
    ['群管设置', '面板、开关 开、开关 关、管理员、授权 @成员、撤权 @成员'],
    ['消息管理', '撤回、违禁词 添加 关键词、违禁词 删除 关键词、违禁词 清空、刷屏设置 10 8 600'],
    ['成员清理 · 先预览再确认', '查看30天未发言的人、查看从未发言的人、清理30天未发言的人、清理从未发言的人、确认清理 预览码、取消清理 预览码']
  ];
  if (profile.joinEvents) sections.push(['进群验证', '进群验证 开、进群验证 关、验证状态、重新验证 @成员、绕过验证 @成员']);
  if (profile.approval) sections.push(['本群黑名单', '拉黑 @成员、解除拉黑 ID、黑名单']);
  if (profile.approval) sections.push(['入群审批', '入群申请、同意 申请编号、拒绝 申请编号 理由、自动审批' + (profile.official ? '、自动审批 开启、自动审批 关闭' : '')]);
  if (profile.official) sections.push(['平台黑名单', '平台黑名单、平台拉黑 ID、平台解除拉黑 ID']);
  return ['群管帮助', ...sections.map(([title, lines]) => '【' + title + '】\n' + helpLine(lines))].join('\n\n');
}
function seconds(value = '10m') {
  const m = /^(\d+)(s|m|h|d|秒|分钟|小时|天)?$/.exec(value);
  if (!m) throw Error('时长格式无效');
  const n = Number(m[1]) * ({ s: 1, m: 60, h: 3600, d: 86400, 秒: 1, 分钟: 60, 小时: 3600, 天: 86400 } as Record<string, number>)[m[2] || 's'];
  if (n < 1 || n > 2592000) throw Error('时长应为 1 秒至 30 天');
  return n;
}
async function resolve(g: Group, e: Event, args: string[], index: string) {
  let id = args.shift() || '';
  if (!id || id.startsWith('@') || id.startsWith('<@')) {
    const ids = (await useMention(e as any)[0].find()).data?.map(x => x.UserId).filter(x => x !== g.botId);
    if ((ids?.length || 0) > 1) throw Error('请只指定一名成员');
    if (ids?.length === 1) return String(ids[0]);
    if (!/^@[\w-]+$/.test(id)) throw Error('请在群里 @ 一名成员，或填写成员 ID');
    id = id.slice(1);
  }
  if (/^#\d+$/.test(id)) return lookup(index, Number(id.slice(1)));
  if (/[^\w-]/.test(id)) {
    const { rows, partial } = await platform.fetchList(g, 'members', g.groupId, undefined, true);
    const matches = rows.filter(x => x.name === id);
    if (partial || matches.length !== 1) throw Error('名称不唯一或不存在，请使用 ID');
    id = matches[0].id;
  }
  if (!validId(id)) throw Error('请提供成员 ID');
  return id;
}
// Avoid matching everyday messages such as “管理员在吗” when parsing group commands.
export async function handleChat(g: Group, u: string, e: Event, buttonKey?: string, parsed = groupCommand(String(e.MessageText || ''))) {
  if (!parsed) return false;
  const { cmd, args } = parsed;
  const actor = 'chat:' + u,
    msg = String(buttonKey || e.MessageId || randomUUID());
  const key = hash(directory(g), u, msg);
  const memberIndex = hash(directory(g), u, 'members'),
    requestIndex = hash(directory(g), u, 'requests');
  if (seen.has(key)) return true;
  seen.set(key, Date.now());
  if (seen.size > 2000) seen.delete(seen.keys().next().value!);
  const { revision, rules } = settings(g);
  let expectedRevision = revision;
  const current = () => settings(g).revision === expectedRevision && available(g);
  const authorize = () => {
    if (!current()) throw Error('本群权限已变更');
  };
  const permission = async () => {
    if (!current()) return '';
    if (e.IsMaster === true) return 'owner';
    const auth = await checkGroupPermission({ ...g, userId: u });
    if (!current()) return '';
    if (auth.canGrant) return 'owner';
    if (auth.canManage) return 'admin';
    return '';
  };
  let card: Card | undefined;
  let muteId: string | undefined;
  function brief(text: string, buttons: Card['buttons'] = []) {
    card = buttons.length ? { title: cmd, subtitle: '', rows: [], buttons, text } : undefined;
    return text;
  }
  function result(title: string, text: string, next: string, target?: string) {
    const label = title === '审批结果' ? '申请 ' + args[0] : title;
    const value = stateText(text);
    const message = [target, value === text && /^(已|本群)/.test(value) ? value : label + ' · ' + value].filter(Boolean).join(' ');
    const buttons = cmd === '撤回' ? [] : [shortcutButton('查看' + next, next)];
    return brief(message, buttons);
  }
  async function run() {
    if (cmd === '总帮助' && !rules.chat) {
      const buttons = [shortcutButton('管理帮助', '/群管帮助'), shortcutButton('指令列表', '/群管帮助 文字')];
      if (rules.interaction && rules.interactionMenu) buttons.push(shortcutButton('群聊互动', '/柠檬互动'));
      if (e.IsMaster === true) buttons.push(shortcutButton('机器人状态', '/柠檬状态'));
      card = {
        layout: 'navigation',
        title: '柠檬帮助',
        subtitle: '点击消息下方按钮，或发送对应指令',
        rows: buttons.map(b => field(b.title, b.command)),
        buttons
      };
      return [card.title, ...buttons.map(b => b.command + ' · ' + b.title)].join('\n');
    }
    const help = !cmd || cmd === '帮助' || cmd === '总帮助';
    if (!rules.chat) {
      const buttons = [shortcutButton('指令列表', '/群管帮助 文字')];
      const subtitle = '请在控制台的本群设置中开启「聊天管理指令」';
      if (!help || args[0] !== '文字') {
        card = {
          layout: 'navigation',
          title: help ? '管理帮助' : '管理指令已关闭',
          subtitle,
          rows: buttons.map(b => field(b.title, b.command)),
          buttons
        };
      }
      return (help ? getGroupHelp(g).text + '\n' : '') + '本群未开启管理指令，' + subtitle + '。';
    }
    if (help) {
      if (rules.cards && args[0] !== '文字') {
        card = await getGroupCard({ ...g, view: 'help' });
        if (rules.interaction && rules.interactionMenu) card.buttons.push(shortcutButton('群聊互动', '/柠檬互动'));
        if (e.IsMaster === true) card.buttons.push(shortcutButton('机器人状态', '/柠檬状态'));
      }
      return getGroupHelp(g).text;
    }
    if (cmd === '我的openid') return u;
    const profile = support(g.platform);
    if (!profile.managed && /^(禁言|解禁|踢人|全员禁言|解除全员禁言|平台|清理|确认清理|取消清理)/.test(cmd))
      return '此操作未开放聊天指令，请查看群管中心的平台能力';
    if (!profile.approval && ['入群申请', '同意', '通过', '拒绝', '自动审批', '黑名单', '拉黑', '解除拉黑'].includes(cmd)) return '当前平台不支持申请管理';
    const auth = await permission();
    if (!auth || !current()) return '没有本群管理权限';
    if (buttonKey) {
      const shortcut = takeButton(g, u, buttonKey, true);
      if (!shortcut) return '按钮已失效';
      muteId = shortcut.muteId;
    }
    if (rules.ownerApproval && auth !== 'owner' && ['入群申请', '同意', '通过', '拒绝'].includes(cmd)) return '本群仅群主或机器人主人可以审批';
    const save = async (patch: Partial<Rules>) => {
      const saved = await update({ ...g, revision, patch, confirm: true }, actor, authorize);
      expectedRevision = saved.revision;
      return saved.rules;
    };
    if (cmd === '撤回') return result('撤回消息', (await recallGroupReply({ ...g, confirm: true }, actor, authorize)).state, '统计');
    if (cmd === '统计') {
      const s = await groupStats(g);
      card = {
        title: '群管统计',
        subtitle: '群 ' + g.groupId,
        rows: [
          field('禁言', s.muted),
          field('移出', s.kicked),
          field('撤回', s.recalled),
          field('通过', s.approved),
          field('拒绝', s.rejected),
          field('验证成功', s.verified)
        ],
        buttons: [shortcutButton('刷新', '统计'), shortcutButton('群信息'), panel]
      };
      return (
        '禁言 ' + s.muted + ' · 移出 ' + s.kicked + ' · 撤回 ' + s.recalled + ' · 通过 ' + s.approved + ' · 拒绝 ' + s.rejected + ' · 验证成功 ' + s.verified
      );
    }
    if (cmd === '群信息') {
      const [info, bot, stats] = await Promise.all([getGroupInfo(g).catch(() => null), getGroupBotInfo(g).catch(() => null), groupStats(g)]);
      card = {
        title: info?.name || '群信息',
        subtitle: '群 ' + g.groupId,
        rows: [
          { label: '成员人数', value: info && info.memberCount >= 0 ? String(info.memberCount) : '平台未提供' },
          { label: '我的权限', value: auth === 'owner' ? '群主或主人' : '管理员' },
          { label: '机器人角色', value: bot?.role || '未知' },
          { label: '自动群管', value: rules.guard ? '已开启' : '已关闭' },
          { label: '累计禁言 / 移出', value: stats.muted + ' / ' + stats.kicked }
        ],
        buttons: [
          panel,
          shortcutButton('查看成员', '成员')
        ]
      };
      return [card.title, card.subtitle, ...card.rows.map(r => r.label + ' ' + r.value)].join('\n');
    }
    if (['开关', '进群验证', '开启验证', '关闭验证'].includes(cmd)) {
      const flag = cmd === '开关' ? 'guard' : 'verify';
      const val = cmd === '开启验证' ? '开' : cmd === '关闭验证' ? '关' : args[0];
      if (!val) card = configCard(cmd, rules, false);
      if (!val)
        return flag === 'guard'
          ? '自动群管' + (rules.guard ? '已开启' : '已关闭') + ' · 违禁词 ' + rules.words.length + ' 条'
          : '入群验证' + (rules.verify ? '已开启' : '已关闭') + ' · ' + rules.timeout + ' 秒 · ' + rules.attempts + ' 次';
      if (!['开启', '关闭', '开', '关'].includes(val)) return '请指定开或关';
      await save({ [flag]: val.startsWith('开') });
      const label = flag === 'guard' ? '自动群管' : '入群验证';
      const enabled = val.startsWith('开');
      const toggle = flag === 'guard' ? '开关' : '进群验证';
      return brief(label + (enabled ? '已开启' : '已关闭'), [callback((enabled ? '关闭' : '开启') + label, toggle + (enabled ? ' 关' : ' 开'))]);
    }
    if (cmd === '违禁词') {
      const [operation, ...parts] = args,
        word = parts.join(' '),
        key = hash(directory(g), u);
      if (!operation || operation === '列表') {
        const page = pageNumber(parts[0]),
          start = (page - 1) * 20,
          words = rules.words.slice(start, start + 20);
        card = listCard(
          '违禁词',
          '违禁词 列表',
          words.map(word => field(word, '')),
          page,
          rules.words.length,
          20,
          [shortcutButton('群管开关', '开关')]
        );
        card.layout = 'words';
        return (!operation && !rules.cards ? rules.words : words).join('、') || (page > 1 ? '本页暂无违禁词' : '未设置违禁词');
      }
      if (operation === '清空') {
        const code = randomUUID().slice(0, 8);
        if (clearWords.size >= 500) clearWords.delete(clearWords.keys().next().value!);
        clearWords.set(key, { revision, until: Date.now() + 300000, code });
        const prompt = '将清空本群 ' + rules.words.length + ' 条违禁词，5 分钟内有效。';
        const instruction = '/群管违禁词 确认清空 ' + code;
        if (rules.cards && g.platform === 'qq-bot') {
          brief(prompt, [callback('确认清空', '违禁词 确认清空 ' + code), callback('取消', '违禁词 取消清空 ' + code)]);
          if (card) card.manualText = instruction;
        }
        return prompt + '\n' + instruction;
      }
      if (operation === '确认清空' || operation === '取消清空') {
        const saved = clearWords.get(key);
        if (!saved || saved.until <= Date.now() || saved.revision !== revision || word !== saved.code) return '确认码无效或列表已变更';
        clearWords.delete(key);
        if (operation === '取消清空') return '已取消清空';
        await save({ words: [] });
        return result('违禁词', '本群违禁词已清空', '违禁词');
      }
      if (!word || !['添加', '删除'].includes(operation)) return '请指定添加或删除及词条';
      await save({ words: operation === '添加' ? [...rules.words, word] : rules.words.filter(w => w !== word) });
      return result('违禁词', '本群违禁词已更新', '违禁词');
    }
    if (cmd === '刷屏设置') {
      if (!args.length) card = configCard(cmd, rules, false);
      if (!args.length) return rules.floodSeconds + ' 秒内允许 ' + rules.floodCount + ' 条，禁言 ' + rules.floodMute + ' 秒';
      if (args.length !== 3 || !args.every(x => /^\d+$/.test(x))) return '例如 /群管刷屏设置 10 8 600，表示 10 秒内发 8 条，禁言 600 秒';
      const [floodSeconds, floodCount, floodMute] = args.map(Number);
      await save({ floodSeconds, floodCount, floodMute });
      return brief(floodSeconds + ' 秒内发 ' + floodCount + ' 条将禁言 ' + floodMute + ' 秒', [shortcutButton('查看设置', cmd)]);
    }
    if (cmd === '验证状态') {
      const page = pageNumber(args[0]),
        size = 10;
      const states = ['pending', 'review', 'scheduled'];
      const batches = await Promise.all(states.map(state => records('challenges', { ...g, state, limit: 1 })));
      let skip = (page - 1) * size;
      const rows: Card['rows'] = [];
      for (const [i, batch] of batches.entries()) {
        if (skip >= batch.total) {
          skip -= batch.total;
          continue;
        }
        const { items } = await records('challenges', { ...g, state: states[i], offset: skip, limit: size - rows.length });
        for (const x of items)
          rows.push(
            field(
              x.name + ' · ' + x.userId,
              x.state === 'review' ? '需人工复核' : '剩余 ' + Math.max(0, Math.ceil((x.expiresAt - Date.now()) / 1000)) + ' 秒 / ' + x.remaining + ' 次'
            )
          );
        if (rows.length === size) break;
        skip = 0;
      }
      card = listCard(
        '验证状态',
        cmd,
        rows,
        page,
        batches.reduce((sum, b) => sum + b.total, 0),
        size,
        [shortcutButton('进群验证')]
      );
      return rows.map(x => x.label + ' ' + x.value).join('\n') || '没有待验证成员';
    }
    if (cmd === '重新验证' || cmd === '绕过验证') {
      const userId = await resolve(g, e, args, memberIndex);
      if (userId === u || !current()) return '不可操作此成员';
      const r = await (cmd === '重新验证' ? restartVerification : bypassVerification)({ ...g, userId, confirm: true }, actor, authorize);
      return result(cmd, r.state === 'passed' ? '已人工放行' : r.state === 'pending' ? '已重新发送验证题' : '发题未确认，请人工复核', '验证状态', userId);
    }
    if (cmd === '自动审批' && args.length) {
      if (auth !== 'owner') return '仅群主或机器人主人可调整平台自动审批';
      if (!['开启', '关闭', '开', '关'].includes(args[0])) return '开启请发 /群管自动审批 开启，关闭请发 /群管自动审批 关闭';
      const old = await getJoinPolicy(g);
      if (!current()) return '权限已变更';
      await setJoinPolicy({ ...g, id: old.id, enabled: args[0].startsWith('开'), confirm: true }, actor, authorize);
      return brief('自动审批已' + (args[0].startsWith('开') ? '开启' : '关闭'), [shortcutButton('查看策略', '自动审批')]);
    }
    if (['面板', '发言榜', '潜水榜', '自动审批'].includes(cmd)) {
      const view = cmd === '面板' ? 'panel' : cmd === '自动审批' ? 'policy' : cmd === '发言榜' ? 'ranking' : 'inactive';
      card = await getGroupCard({
        ...g,
        view,
        page: view === 'ranking' || view === 'inactive' ? pageNumber(args[1]) : 1,
        days: view === 'panel' || view === 'policy' ? 7 : Number(args[0] || 7)
      });
      if (view === 'policy' && auth !== 'owner') card.buttons = card.buttons.filter(b => b.type === 'command');
      if (rules.ownerApproval && auth !== 'owner') card.buttons = card.buttons.filter(b => b.command !== '入群申请');
      if (card.text) return brief(card.text, card.buttons.filter(b => b.command !== '面板'));
      if ((view === 'ranking' || view === 'inactive') && !card.rows.length) return brief('本页没有记录', card.buttons);
      return [card.title, card.subtitle, ...card.rows.map((x, i) => (card?.offset ?? 0) + i + 1 + '. ' + x.label + ' ' + x.value)].join('\n');
    }
    if (cmd === '查昵称') {
      const userId = await resolve(g, e, args, memberIndex);
      const history = await getNicknameHistory({ ...g, userId });
      const page = pageNumber(args[0]),
        entries = history.items.slice((page - 1) * 10, page * 10);
      card = listCard(
        '昵称历史',
        '查昵称 ' + userId,
        entries.map(x => field(x.name, x.at ? new Date(x.at).toLocaleString('zh-CN') : '旧版导入')),
        page,
        history.items.length,
        10,
        [],
        userId + ' · '
      );
      if (!history.enabled) card.subtitle += ' · 统计未开启';
      if (!history.items.length) return history.enabled ? '尚未记录该成员昵称' : '发言与昵称统计未开启';
      return [userId, ...entries.map(x => (x.at ? new Date(x.at).toLocaleString('zh-CN') : '旧版导入') + ' ' + x.name)].join('\n');
    }
    const page = ['管理员', '黑名单', '禁言状态', '成员', '入群申请'].includes(cmd) ? pageNumber(args[0]) : 1,
      offset = (page - 1) * 20;
    if (cmd === '管理员' || cmd === '黑名单') {
      const list = cmd === '管理员' ? rules.admins : rules.blacklist;
      const ids = list.slice(offset, offset + 20);
      card = listCard(
        cmd,
        cmd,
        ids.map(id => field(id, '')),
        page,
        list.length
      );
      return cmd + ' · 第 ' + page + ' 页\n' + (ids.join('\n') || '空');
    }
    if (cmd === '平台黑名单') {
      const { items, next } = await listPlatformBlacklist({ ...g, after: args[0] });
      const buttons = args[0] ? [shortcutButton('首页', cmd)] : [];
      buttons.push(shortcutButton('刷新', args[0] ? cmd + ' ' + args[0] : cmd));
      if (next && !/\s/.test(next)) buttons.push(shortcutButton('下一页', cmd + ' ' + next));
      card = {
        title: cmd,
        subtitle: '本页 ' + items.length + ' 人',
        layout: 'list',
        rows: items.map(x => field(x.name, x.userId)),
        buttons: [...buttons, panel]
      };
      return items.map(x => x.name + ' ' + x.userId).join('\n') || '平台黑名单为空';
    }
    if (cmd === '禁言状态') {
      const state = await getGroupMuteState(g);
      const mode = { none: '关闭', always: '开启', schedule: '定时' }[state.mode] || '未知';
      card = listCard(
        cmd,
        cmd,
        state.members.slice(offset, offset + 20).map(x => field(x.name, x.userId + ' · ' + x.expiresAt)),
        page,
        state.members.length,
        20,
        [],
        '全员禁言 ' + mode + ' · '
      );
      return [
        '全员禁言 ' + ({ none: '关闭', always: '开启', schedule: '定时' }[state.mode] || '未知'),
        ...state.members.slice(offset, offset + 20).map(x => x.name + ' ' + x.userId + ' ' + x.expiresAt)
      ].join('\n');
    }
    if (cmd === '刷新成员') {
      indexes.delete(memberIndex);
      refreshGroup(g, g.groupId, true);
      return result('刷新成员', '已请求刷新成员', '成员');
    }
    if (cmd === '成员') {
      const { rows, partial } = await platform.fetchList(g, 'members', g.groupId, undefined, true);
      card = listCard(
        '群成员',
        cmd,
        rows.slice(offset, offset + 20).map(x => field(x.name, x.id)),
        page,
        rows.length,
        20,
        [shortcutButton('刷新成员')],
        partial ? '部分名单 · ' : ''
      );
      saveIndex(
        memberIndex,
        offset,
        rows.slice(offset, offset + 20).map(x => x.id)
      );
      return (
        rows
          .slice(offset, offset + 20)
          .map((x, i) => '#' + (offset + i + 1) + ' ' + x.name + ' ' + x.id)
          .join('\n') || '暂无成员'
      );
    }
    if (cmd === '入群申请') {
      const size = rules.cards && rules.requestButtons && profile.official ? 3 : 10;
      const r = await records('requests', { ...g, state: 'pending', limit: size, offset: (page - 1) * size });
      saveIndex(
        requestIndex,
        (page - 1) * size,
        r.items.map(x => x.id)
      );
      card = {
        offset: (page - 1) * size,
        title: '入群申请',
        subtitle: '待审批 ' + r.total + ' 人 · 第 ' + page + ' 页 · 操作前请核对申请人',
        rows: r.items.map(x => ({ label: x.name, value: x.userId })),
        buttons: !rules.requestButtons
          ? []
          : r.items.slice(0, 5).flatMap((x, i) => [
              callback('同意 ' + ((page - 1) * size + i + 1), '同意 ' + x.id),
              callback('拒绝 ' + ((page - 1) * size + i + 1), '拒绝 ' + x.id)
            ])
      };
      const nav = pages(cmd, page, r.total, size);
      if (card.buttons.length + nav.length > 10) card.buttons.splice(10 - 2 * Math.ceil(nav.length / 2));
      card.buttons.push(...nav);
      return r.items.map((x, i) => String((page - 1) * size + i + 1) + ' ' + x.name + ' ' + x.userId).join('\n') || '暂无待审批申请';
    }
    if (['同意', '通过', '拒绝'].includes(cmd))
      return result(
        '审批结果',
        (
          await decide(
            {
              ...g,
              id: /^\d{1,8}$/.test(args[0]) ? lookup(requestIndex, Number(args[0])) : args[0],
              approve: cmd !== '拒绝',
              reason: args.slice(1).join(' '),
              confirm: true
            },
            actor,
            undefined,
            authorize
          )
        ).state,
        '入群申请'
      );
    const clean = cleanupCommand.exec(cmd);
    if (clean) {
      const days = clean[1] === '从未' ? 0 : parseInt(clean[1]) || -1;
      if (cmd.startsWith('查看')) {
        const items = await listInactive({ ...g, days });
        if (!items.length) return '没有符合条件的成员';
        const page = pageNumber(args[0]);
        const batch = items.slice((page - 1) * 20, page * 20);
        if (!batch.length) return '本页没有成员，请重新查看首页';
        card = listCard(cmd.slice(2), cmd, batch.map(x => field(x.name, x.userId)), page, items.length, 20,
          [shortcutButton('预览清理', '清理' + cmd.slice(2))]);
        return [card.title, card.subtitle, ...batch.map(x => x.name + ' ' + x.userId)].join('\n');
      }
      const plan = await previewCleanup({ ...g, days }, actor);
      if (!plan.items.length) return '没有符合清理条件的成员';
      card = {
        title: cmd.slice(2),
        caption: '确认后将移出图中成员，5 分钟内有效。',
        layout: 'cleanup',
        subtitle: '符合条件 ' + plan.total + ' 人 · 本批 ' + plan.items.length + ' 人',
        rows: plan.items.map(x => field(x.name, x.userId)),
        buttons: plan.items.length ? [callback('确认清理', '确认清理 ' + plan.id), callback('取消清理', '取消清理 ' + plan.id)] : [panel]
      };
      return [
        '符合条件 ' + plan.total + ' 人，本批 ' + plan.items.length + ' 人',
        ...plan.items.map(x => x.name + ' ' + x.userId),
        plan.items.length ? '/群管确认清理 ' + plan.id + '\n五分钟内有效，取消请发 /群管取消清理 ' + plan.id : ''
      ].join('\n');
    }
    if (cmd === '确认清理' || cmd === '取消清理') {
      const result = await resolveCleanup({ ...g, id: args[0], execute: cmd === '确认清理', confirm: true }, actor, async () => !!(await permission()));
      if (result.cancelled) return '已取消清理';
      const failed = result.items.filter(x => x.state !== 'confirmed');
      const summary = '已移出 ' + (result.items.length - failed.length) + ' 人';
      if (!failed.length) return summary;
      card = {
        title: '未确认移出的成员',
        subtitle: '共 ' + failed.length + ' 人',
        caption: summary,
        layout: 'list',
        rows: failed.map(x => field(x.userId, stateText(x.state))),
        buttons: [shortcutButton('查看成员', '成员')]
      };
      return [summary, ...failed.map(x => x.userId + ' ' + stateText(x.state))].join('\n');
    }
    if (cmd === '全员禁言' || cmd === '解除全员禁言')
      return result(
        cmd,
        (await platformAction({ ...g, action: cmd === '全员禁言' ? 'muteAll' : 'unmuteAll', requestId: key, confirm: true }, actor, authorize)).state,
        '禁言状态'
      );
    if (!['授权', '撤权', '拉黑', '解除拉黑', '平台拉黑', '平台解除拉黑', '禁言', '解禁', '踢人'].includes(cmd)) return getGroupHelp(g).text;
    const target = await resolve(g, e, args, memberIndex);
    if (target === u || target === g.botId || !current()) throw Error('无法操作此成员');
    if (cmd === '授权' || cmd === '撤权') {
      if (auth !== 'owner') return '仅群主或机器人主人可授权';
      const updated = await setGroupAccess({ ...g, list: 'admins', userId: target, enabled: cmd === '授权', revision, confirm: true }, actor, authorize);
      expectedRevision = updated.revision;
      return result(cmd, cmd === '授权' ? '已设为本群管理员' : '已撤销本群管理权限', '管理员', target);
    }
    if (cmd.startsWith('平台'))
      return result(
        cmd,
        (await platformAction({ ...g, action: cmd === '平台拉黑' ? 'ban' : 'unban', userId: target, requestId: key, confirm: true }, actor, authorize)).state,
        '平台黑名单',
        target
      );
    if (cmd === '解除拉黑') {
      const updated = await setGroupAccess({ ...g, list: 'blacklist', userId: target, enabled: false, revision, confirm: true }, actor, authorize);
      expectedRevision = updated.revision;
      return result(cmd, '已解除本群拉黑', '黑名单', target);
    }
    if (exempt(g, target)) return '受保护成员';
    if (cmd === '拉黑') {
      if (!ordinaryMember(await groupPlatform.role(g, target))) return '无法确认普通成员身份';
      const updated = await setGroupAccess({ ...g, list: 'blacklist', userId: target, enabled: true, revision, confirm: true }, actor, authorize);
      expectedRevision = updated.revision;
    }
    const action = cmd === '禁言' ? 'mute' : cmd === '解禁' ? 'unmute' : 'kick';
    const state = await apply(
      g,
      target,
      target,
      cmd,
      action,
      action === 'mute' ? seconds(args[0]) : 0,
      key,
      // The incoming message identifies the operator, not the member being moderated.
      undefined,
      () => current() && (cmd !== '拉黑' || settings(g).rules.blacklist.includes(target)) && (!muteId || canUndo(g, target, muteId)),
      actor,
      undefined,
      async () => !!(await permission())
    );
    if (cmd === '禁言' && state === 'confirmed')
      return brief('已将 ' + target + ' 禁言 ' + seconds(args[0]) + ' 秒', [callback('解禁', '解禁 ' + target, key)]);
    if (cmd === '拉黑')
      return brief(target + ' 已加入本群黑名单，移出结果：' + stateText(state), [callback('解除拉黑', '解除拉黑 ' + target)]);
    return result(cmd, state, cmd === '踢人' ? '成员' : '禁言状态', target);
  }
  let reply: string;
  try {
    reply = await run();
    reply = reply.replace(/\b(confirmed|unconfirmed|skipped|duplicate|approved|rejected)\b/g, stateText);
  } catch (err) {
    card = undefined;
    reply = err instanceof Error && /^[\u4e00-\u9fa5]/.test(err.message) ? err.message : '操作失败，请检查权限和处置记录';
  }
  if (card && !card.text && !card.rows.length && (card.layout === 'list' || card.layout === 'words' || cmd === '入群申请' || cmd === '平台黑名单')) {
    const empty = cmd === '入群申请' ? '没有待处理的入群申请' : cmd === '禁言状态' ? reply :
      cmd === '违禁词' ? '本群还没有违禁词，可发送 /群管违禁词 添加 关键词' :
      cmd === '验证状态' ? '没有等待验证的成员' : card.title + '暂无记录';
    reply = brief(empty, card.buttons.filter(b => b.type === 'command' && b.command !== '面板' && !b.title.includes('下一页')));
  }
  if (card?.text && !card.buttons.length) card = undefined;
  if (card && !card.text && !card.rows.length && card.layout !== 'navigation') {
    reply = brief(reply || card.title + '暂无记录', card.buttons.filter(b => b.type === 'command' && b.command !== '面板'));
  }
  if (card && rules.cards && settings(g).rules.cards) await transport.send(g, card, e, u, authorize);
  else await groupPlatform.say(g, reply, e);
  return true;
}
