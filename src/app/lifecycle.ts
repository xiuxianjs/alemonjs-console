import {clearRequests} from '../features/contacts/management.js';
import { startPushes, stopPushes } from '../features/contacts/push.js';
import { enableSocial, drainSocial } from '../features/contacts/social.js';
import { enableApi, drainApi } from '../features/groups/api.js';
import { startEngine, stopEngine } from '../features/groups/engine.js';
import { loadRules } from '../features/groups/rules.js';
import { config } from './config.js';
import { startWorker, stopWorker } from '../features/contacts/worker.js';
import { settleOperations, flushActivity } from '../features/moderation/index.js';
import { sql, close } from '../infrastructure/sql.js';
import { migrateLegacy } from '../infrastructure/storage.js';
let activityTimer: NodeJS.Timeout | undefined;
import { drain } from '../features/contacts/index.js';
import { account, key, read, save, type Account, type Contact } from '../infrastructure/storage.js';

type Batch = { a: Account; rows: Map<string, Contact> };
const batches = new Map<string, Batch>();
let timer: NodeJS.Timeout | undefined;
let writing = Promise.resolve();
let stopped = false;
export function remember(input: Account, scope: 'user' | 'group', id: string, name: string) {
  if (stopped || !id || id.length > 256) return;
  const a = account(input);
  const k = key(a, 'recent');
  const batch = batches.get(k) ?? { a, rows: new Map<string, Contact>() };
  const target = scope + ':' + id;
  const previous = batch.rows.get(target);
  batch.rows.delete(target);
  batch.rows.set(target, {
    scope,
    id,
    name: name || previous?.name || id,
    note: '',
    lastSeen: Date.now(),
    count: (previous?.count ?? 0) + 1
  });
  if (batch.rows.size > 500) batch.rows.delete(batch.rows.keys().next().value!);
  batches.set(k, batch);
  timer ??= setTimeout(flush, 3000).unref();
}
export function flush() {
  clearTimeout(timer);
  timer = undefined;
  const work = [...batches.values()];
  batches.clear();
  writing = writing.then(async () => {
    for (const { a, rows } of work) {
      try {
        const snapshot = await read(a, 'recent');
        const merged = new Map(snapshot.items.map((row) => [row.scope + ':' + row.id, row]));
        for (const [target, row] of rows) {
          const old = merged.get(target);
          merged.delete(target);
          merged.set(target, { ...row, count: (old?.count ?? 0) + (row.count ?? 0) });
        }
        await save({
          ...snapshot,
          updatedAt: Date.now(),
          items: [...merged.values()].sort((a, b) => b.lastSeen! - a.lastSeen!).slice(0, 500)
        });
      } catch {
        console.warn('[alemonjs-console] 最近会话写入失败，请检查 db.filesDir');
      }
    }
  });
  return writing;
}
export const lifecycle = {
  async onReady() {
    try {
      await sql();
      await migrateLegacy();
      await loadRules();
      await startWorker();
      await startEngine();
      enableApi();
      await startPushes();
      enableSocial();
    } catch (error) {
      await stopEngine();
      await stopWorker();
      await close();
      throw error;
    }
    if (config().activity)
      activityTimer = setInterval(
        () => void flushActivity().catch(() => console.warn('[alemonjs-console] 成员活跃记录写入失败')),
        5000
      ).unref();
    stopped = false;
  },
  async onDispose() {
    stopped = true;
    clearRequests();
    clearInterval(activityTimer);
    await Promise.all([drainApi(), drainSocial()]);
    await stopPushes();
    await stopEngine();
    await stopWorker();
    try {
      await Promise.all([flush(), drain(), settleOperations(), flushActivity()]);
    } finally {
      await close();
    }
  }
};
export function recentEnabled() {
  return config().recent === true;
}
