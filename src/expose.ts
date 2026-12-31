import { pushActions } from './features/contacts/push.js';
import { socialActions } from './features/contacts/social.js';
import { groupActions } from './features/groups/api.js';
import { mayManage, moderate, type Command } from './features/moderation/index.js';
import { Expose } from 'alemonjs';
import { list, type Query } from './features/contacts/index.js';
import type { Kind } from './infrastructure/storage.js';
const text = { type: 'string' as const };
const id = { ...text, minLength: 1, maxLength: 256 };
const number = { type: 'integer' as const, minimum: 0 };
const page = { offset: number, limit: { type: 'integer' as const, minimum: 1, maximum: 200 } };
const owner = { platform: id, botId: id };
const object = { type: 'object' as const, additionalProperties: false as const };
const inputSchema = { ...object, properties: { ...owner, ...page, search: { ...text, maxLength: 256 } }, required: ['platform', 'botId'] };
const row = {
  ...object,
  properties: {
    id: text,
    name: text,
    note: text,
    server: { type: 'boolean' as const },
    manual: { type: 'boolean' as const },
    role: text,
    scope: text,
    lastSeen: number,
    count: number
  },
  required: ['id', 'name', 'note']
};
const outputSchema = {
  ...object,
  properties: {
    ...owner,
    ...page,
    kind: text,
    groupId: id,
    partial: { type: 'boolean' as const },
    updatedAt: number,
    total: number,
    items: { type: 'array' as const, items: row }
  },
  required: ['platform', 'botId', 'offset', 'limit', 'kind', 'updatedAt', 'total', 'items']
};
function action(kind: Kind, label: string) {
  return {
    description: '查询' + label + '快照。传入 platform、botId，可选 search、offset、limit。updatedAt 为 0 表示暂无数据。',
    effect: 'read' as const,
    inputSchema:
      kind === 'members'
        ? { ...inputSchema, properties: { ...inputSchema.properties, groupId: id }, required: [...inputSchema.required, 'groupId'] }
        : inputSchema,
    outputSchema,
    handler: (input: unknown) => list(kind, input as Query)
  };
}
export const expose = Expose.create().provide({
  name: 'alemonjs-console',
  version: '0.3.0',
  description: '运营控制台通讯录与群管',
  actions: {
    ...pushActions,
    ...socialActions,
    ...groupActions,
    listMembers: action('members', '群成员'),
    moderateMember: {
      effect: 'write',
      description: '禁言、解除禁言或移出成员。仅允许已授权插件显式确认后执行，同一请求编号不会重复执行。',
      inputSchema: {
        ...object,
        properties: {
          ...owner,
          groupId: id,
          userId: id,
          operation: { ...text, enum: ['mute', 'unmute', 'kick'] },
          seconds: number,
          confirm: { type: 'boolean' },
          requestId: id
        },
        required: ['platform', 'botId', 'groupId', 'userId', 'operation', 'requestId', 'confirm']
      },
      outputSchema: { ...object, properties: { requestId: id, state: text }, required: ['requestId', 'state'] },
      authorize: (_, context) => mayManage(context.callerApp),
      handler: (input, context) => moderate(input as Command, context.callerApp!)
    },
    listFriends: action('friends', '好友'),
    listGroups: action('groups', '群聊'),
    listRecent: action('recent', '最近会话')
  }
});
