import { socialContacts } from '../../infrastructure/social-contacts.js';
import { captureSync, failedSync } from './sync-log.js';
import { knownDirectory, mergedDirectory, listManualContacts } from './manual.js';
import { captureNames } from '../groups/stats.js';
import { account, key, page, save, type Contact, type Kind, type Snapshot } from '../../infrastructure/storage.js';

export type Query = { recentScope?: Contact['scope']; platform: string; botId: string; groupId?: string; search?: string; offset?: number; limit?: number };
export async function list(kind: Kind, query: Query, panel = false) {
  const a = account(query);
  const { search = '', offset = 0, limit = 50 } = query;
  if (
    typeof search !== 'string' ||
    search.length > 256 ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 200
  )
    throw Error('查询参数无效');
  if (kind === 'friends' || kind === 'groups') {
    const book = await listManualContacts(a);
    if (panel || book[kind].length) {
      const snapshot = panel ? await knownDirectory(a, kind, undefined, book, true) : await mergedDirectory(a, kind, undefined, book);
      const stats = panel ? socialContacts.summarize(snapshot.items) : undefined;
      const q = search.trim().toLowerCase();
      const items = snapshot.items.filter(x => !q || [x.id, x.name, x.note].some(s => s.toLowerCase().includes(q)));
      return { ...snapshot, ...(panel ? { stats } : {}), total: items.length, offset, limit, items: items.slice(offset, offset + limit) };
    }
  }
  const result = await page(a, kind, query.groupId ?? '', search, offset, limit, query.recentScope);
  if (panel && kind === 'recent')
    for (const item of result.items) {
      const to = item.destination;
      if (to && !to.topic) item.reach = socialContacts.get(a, to)?.reach;
    }
  return result;
}

const inflight = new Map<string, Promise<{ snapshot: Snapshot; groupIds: string[] }>>();
export async function sync(...args: Parameters<typeof syncBatch>) {
  return (await syncBatch(...args)).snapshot;
}
export function syncBatch(
  query: Query,
  kind: 'friends' | 'groups' | 'members',
  fetchRows: () => Promise<Contact[] | { rows: Contact[]; partial: boolean }>,
  check = () => {},
  source: 'auto' | 'panel' | 'plugin' = 'auto',
  app?: string
) {
  const a = account(query);
  const id = key(a, kind, query.groupId);
  const pending = inflight.get(id);
  if (pending) return pending;
  const task = (async () => {
    // A relationship event during a paginated fetch takes precedence over the old roster.
    const started = Date.now();
    const batch = await fetchRows();
    const { rows, partial } = Array.isArray(batch) ? { rows: batch, partial: false } : batch;
    check();
    if (!Array.isArray(rows)) throw Error('列表格式异常');
    const unique = new Map<string, Contact>();
    for (const row of rows) {
      if (!row || typeof row.id !== 'string' || !row.id.trim()) throw Error('联系人 ID 无效');
      unique.set(row.id, {
        ...(kind === 'members' ? { protected: row.protected === true } : {}),
        ...(row.role ? { role: row.role } : {}),
        id: row.id,
        name: String(row.name || row.id),
        note: String(row.note || '')
      });
    }
    const snapshot = await save(
      {
        ...a,
        kind,
        partial,
        ...(kind === 'members' ? { groupId: query.groupId } : {}),
        updatedAt: Date.now(),
        items: [...unique.values()]
      },
      false,
      kind === 'members' ? undefined : captureSync({ ...a, kind }, source, app, partial ? new Set(unique.keys()) : undefined),
      check
    );
    if (kind !== 'members') socialContacts.recordSnapshot(a, kind, [...unique.values()], started, { complete: !partial });
    if (kind === 'members')
      await captureNames({ ...a, groupId: query.groupId! }, [...unique.values()]).catch(() =>
        console.warn('[alemonjs-console] 昵称同步失败')
      );
    // A partial snapshot also contains retained history. Only schedule members for groups in this response.
    return { snapshot, groupIds: kind === 'groups' ? [...unique.keys()] : [] };
  })()
    .catch(async (error) => {
      if (kind !== 'members' && (error as { name?: string } | null)?.name !== 'AbortError')
        await failedSync({ ...a, kind }, source, app, error).catch(() => console.warn('[alemonjs-console] 同步失败记录保存失败'));
      throw error;
    })
    .finally(() => inflight.delete(id));
  inflight.set(id, task);
  return task;
}
export async function drain() {
  await Promise.allSettled(inflight.values());
}
