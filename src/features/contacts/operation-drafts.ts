import { check, validateSocialBlocks } from 'alemonjs/panel';
import { hash, validId } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { get, put } from './settings.js';

type Draft = { id: string; revision: number; updatedAt: number; value: unknown };
export async function manageDrafts(actor: string, method: string, input: Draft & { account?: string; accountsOnly?: boolean }, authorize: () => void) {
  const key = hash('push-drafts-v1', actor);
  const account = input?.account;
  const belongs = (row: Draft) => !account || (row.value as {bot?: string} | null)?.bot === account;
  if (method === 'listPushDrafts') {
    const drafts = await get<Draft[]>(key, []);
    if (input?.accountsOnly) return [...new Set(drafts.map(row => (row.value as {bot:string}).bot))];
    return drafts.filter(belongs);
  }
  check(input && validId(input.id) && Number.isSafeInteger(input.revision), '无效的草稿编号或版本');
  const { db } = await sql();
  return write(() =>
    db.transaction(async tx => {
      const drafts = await get<Draft[]>(key, [], tx);
      const existing = drafts.find(x => x.id === input.id);
      check(!existing || belongs(existing), '当前机器人无法修改该草稿', 409);
      check((existing?.revision ?? 0) === input.revision, '草稿已在其他窗口更新，请刷新', 409);
      const next = drafts.filter(x => x.id !== input.id);
      if (method === 'savePushDraft') {
        check(input.value && typeof input.value === 'object' && !Array.isArray(input.value), '无效草稿');
        const value = input.value as {
          bot: string;
          kind: string;
          recipients: { id: string; name: string }[];
          content: { requestId: string; blocks: unknown[]; name?: string; when: string };
          audience?: { count: number; items: unknown[]; snapshot: string };
        };
        check(
          typeof value.bot === 'string' && belongs(input) &&
            ['friends', 'groups'].includes(value.kind) &&
            Array.isArray(value.recipients) &&
            (value.recipients.length > 0 || !value.audience) &&
            value.recipients.every(r => r && validId(r.id) && typeof r.name === 'string'),
          '无效的草稿对象'
        );
        if (value.audience)
          check(
            value.audience.count === value.recipients.length && Array.isArray(value.audience.items) && typeof value.audience.snapshot === 'string',
            '请重新选择推送范围'
          );
        else check(value.recipients.length <= 100, '指定对象不能超过 100 个');
        const c = value.content;
        check(
          c && validId(c.requestId) && typeof c.when === 'string' && Array.isArray(c.blocks) && typeof c.name === 'string' && c.name.length <= 80,
          '无效的草稿内容'
        );
        if (c.blocks.length) validateSocialBlocks(c.blocks, value.kind === 'friends');
        next.unshift({ id: input.id, revision: input.revision + 1, updatedAt: Date.now(), value: input.value });
        check(next.length <= 100 && Buffer.byteLength(JSON.stringify(next)) <= 8 * 1024 * 1024, '最多保存 100 个草稿，合计不超过 8 MB');
      }
      authorize();
      await put(key, next, tx);
      return next.filter(belongs);
    })
  );
}
