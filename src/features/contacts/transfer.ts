import { scientificId, type ContactIssue } from './sheets.js';
import type { Transaction } from 'sequelize';
import { normalizeIssues, logImport, restorePoint, type ImportInfo } from './import-log.js';
import { randomUUID } from 'node:crypto';
import { socialTarget } from 'alemonjs';
import { check } from 'alemonjs/panel';
import { account, read, hash, validId, type Contact, type Account } from '../../infrastructure/storage.js';
import { write } from '../../infrastructure/sql.js';
import { listKey, listContactLists, type ListScope, type ContactList } from './audience.js';
import {
  mergedDirectory,
  mergeSnapshot,
  serverPlatforms as servers,
  owners,
  type SavedContact,
  listManualContacts,
  persist
} from './manual.js';
import { put } from './settings.js';

export type ContactBundle = {
  format: 'alemonjs-console.contacts';
  version: 1;
  source: Account;
  kind: ListScope['kind'];
  contacts: Pick<Contact, 'id' | 'name' | 'note' | 'server'>[];
  lists: Omit<ContactList, 'id'>[];
};
export type ContactTransfer = ListScope & {
  bundle: ContactBundle;
  overwrite?: boolean;
  skipInvalid?: boolean;
  rowIssues?: ContactIssue[];
  lines?: number[];
};
export type ContactCommit = ContactTransfer & ImportInfo & { digest: string; confirm: boolean };
type Progress = (done: number, invalid: number[]) => Promise<void>;
type Checkpoint = { processed: number; invalid: number[] };
async function validateBundle(input: ContactTransfer, issues: ContactIssue[], progress?: Progress, checkpoint?: Checkpoint) {
  const { bundle: b, kind } = input;
  check(b?.format === 'alemonjs-console.contacts' && b.version === 1, '不支持的通讯录文件或版本');
  check(b.kind === kind && (kind === 'friends' || kind === 'groups'), '请选择与文件一致的好友或群聊目录');
  check(input.overwrite === undefined || typeof input.overwrite === 'boolean', '无效的覆盖选项');
  check(validId(b.source?.platform) && validId(b.source.botId), '来源账号无效');
  check(Array.isArray(b.contacts) && Array.isArray(b.lists), '文件缺少联系人或分组数据');
  check(Buffer.byteLength(JSON.stringify(b)) <= 16 * 1024 * 1024, '名单文件超过 16 MB');
  const ids = new Set<string>(),
    names = new Set<string>();
  // Only the worker can supply a checkpoint for the immutable SQL payload.
  const start = checkpoint?.processed ?? 0,
    invalid = new Set(checkpoint?.invalid);
  for (const [i, x] of b.contacts.entries()) {
    if (i < start && !invalid.has(i + 1)) {
      ids.add(x.id);
      continue;
    }
    if (progress && i > start && i % 500 === 0)
      await progress(
        i,
        issues.map((x) => x.line)
      );
    try {
      check(
        validId(x?.id) &&
          typeof x.name === 'string' &&
          typeof x.note === 'string' &&
          (x.server === undefined || typeof x.server === 'boolean'),
        '联系人格式无效'
      );
      check(!scientificId(x.id), 'ID 为科学计数法，请填写文本 ID');
      check(!ids.has(x.id), '名单包含重复 ID');

      if (x.server) {
        check(
          kind === 'groups' && servers.includes(input.platform) && input.platform === b.source.platform,
          '频道服务器仅可迁移至相同平台的群聊目录'
        );
      } else {
        try {
          socialTarget(input.platform, input.botId, { scope: kind === 'friends' ? 'user' : 'group', id: x.id });
        } catch {
          check(false, '目标平台不支持该 ID 或目标类型 · ' + x.id);
        }
      }
      ids.add(x.id);
    } catch (e) {
      issues.push({
        line: i + 1,
        id: validId(x?.id) ? x.id : '',
        code:
          !validId(x?.id) || scientificId(x.id)
            ? 'unsafe_id'
            : x.server && input.platform !== b.source.platform
            ? 'source_mismatch'
            : 'invalid_row',
        reason: String(e instanceof Error ? e.message : e).slice(0, 512)
      });
    }
  }
  for (const list of b.lists) {
    check(
      (list?.type === 'group' || list?.type === 'tag') && validId(list.name) && list.name.length <= 48 && !/[\x00-\x1f]/.test(list.name),
      '分组或标签格式无效'
    );
    const id = list.type + ':' + list.name;
    check(!names.has(id), '文件中有重复分组或标签');
    names.add(id);
    check(Array.isArray(list.members) && list.members.every(validId), '分组或标签成员无效');
  }
}
export function exportContactBundle(input: ListScope): Promise<ContactBundle> {
  return write(async () => {
    const source = account(input),
      kind = input.kind;
    const book = await listContactLists(input);
    const data = await mergedDirectory(source, kind);
    const contacts = data.items.map(({ id, name, note, manual, server }) => ({
      id,
      name,
      note,
      ...(kind === 'groups' && servers.includes(source.platform) && (!manual || server) ? { server: true } : {})
    }));
    const bundle: ContactBundle = {
      format: 'alemonjs-console.contacts',
      version: 1,
      source,
      kind,
      contacts,
      lists: book.lists.map(({ name, type, members }) => ({ name, type, members }))
    };
    check(Buffer.byteLength(JSON.stringify(bundle)) <= 16 * 1024 * 1024, '名单文件超过 16 MB');
    return bundle;
  });
}

