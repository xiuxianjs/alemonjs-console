import { scientificId } from './sheets.js';
import { logImport, restorePoint } from './import-log.js';
import { socialTarget } from 'alemonjs';
import { check } from 'alemonjs/panel';
import type { Transaction } from 'sequelize';
import { account, hash, owner, read, validId, type Account, type Snapshot, type Contact } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { get, put } from './settings.js';

type Kind = 'friends' | 'groups';
const kinds: Kind[] = ['friends', 'groups'];
type SavedContact = Contact & { archived?: boolean };
export type ManualBook = { revision: number; updatedAt: number; friends: SavedContact[]; groups: SavedContact[] };
export type ContactBatch = Account & { ids: string | string[]; recent?: boolean };
export type ContactChoice = { id: string; kind: Kind; name?: string };
export type ContactImport = ContactBatch & { digest: string; choices: ContactChoice[]; confirm: boolean };
export type ManualRemoval = Account & { kind: Kind; ids: string[]; revision: number; confirm: boolean };
const key = (a: Account) => hash('manual', owner(account(a)));
export const listManualContacts = (a: Account, tx?: Transaction) =>
  get<ManualBook>(key(a), { revision: 0, updatedAt: 0, friends: [], groups: [] }, tx);

export async function persist(input: Account, book: ManualBook, extra?: (tx: Transaction) => Promise<void>) {
  const { db, sets } = await sql();
  const a = account(input),
    id = key(a);
  await db.transaction(async (transaction) => {
    await put(id, book, transaction);
    await extra?.(transaction);
    if (book.friends.length || book.groups.length)
      await sets.upsert(
        { ...a, id, owner: owner(a), kind: 'manual', groupId: '', updatedAt: book.updatedAt, partial: true, digest: hash(book.revision) },
        { transaction }
      );
    else await sets.destroy({ where: { id }, transaction });
  });
}

export async function mergedDirectory(a: Account, kind: Kind, tx?: Transaction, book?: ManualBook): Promise<Snapshot> {
  const snapshot = await read(a, kind, '', tx);
  const manual = book ?? (await listManualContacts(a, tx));
  if (!manual[kind].length) return snapshot;
  const known = new Set(snapshot.items.map((x) => x.id));
  const extra = manual[kind].filter((x) => !known.has(x.id)).map(({ archived, ...contact }) => contact);
  const local = new Map(manual[kind].map((x) => [x.id, x]));
  const items = snapshot.items.map((row) => {
    const saved = local.get(row.id);
    if (!saved?.archived) return row;
    return { ...row, name: saved.name, note: saved.note };
  });
  return {
    ...snapshot,
    partial: snapshot.partial || extra.length > 0,
    updatedAt: Math.max(snapshot.updatedAt, manual.updatedAt),
    items: [...extra, ...items]
  };
}

