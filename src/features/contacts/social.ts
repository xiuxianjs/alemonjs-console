import { socialCapabilities, useGuildDirectory, ResultCode, type SocialDestination } from 'alemonjs';
import { config } from '../../app/config.js';
import { account, validId, hash, owner, type Account } from '../../infrastructure/storage.js';
import { pushCall, type PushRecord } from './push.js';
import { sql } from '../../infrastructure/sql.js';
import { platform, type Directory } from '../../infrastructure/platform.js';
import { mayManage } from '../moderation/index.js';
import { sync } from './index.js';
import { available } from './worker.js';

export type Push = Account & SocialDestination & { requestId: string; confirm: boolean; text: string };
type Status = { requestId: string; state: string };
const jobs = new Set<Promise<unknown>>();
let active = false;
export function enableSocial() {
  active = true;
}
export async function drainSocial() {
  active = false;
  await Promise.allSettled([...jobs]);
}
function allowed(caller?: string) {
  const apps = config().pushers;
  return !!caller && Array.isArray(apps) && apps.includes(caller);
}
function online(a: Account) {
  if (!available(a)) throw Error('机器人离线或账号不唯一');
}
const key = (a: Account, caller: string, id: string) => hash(owner(a), caller, id);
async function push(input: Push, caller: string): Promise<Status> {
  const a = account(input);
  const { text, requestId, scope, id: target, guildId, topic } = input;
  if (!allowed(caller) || !validId(requestId) || input.confirm !== true || typeof text !== 'string' || !text.trim() || text.length > 4000)
    throw Error('推送未授权或参数无效');
  const to = { scope, id: target, guildId, topic };
  const { pushes } = await sql();
  const previous = await pushes.findByPk(key(a, caller, requestId));
  if (previous) {
    if (previous.get('fingerprint') !== hash(scope, target, guildId, topic, text)) throw Error('推送编号冲突');
    return { requestId, state: String(previous.get('state')) };
  }
  const result = (await pushCall(
    'createPush',
    { ...a, targets: [to], blocks: [{ type: 'text', text }], requestId, confirm: true },
    caller
  )) as PushRecord;
  return { requestId, state: result.state === 'sending' ? 'pending' : result.state };
}
export const socialOps = {
  async getSocialCapabilities(input: Account) {
    const a = account(input);
    const { features, friendKind, groupKind, partial } = socialCapabilities(a.platform);
    return { ...a, features, friendKind, groupKind, partial, online: available(a) };
  },
  async syncContacts(input: Account & { kind: Directory; groupId?: string }, caller: string) {
    const a = account(input);
    const { kind, groupId } = input;
    if (
      !mayManage(caller) ||
      !['friends', 'groups', 'members'].includes(kind) ||
      !socialCapabilities(a.platform)[kind] ||
      (kind === 'members' ? !validId(groupId) : groupId !== undefined)
    )
      throw Error('不支持此同步或未授权');
    online(a);
    const check = () => online(a);
    const s = await sync(input, kind, () => platform.fetchList(a, kind, groupId, check), check);
    return { total: s.items.length, updatedAt: s.updatedAt, partial: !!s.partial };
  },
  async listPushChannels(input: Account & { guildId: string }) {
    const a = account(input);
    online(a);
    if (!validId(input.guildId) || !socialCapabilities(a.platform).channels) throw Error('账号不支持查询频道');
    const r = await useGuildDirectory({ Platform: a.platform, BotId: a.botId, GuildId: input.guildId })[0].channels();
    if (r.code !== ResultCode.Ok || !r.data) throw Error('无法读取文字频道');
    return { partial: r.data.partial, items: r.data.items.filter((x) => x.text).map(({ id, name }) => ({ id, name })) };
  },
  pushMessage: push,
  async getPushReceipt(input: Account & { requestId: string }, caller: string): Promise<Status> {
    if (!allowed(caller) || !validId(input.requestId)) throw Error('未授权');
    const { pushes } = await sql();
    const row = await pushes.findByPk(key(account(input), caller, input.requestId));
    if (row) return { requestId: input.requestId, state: String(row.get('state')) };
    try {
      const record = (await pushCall('getPush', input, caller)) as PushRecord;
      return { requestId: input.requestId, state: record.state === 'sending' ? 'pending' : record.state };
    } catch (err) {
      if ((err as { status?: number }).status === 404) return { requestId: input.requestId, state: 'unknown' };
      throw err;
    }
  }
};
const text = { type: 'string' as const },
  id = { ...text, minLength: 1, maxLength: 256 },
  bool = { type: 'boolean' as const },
  num = { type: 'integer' as const };
const who = { platform: id, botId: id },
  receipt = { requestId: id, state: text };
function obj<T extends object>(properties: T, required = Object.keys(properties)) {
  return { type: 'object' as const, additionalProperties: false as const, properties, required };
}
const meta = {
  getSocialCapabilities: [
    '查询账号的通讯录和主动推送能力',
    obj(who),
    obj({ ...who, features: { type: 'array' as const, items: text }, online: bool, partial: bool, friendKind: text, groupKind: text })
  ],
  syncContacts: [
    '刷新通讯录快照',
    obj({ ...who, kind: { ...text, enum: ['friends', 'groups', 'members'] }, groupId: id }, ['platform', 'botId', 'kind']),
    obj({ total: num, updatedAt: num, partial: bool })
  ],
  listPushChannels: [
    '列出服务器可推送的文字频道',
    obj({ ...who, guildId: id }),
    obj({ partial: bool, items: { type: 'array' as const, items: obj({ id, name: text }) } })
  ],
  pushMessage: [
    '向明确目标主动推送文字，要求 pushers 授权、确认及唯一请求编号',
    obj(
      {
        ...who,
        scope: { ...text, enum: ['user', 'group', 'channel'] },
        id,
        guildId: id,
        topic: id,
        text: { ...text, minLength: 1, maxLength: 4000 },
        requestId: id,
        confirm: bool
      },
      ['platform', 'botId', 'scope', 'id', 'text', 'requestId', 'confirm']
    ),
    obj(receipt)
  ],
  getPushReceipt: ['查询本插件的推送回执', obj({ ...who, requestId: id }), obj(receipt)]
} as const;
export const socialActions = Object.fromEntries(
  (Object.keys(meta) as (keyof typeof meta)[]).map((method) => {
    const [description, inputSchema, outputSchema] = meta[method];
    return [
      method,
      {
        description,
        inputSchema,
        outputSchema,
        effect: method === 'pushMessage' || method === 'syncContacts' ? ('write' as const) : ('read' as const),
        authorize: (_: unknown, { callerApp }: { callerApp?: string }) =>
          method === 'getSocialCapabilities' ||
          (method === 'syncContacts'
            ? mayManage(callerApp)
            : method === 'listPushChannels'
            ? allowed(callerApp) || mayManage(callerApp)
            : allowed(callerApp)),
        handler: (input: unknown, { callerApp }: { callerApp?: string }) => {
          if (!active) throw Error('服务未就绪');
          const task = socialOps[method](input as never, callerApp ?? '').finally(() => jobs.delete(task));
          jobs.add(task);
          return task;
        }
      }
    ];
  })
);