export async function plan(input: ContactTransfer, issues: ContactIssue[] = [], progress?: Progress, checkpoint?: Checkpoint) {
  const a = account(input),
    { kind, overwrite = false } = input;
  check(input.skipInvalid === undefined || typeof input.skipInvalid === 'boolean', '跳过选项无效');
  const bad: ContactIssue[] = [];
  await validateBundle(input, bad, progress, checkpoint);
  const original = input.bundle;
  check(input.rowIssues === undefined || Array.isArray(input.rowIssues), '无效的表格错误明细');
  if (input.lines !== undefined)
    check(
      Array.isArray(input.lines) &&
        input.lines.length === original.contacts.length &&
        input.lines.every((n) => Number.isSafeInteger(n) && n > 0),
      '原表行号无效'
    );
  const book = await listManualContacts(a),
    lists = await listContactLists(input);
  const raw = await read(a, kind);
  const directory = mergeSnapshot(raw, book, kind);
  const prior = book[kind],
    oldLists = structuredClone(lists.lists);
  const current = new Map(directory.items.map((x) => [x.id, x]));
  if (kind === 'groups' && a.platform === 'qq-bot') {
    const invalid = new Set(bad.map((x) => x.line));
    original.contacts.forEach((x, i) => {
      if (invalid.has(i + 1)) return;
      const old = current.get(x.id);
      if (old && !!x.server !== (!old.manual || !!old.server)) bad.push({ id: x.id, line: i + 1, reason: '普通群与频道服务器 ID 冲突' });
    });
  }
  const skippedIndexes = bad.map((x) => x.line - 1),
    skip = new Set(skippedIndexes);
  const contacts = original.contacts.filter((_, i) => !skip.has(i));
  const kept = new Set(contacts.map((x) => x.id));
  const rejected = new Map<string, { groups: string[]; tags: string[] }>();
  for (const i of skip) {
    const id = original.contacts[i]?.id;
    if (id) rejected.set(id, { groups: [], tags: [] });
  }
  const filtered = original.lists.flatMap((list) => {
    const members = list.members.filter((id) => {
      const fields = rejected.get(id);
      if (!fields) return true;
      fields[list.type === 'group' ? 'groups' : 'tags'].push(list.name);
      return kept.has(id);
    });
    return list.members.length && !members.length ? [] : [{ ...list, members }];
  });
  for (const x of bad) {
    const i = x.line - 1,
      row = original.contacts[i],
      meta = rejected.get(row?.id);
    issues.push({
      ...x,
      source: account(original.source),
      kind,
      line: input.lines?.[i] ?? x.line,
      row: {
        name: typeof row?.name === 'string' ? row.name : '',
        note: typeof row?.note === 'string' ? row.note : '',
        groups: JSON.stringify(meta?.groups || []),
        tags: JSON.stringify(meta?.tags || []),
        target: row?.server ? '服务器' : ''
      }
    });
  }
  if (input.rowIssues?.length)
    for (const issue of normalizeIssues(input.rowIssues)) {
      issues.push({ ...issue, source: issue.source ?? account(original.source), kind: issue.kind ?? kind });
    }
  issues.sort((a, b) => a.line - b.line);
  if (issues.length) {
    check(input.skipInvalid === true && issues.every((i) => i.line > 0), issues[0].reason);
    check(contacts.length > 0, '没有校验通过的联系人');
  }
  const bundle = { ...original, contacts, lists: filtered };

  const saved = new Map(book[kind].map((x) => [x.id, x]));
  const state = hash(book[kind], lists.revision, raw.items);
  const digest = hash(a, kind, original, overwrite, !!input.skipInvalid, issues, state);

  let added = 0,
    conflicts = 0,
    created = 0,
    links = 0,
    dormant = 0;
  let protectedFields = 0;
  const conflictSamples: { id: string; field: 'name' | 'note'; current: string; incoming: string; decision: 'manual' | 'keep' | 'file' }[] =
    [];
  for (const x of bundle.contacts) {
    const old = current.get(x.id);
    const prior = saved.get(x.id);
    if (!old) added++;
    else if (old.name !== x.name || old.note !== x.note) conflicts++;
    const fields = owners(prior);
    const row: SavedContact = {
      id: x.id,
      manual: true,
      fields,
      ...(prior?.accepted ? { accepted: { ...prior.accepted } } : {}),
      origin: !old ? 'import' : prior?.origin ?? (prior?.archived ? 'import' : prior ? 'manual' : 'profile'),
      name: old?.name ?? prior?.name ?? x.id,
      note: old?.note ?? prior?.note ?? '',
      ...(x.server ? { server: true } : {})
    };
    let changed = !old;
    for (const field of ['name', 'note'] as const) {
      const incoming = x[field];
      const value = row[field];
      const missing = !fields[field] && (!value || (field === 'name' && value === x.id));
      const meaningful = !!incoming.trim() && (field !== 'name' || incoming !== x.id);
      const locked = fields[field] === 'manual';
      const take = !locked && meaningful && (overwrite || missing || !old) && (incoming !== value || !old);
      if ((old || prior) && incoming !== value) {
        if (locked) protectedFields++;
        if (conflictSamples.length < 20)
          conflictSamples.push({
            id: x.id,
            field,
            current: value.slice(0, 200),
            incoming: incoming.slice(0, 200),
            decision: locked ? 'manual' : take ? 'file' : 'keep'
          });
      }
      if (take) {
        row[field] = incoming;
        fields[field] = 'import';
        if (row.accepted) delete row.accepted[field];
        changed = true;
      }
    }
    if (changed) saved.set(x.id, row);
  }
  book[kind] = [...saved.values()];
  const byName = new Map(lists.lists.map((l) => [l.type + ':' + l.name, l]));
  for (const { type, name, members } of bundle.lists) {
    let dest = byName.get(type + ':' + name);
    if (!dest) {
      dest = { id: randomUUID(), type, name, members: [] };
      lists.lists.push(dest);
      created++;
    }
    const set = new Set(dest.members);
    for (const id of members)
      if (!set.has(id)) {
        set.add(id);
        links++;
        if (!current.has(id) && !saved.has(id)) dormant++;
      }
    dest.members = [...set].sort();
  }
  return {
    state,
    issues,
    prior,
    oldLists,
    book,
    lists,
    summary: {
      digest,
      skippedIndexes,
      failed: issues.length,
      added,
      existing: bundle.contacts.length - added,
      conflicts,
      protectedFields,
      conflictSamples,
      created,
      links,
      dormant
    }
  };
}
export type ContactTransferPreview = Awaited<ReturnType<typeof plan>>['summary'];
export type ContactInspection = { issues: ContactIssue[]; preview?: ContactTransferPreview };
export const inspectContactImport = (input: ContactTransfer): Promise<ContactInspection> =>
  write(async () => {
    const issues: ContactIssue[] = [];
    try {
      return { issues, preview: (await plan(input, issues)).summary };
    } catch (e) {
      if (e instanceof Error && e.name.startsWith('Sequelize')) throw e;
      if (!issues.length) issues.push({ line: 0, id: '', reason: String(e instanceof Error ? e.message : e).slice(0, 512) });
      return { issues };
    }
  });