function parse(ids: ContactBatch['ids']) {
  const values = typeof ids === 'string' && ids.length <= 200000 ? ids.split(/[\s,，;；、]+/u).filter(Boolean) : ids;
  check(Array.isArray(values) && values.length > 0 && values.length <= 5000, '请提供 1 至 5000 个 ID');
  check(
    values.every((x) => validId(x) && !scientificId(x) && !/[\s\x00-\x1f,，;；、]/u.test(x)),
    'ID 无效，请使用原始字符串，每个最多 256 字符'
  );
  return values as string[];
}
export async function previewContactIds(input: ContactBatch) {
  const a = account(input),
    values = parse(input.ids);
  const [book, friends, groups, recent] = await Promise.all([
    listManualContacts(a),
    read(a, 'friends'),
    read(a, 'groups'),
    input.recent === true ? read(a, 'recent') : undefined
  ]);
  const synced = { friends: new Map(friends.items.map((x) => [x.id, x])), groups: new Map(groups.items.map((x) => [x.id, x])) };
  const local = { friends: new Map(book.friends.map((x) => [x.id, x])), groups: new Map(book.groups.map((x) => [x.id, x])) };
  const sessions = new Set(recent?.items.map((x) => x.scope + '|' + x.id));
  const rows = [...new Set(values)].map((id) => {
    const scope = (k: Kind) => (k === 'friends' ? 'user' : 'group');
    const allowed = kinds.filter((k) => {
      if (k === 'groups' && a.platform === 'qq-bot' && (synced.groups.has(id) || local.groups.get(id)?.server)) return false;
      try {
        socialTarget(a.platform, a.botId, { scope: scope(k), id });
        return true;
      } catch {
        return false;
      }
    });
    const known = kinds.filter((k) => synced[k].has(id) || local[k].has(id));
    const history = kinds.filter((k) => sessions.has(scope(k) + '|' + id));
    const candidates = known.length ? known : history.length ? history : allowed;
    const kind = candidates.length === 1 ? candidates[0] : undefined;
    const source =
      !known.length && !history.length && !allowed.length
        ? 'invalid'
        : candidates.length > 1
        ? known.length || history.length
          ? 'conflict'
          : 'unknown'
        : kind && synced[kind].has(id)
        ? 'directory'
        : kind && local[kind].has(id)
        ? 'manual'
        : history.length
        ? 'recent'
        : 'format';
    return {
      id,
      allowed,
      source,
      matched: kind,
      kind: kind && allowed.includes(kind) ? kind : undefined,
      name: kind ? (synced[kind].get(id) ?? local[kind].get(id))?.name : undefined
    };
  });
  return { rows, duplicates: values.length - rows.length, digest: hash(owner(a), book.revision, rows) };
}
export type ContactPreview = Awaited<ReturnType<typeof previewContactIds>>;
export function importContactIds(input: ContactImport, authorize: () => void, actor?: string) {
  return write(async () => {
    check(
      input.confirm === true && Array.isArray(input.choices) && input.choices.length > 0 && input.choices.length <= 5000,
      '请确认导入对象'
    );
    const preview = await previewContactIds(input);
    check(input.digest === preview.digest, '名单已变化，请重新识别', 409);
    const rows = new Map(preview.rows.map((x) => [x.id, x]));
    const book = await listManualContacts(input);
    const maps = { friends: new Map(book.friends.map((x) => [x.id, x])), groups: new Map(book.groups.map((x) => [x.id, x])) };
    for (const choice of input.choices) {
      const row = rows.get(choice?.id);
      check(
        row &&
          row.allowed.includes(choice.kind) &&
          (choice.name === undefined || (typeof choice.name === 'string' && choice.name.length <= 128)),
        '重复、未知或不支持的导入目标'
      );
      rows.delete(choice.id);
      const { kind, id } = choice;
      const name = choice.name?.trim() || maps[kind].get(id)?.name || (row.kind === kind && row.name) || id;
      const prior = maps[kind].get(id);
      maps[kind].set(id, { ...prior, id, name, note: prior?.note ?? '手动导入', manual: true });
    }
    const before = { ...book };
    book.friends = [...maps.friends.values()];
    book.groups = [...maps.groups.values()];
    book.revision++;
    book.updatedAt = Date.now();
    authorize();
    await persist(input, book, async (tx) => {
      for (const kind of kinds) {
        const count = input.choices.filter((x) => x.kind === kind).length;
        if (!count) continue;
        const { listContactLists } = await import('./audience.js');
        const scope = { ...account(input), kind };
        const { lists } = await listContactLists(scope, tx);
        await logImport(
          scope,
          { format: 'ids' },
          actor,
          { count, added: book[kind].length - before[kind].length },
          [],
          restorePoint(before[kind], book[kind], lists, lists),
          tx
        );
      }
      authorize();
    });
    return book;
  });
}
export function removeManualContacts(input: ManualRemoval, authorize: () => void) {
  return write(async () => {
    check(input.confirm === true && kinds.includes(input.kind) && Array.isArray(input.ids), '请确认移除的名单');
    check(input.ids.length > 0 && input.ids.length <= 5000 && input.ids.every(validId), '无效的移除名单');
    const ids = new Set(input.ids);
    const book = await listManualContacts(input);
    check(book.revision === input.revision, '人工名单已变化，请刷新', 409);
    book[input.kind] = book[input.kind].filter((x) => !ids.has(x.id));
    book.revision++;
    book.updatedAt = Date.now();
    authorize();
    await persist(input, book);
    return book;
  });
}
