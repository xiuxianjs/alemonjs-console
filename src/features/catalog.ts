import { migrationState } from '../reply-migration.js';
import {content} from '../engine/storage.js';
import {eventReplies} from '../engine/event-replies.js';
import {flows} from '../engine/workflow-store.js';
import { check } from 'alemonjs/panel';
export type CatalogQuery = {
  kind: 'commands' | 'events' | 'workflows';
  enabled?: boolean;
  search?: string;
  offset?: number;
  limit?: number;
};
export type CatalogItem =
  | { kind: 'commands'; trigger: string; aliases: string[]; enabled: boolean }
  | { kind: 'events'; event: string; enabled: boolean; forward: boolean }
  | { kind: 'workflows'; id: string; name: string; enabled: boolean; trigger: 'timer' | 'webhook'; steps: number };

export function consoleCatalog({ kind, enabled, search = '', offset = 0, limit = 50 }: CatalogQuery) {
  check(['commands', 'events', 'workflows'].includes(kind), '无效目录');
  check((enabled === undefined || typeof enabled === 'boolean') && typeof search === 'string' && search.length <= 256, '筛选条件无效');
  check(Number.isSafeInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit > 0 && limit <= 200, '分页范围无效');
  const entries: CatalogItem[] =
    kind === 'commands'
      ? (migrationState('commands').pending ? [] : content(true).rules).map(({ trigger, aliases, enabled }) => ({ kind, trigger, aliases: [...aliases], enabled }))
      : kind === 'events'
      ? (migrationState('events').pending ? [] : [...eventReplies(true).values()]).map(({ event, enabled, forward }) => ({ kind, event, enabled, forward }))
      : flows(true).map(({ id, name, enabled, trigger, steps }) => ({
          kind,
          id,
          name,
          enabled,
          trigger: trigger.kind,
          steps: steps.length
        }));
  const query = search.trim().toLowerCase();
  const rows = entries.filter((item) => {
    if (enabled !== undefined && item.enabled !== enabled) return false;
    if (!query) return true;
    const fields =
      item.kind === 'commands' ? [item.trigger, ...item.aliases] : item.kind === 'events' ? [item.event] : [item.name, item.id];
    return fields.some((v) => v.toLowerCase().includes(query));
  });
  return { kind, offset, limit, total: rows.length, items: rows.slice(offset, offset + limit) };
}
