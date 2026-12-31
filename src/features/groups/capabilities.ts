import { useGuild } from 'alemonjs';
import { available } from '../contacts/worker.js';
import { group, type Group } from './rules.js';
import { readBot } from './details.js';
import { context, groupPlatform, supportsWelcomeMention } from './platform.js';
import { support, isChannel } from './support.js';

export type GroupCapability = {
  key:
    | 'directory'
    | 'botInfo'
    | 'rules'
    | 'stats'
    | 'chat'
    | 'recall'
    | 'welcomeMention'
    | 'verification'
    | 'buttons'
    | 'approval'
    | 'mute'
    | 'muteAll'
    | 'muteState'
    | 'kick'
    | 'blacklist'
    | 'syncRequests'
    | 'policy'
    | 'rename'
    | 'card'
    | 'title'
    | 'admin'
    | 'roomMembers'
    | 'roomInfo'
    | 'roomMember'
    | 'roomDelete'
    | 'roomPins'
    | 'roomMuteAll'
    | 'tgAdmin'
    | 'messageAdmin'
    | 'channels'
    | 'roles'
    | 'voiceMute'
    | 'timeout'
    | 'serverBan'
    | 'serverKick'
    | 'serverCard'
    | 'serverRename'
    | 'memberSearch'
    | 'legacy';
  label: string;
  source: 'native' | 'derived' | 'local';
  status: 'available' | 'offline' | 'denied' | 'unknown';
  reason: string;
};
export type GroupCapabilities = Group & { online: boolean; protocol: string; role: string; items: GroupCapability[] };
export async function getGroupCapabilities(input: Group): Promise<GroupCapabilities> {
  const g = group(input);
  const p = support(g.platform);
  const { official, extended, managed, directory, v12, events, guild, douyin, approval } = p;
  const online = available(g);
  const live =
    online && (p.telegram || v12)
      ? await useGuild(context(g))[0]
          .capabilities()
          .catch(() => undefined)
      : undefined;
  if (official && (await isChannel(g))) return { ...g, online, role: 'unknown', protocol: 'QQ 频道', items: [] };
  const [bot, buttons] = await Promise.all([
    online && managed ? readBot(g).catch(() => undefined) : undefined,
    online && official ? groupPlatform.buttons(g, context(g)).catch(() => false) : false
  ]);
  const role = bot?.role || 'unknown';
  const owner = ['owner', '群主'].includes(role);
  const admin = owner || ['admin', '管理员'].includes(role);
  const ordinary = ['member', 'ordinary', 'normal', '成员'].includes(role);
  const items: GroupCapability[] = [];
  function add(
    key: GroupCapability['key'],
    label: string,
    supported: boolean,
    source: GroupCapability['source'] = 'native',
    permission = 'read'
  ) {
    if (!supported) return;
    let status: GroupCapability['status'] = 'available',
      reason = '';
    if (source !== 'local') {
      if (!online) {
        status = 'offline';
        reason = '账号离线或无法唯一定位';
      } else if (permission === 'owner' && !owner) {
        status = admin || ordinary ? 'denied' : 'unknown';
        reason = '需要核实机器人为群主';
      } else if (permission === 'admin' && !admin) {
        status = ordinary ? 'denied' : 'unknown';
        reason = ordinary ? '机器人不是群管理员' : '机器人权限待核实';
      }
    }
    if (key === 'kick' && bot?.removal !== undefined) {
      status = bot.removal ? 'available' : 'denied';
      reason = bot.removal ? '' : '平台未授权移出成员';
    }
    if (key === 'muteState' && extended && online) {
      status = 'unknown';
      reason = '查询时核实成员返回字段';
    }
    if (online && permission === 'platform') {
      status = 'unknown';
      reason = '提交时由平台核验权限';
    }
    items.push({ key, label, source, status, reason });
  }
  add('roomMembers', p.telegram ? '管理员列表' : '频道成员（可能不完整）', p.room);
  add('roomInfo', '群或频道资料', p.groupInfo);
  add('roomMember', '查询成员', p.memberInfo);
  add('roomDelete', '删除消息', p.deleteMessage, 'native', 'platform');
  add('roomMuteAll', '全员禁言', p.telegram && !!live?.muteAll, 'native', 'platform');
  add('roomPins', '消息置顶与取消', p.pins, 'native', 'platform');
  add('tgAdmin', '管理员与头衔', p.telegram, 'native', 'platform');
  add('directory', '群资料与成员', directory);
  add('botInfo', '机器人身份', managed, official ? 'native' : 'derived');
  add('rules', managed ? '分群规则与本地黑名单' : '分群规则与警告', events, 'local');
  add('legacy', '旧群管迁移', managed, 'local');
  add('memberSearch', '实时搜索成员', p.memberSearch);
  add('messageAdmin', '消息置顶与删除', g.platform === 'discord', 'native', 'platform');
  add('channels', '文字频道管理', guild, 'native', 'platform');
  add('roles', '身份组管理', p.roles, 'native', 'platform');
  add(
    'serverRename',
    douyin || p.room ? '修改群名' : '修改服务器名称',
    p.rename || douyin || g.platform === 'discord',
    'native',
    'platform'
  );
  add('serverCard', '修改服务器昵称', guild, 'native', 'platform');
  add('serverKick', p.room ? '移出成员' : '移出服务器', p.kick || guild, 'native', 'platform');
  add('serverBan', '封禁与解除封禁', p.ban || guild, 'native', 'platform');
  add('voiceMute', '麦克风禁言与解除', p.voiceMute, 'native', 'platform');
  add('timeout', '限时禁言与解除', !managed && p.mute, 'native', 'platform');
  add('stats', '发言统计与昵称历史', events, 'local');
  add('chat', '聊天管理与卡片', events);
  add('recall', '撤回群管回复', events && p.recall);
  add('welcomeMention', '欢迎语提及新成员', online && events && p.joinEvents && (await supportsWelcomeMention(g)));
  add('verification', '文字入群验证', events && p.joinEvents);
  add('buttons', '交互按钮', buttons);
  add('approval', '事件申请审批', approval, 'native', douyin ? 'platform' : 'admin');
  add('mute', '成员禁言', managed, 'native', 'admin');
  add('muteAll', '全员禁言', managed, 'native', 'admin');
  add('muteState', official ? '完整禁言状态' : '成员禁言时间（依赖返回字段）', managed, official ? 'native' : 'derived');
  add('kick', '移出成员与清理', managed, 'native', 'admin');
  add('blacklist', '平台黑名单', official, 'native', 'admin');
  add('syncRequests', '补录平台申请', official, 'native', 'admin');
  add('policy', '平台审批策略', official, 'native', 'admin');
  const canRename = v12 && !!live?.rename;
  add('rename', '修改群名', extended || canRename, 'native', canRename ? 'platform' : 'admin');
  add('card', '修改成员名片', extended, 'native', 'admin');
  add('title', '设置专属头衔', extended, 'native', 'owner');
  add('admin', '设置平台管理员', extended, 'native', 'owner');
  return { ...g, online, role, protocol: p.protocol, items };
}
