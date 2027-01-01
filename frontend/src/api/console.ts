import type { Workflow } from '@/contracts/workflow';
export type { Predicate, Workflow, FlowReport, Trigger, FlowSample, Condition, Operation, Destination } from '@/contracts/workflow';
import type { CommandPermission } from '@/contracts/console-permission';
export type { CommandPermission } from '@/contracts/console-permission';
import type { ReplyBlock } from '@/contracts/console-design';
export type { MarkdownPart, ReplyBlock, CanvasLayer, ReplyCanvas } from '@/contracts/console-design';
import { type RuntimeApp } from './runtime';

export type Rule = {
  permission?: CommandPermission;
  blocks?: ReplyBlock[];
  trigger: string;
  aliases: string[];
  enabled: boolean;
  text: string;
  image: string;
  help: boolean;
  automatic: boolean;
};
export type Plugin = {
  location: { main: boolean; fragments: string[] } | null;
  name: string;
  order: number;
  enabled: boolean;
  prefix: string;
  fields: { key: string; title: string; value: Value; type: string; secret: boolean; required: boolean }[];
  channelMentionOnly?: boolean;
};
export type Value = string | number | boolean | null;
export type EventReply = { event: string; enabled: boolean; forward: boolean; blocks: ReplyBlock[] };
type ReplyMigration = { pending: boolean; record?: { id: string; time: number; count: number; removed: boolean } };
export type State = {
  migration?: Record<'commands' | 'events', ReplyMigration>;
  groupReplies?: import('../../../src/reply-conflicts').GroupReplies;
  legacyPending?: Record<'commands' | 'events', boolean>;
  eventNames: Record<string, string>;
  responses: EventReply[];
  revision: string;
  workflowError: string;
  configuredHooks: string[];
  workflows: Workflow[];
  actions: { id: string; app: string; title: string; example: string }[];
  timezone: string;
  fields: { path: string; title: string; initial: Value; options?: string[]; hint: string; restart?: boolean }[];
  values: Record<string, Value>;
  apps: Plugin[];
  exportablePlugins: string[];
  rules: Rule[];
  runtime: RuntimeApp[];
  variables: { key: string; title: string; example: string }[];
  permissions: Record<string, CommandPermission>;
  commands: { id: string; app: string; trigger: string; kind: string; description?: string }[];
  assets: string[];
  uploaded?: string;
  movedCount?: number;
};
export class AdminError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export const operationsUrl = (path: string) => './api/' + path;

export async function admin<T = State>(sessionId: string, path = 'state', revision = '', body?: unknown): Promise<T> {
  const file = body instanceof File;
  const res = await fetch(operationsUrl(path), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'X-Panel-Session': sessionId, 'X-Console-Revision': revision, 'Content-Type': file ? 'application/octet-stream' : 'application/json' },
    body: file ? body : JSON.stringify(body),
    keepalive: path==='chat-state' && new Blob([JSON.stringify(body)]).size<60000,
    signal: AbortSignal.timeout(45000)
  });
  if (res.status === 401) throw new AdminError('请返回框架控制台重新登录', 401);
  if (!res.headers.get('content-type')?.includes('application/json')) throw Error('请检查服务版本及代理路径');
  const result = await res.json();
  if (!res.ok) throw new AdminError(result.message, res.status);
  return result.data;
}