export const previewContactImport = (input: ContactTransfer) => write(async () => (await plan(input)).summary);
export async function commitPlan(
  input: ContactCommit,
  prepared: Awaited<ReturnType<typeof plan>>,
  authorize: () => void,
  actor: string | undefined,
  finish?: (tx: Transaction, importId: string) => Promise<void>
) {
  const { prior, oldLists, book, lists, summary, issues, state } = prepared;
  check(input.confirm === true, '请先确认导入名单');
  check(input.digest === summary.digest, '名单或文件已变化，请重新预览', 409);
  if (finish) {
    const now = await listManualContacts(input),
      groups = await listContactLists(input);
    const data = await read(account(input), input.kind);
    check(state === hash(now[input.kind], groups.revision, data.items), '后台处理期间名单已变化，请重新预览', 409);
    // Both directories share one SQL row. Keep edits to the other directory made during staging.
    const other = input.kind === 'groups' ? 'friends' : 'groups';
    book[other] = now[other];
    book.revision = now.revision;
  }
  book.revision++;
  book.updatedAt = Date.now();
  lists.revision++;
  authorize();
  let importId = '';
  const delta = restorePoint(prior, book[input.kind], oldLists, lists.lists);
  await persist(input, book, async (tx) => {
    const logged = await logImport(input, input, actor, { count: summary.added + summary.existing, ...summary }, issues, delta, tx);
    importId = logged.id;
    await put(listKey(input), lists, tx);
    if (finish) await finish(tx, importId);
    authorize();
  });
  return { ...summary, importId };
}
export function importContactBundle(input: ContactCommit, authorize: () => void, actor?: string) {
  return write(async () => {
    check(input.confirm === true, '请先确认导入名单');
    const issues: ContactIssue[] = [];
    try {
      return await commitPlan(input, await plan(input, issues), authorize, actor);
    } catch (e) {
      authorize();
      const reason = e instanceof Error && !e.name.startsWith('Sequelize') ? e.message.slice(0, 512) : '数据库提交失败';
      await logImport(
        input,
        input,
        actor,
        { count: 0, added: 0 },
        issues.length && (e as { status?: number } | null)?.status === 400 ? issues : [{ line: 0, id: '', reason }]
      ).catch(() => {});
      throw e;
    }
  });
}
