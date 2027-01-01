import { fallbackContacts } from '../../infrastructure/social-contacts.js';
import { support } from './support.js';
import { useGuildDirectory, ResultCode, useGuild, useMessage } from 'alemonjs';
import { group, directory, type Group } from './rules.js';
import { context, groupPlatform } from './platform.js';
import { validId, hash } from '../../infrastructure/storage.js';
import { available, refreshGroup } from '../contacts/worker.js';
import { sql, write } from '../../infrastructure/sql.js';
import { base } from './records.js';

function online(input: Group) {
  const g = group(input);
  if (!available(g)) throw Error('机器人未就绪或账号不明确');
  return g;
}
export async function getGroupInfo(input: Group) {
  const g = online(input);
  const r = await useGuildDirectory(context(g))[0].info();
  if (r.code !== ResultCode.Ok || !r.data) throw Error('平台未返回群资料');
  return r.data;
}
export async function readBot(input: Group) {
  const g = online(input);
  if (!support(g.platform).official) {
    if (!support(g.platform).events) throw Error('平台不支持机器人角色查询');
    const info = await groupPlatform.info(g, g.botId);
    return { removal: undefined, role: info.role || 'unknown', receiveMode: '', proactive: 'unknown', permissions: [] as string[] };
  }
  const started = Date.now();
  const r = await useGuild(context(g))[0].botInfo({ guildId: g.groupId });
  if (r.code !== ResultCode.Ok || !r.data) throw Error('平台未返回机器人权限');
  const x = r.data as any;
  const enabled=x.allowsProactiveMessages??x.AllowProactiveMessages;
  if (typeof enabled === 'boolean') fallbackContacts?.recordPermission(g, g.groupId, enabled, started);
  return {
    removal: (x.adminPermissions as { permission: string; authorized: boolean }[] | undefined)?.find(
      (p) => p.permission === 'remove_member'
    )?.authorized,
    role: String(x.role ?? x.Role ?? ''),
    receiveMode: String(x.receiveMode ?? x.ReceiveMode ?? ''),
    proactive: typeof enabled !== 'boolean' ? 'unknown' : enabled ? 'yes' : 'no',
    permissions: (x.adminPermissions ?? []).filter((p: any) => p.authorized === true).map((p: any) => String(p.permission)) as string[]
  };
}
export async function getGroupBotInfo(input: Group) {
  const { removal, ...bot } = await readBot(input);
  return bot;
}
export async function getGroupMember(input: Group & { userId: string }) {
  const g = online(input);
  if (!validId(input.userId)) throw Error('成员 ID 无效');
  return { userId: input.userId, ...(await groupPlatform.info(g, input.userId)) };
}
export async function refreshGroupMembers(input: Group) {
  const g = online(input);
  refreshGroup(g, g.groupId, true);
  return { queued: true };
}
const last = new Map<string, { id: string; channelId: string; at: number }>();
export function clearReplies() {
  last.clear();
}
export function rememberReply(g: Group, receipts: readonly any[], channelId = g.groupId) {
  const r = receipts.find((x) => x.code === ResultCode.Ok);
  if (!r) return;
  const key = directory(g),
    id = String(
      r.data?.id ??
        r.data?.msg_id ??
        r.data?.data?.msg_id ??
        r.data?.data?.id ??
        r.data?.serverMessageId ??
        r.data?.MessageId ??
        r.data?.message_id ??
        r.data?.message_seq ??
        r.data?.data?.message_id ??
        r.data?.data?.message_seq ??
        ''
    );
  last.delete(key);
  if (!validId(id)) return;
  if (last.size >= 2000) last.delete(last.keys().next().value!);
  last.set(key, { id, channelId, at: Date.now() });
}
export async function recallGroupReply(input: Group & { confirm: boolean }, actor: string, authorize: () => void = () => {}) {
  const g = online(input),
    key = directory(g),
    record = last.get(key);
  if (input.confirm !== true || !record || Date.now() - record.at > 120000) throw Error('没有两分钟内可撤回的群管回复');
  last.delete(key);
  const { logs } = await sql(),
    id = hash(key, 'recall', record.id);
  await write(() =>
    logs.create({ ...base(g, id, g.botId, '群管机器人', '撤回最近一条群管回复'), actor, action: 'recall', seconds: 0, state: 'processing' })
  );
  let state = 'skipped';
  try {
    authorize();
    if (!available(g)) return { id, state };
    state = 'unconfirmed';
    if (
      (await useMessage({ ...context(g), ChannelId: record.channelId })[0].delete({ messageId: record.id })).code === ResultCode.Ok
    )
      state = 'confirmed';
  } finally {
    await write(() => logs.update({ state, updatedAt: Date.now() }, { where: { id } }));
  }
  return { id, state };
}
