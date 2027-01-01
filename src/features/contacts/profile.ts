import { socialContacts } from '../../infrastructure/social-contacts.js';
import { recordSync, type FieldDecisions, type SyncRecord } from './sync-log.js';
import { check } from 'alemonjs/panel';
import { account, hash, validId, key, read, type Contact } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { listKey, listContactLists, type ListScope } from './audience.js';
import { effective, owners, serverPlatforms, listManualContacts, persist, type SavedContact } from './manual.js';
import { put } from './settings.js';

export type ContactProfileQuery = ListScope & { id: string };
export type ContactProfileChange = ContactProfileQuery & {
  digest: string;
  confirm: boolean;
  name?: string | null;
  note?: string | null;
  groupIds?: string[];
  tagIds?: string[];
};

import { differences, applyDecisions } from './decisions.js';
export type ContactConflictQuery = ListScope & { offset?: number; limit?: number };
export const listContactConflicts = (q: ContactConflictQuery) =>
  write(async () => {
    const { offset = 0, limit = 20 } = q;
    check(Number.isSafeInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit > 0 && limit <= 100, '分页参数无效');
    listKey(q);
    const saved = (await listManualContacts(q))[q.kind];
    const raw = await read(account(q), q.kind);
    const map = new Map(raw.items.map((x) => [x.id, x]));
    let total = 0;
    let names = 0,
      notes = 0;
    const items: {
      id: string;
      name: string;
      note: string;
      synced: Contact;
      fields: ReturnType<typeof owners>;
      conflicts: ReturnType<typeof differences>;
    }[] = [];
    for (const local of saved) {
      const synced = map.get(local.id);
      if (!synced) continue;
      const conflicts = differences(synced, local);
      if (!conflicts.length) continue;
      if (conflicts.includes('name')) names++;
      if (conflicts.includes('note')) notes++;
      total++;
      if (total <= offset || items.length >= limit) continue;
      const { id, name, note } = effective(synced, local)!;
      items.push({ id, name, note, synced, fields: owners(local), conflicts });
    }
    return { items, total, names, notes, offset, limit, updatedAt: raw.updatedAt, digest: hash(account(q), q.kind, saved, raw.items) };
  });
export type ContactConflicts = Awaited<ReturnType<typeof listContactConflicts>>;
async function loadProfile(q: ContactProfileQuery) {
  const a = account(q);
  check(validId(q.id) && (q.kind === 'friends' || q.kind === 'groups'), '无效的联系人或目录');
  const book = await listManualContacts(a);
  const lists = await listContactLists(q);
  const local = book[q.kind].find((x) => x.id === q.id);
  const entry = await (await sql()).entries.findByPk(hash(key(a, q.kind), undefined, q.id), { attributes: ['name', 'note'] });
  const synced = entry ? { id: q.id, name: String(entry.get('name')), note: String(entry.get('note') ?? '') } : undefined;
  const observed = !synced && (!local || local.origin==='profile') ? socialContacts.observedContact(a,q.kind,q.id) : undefined;
  const current = effective(synced ?? observed, local);
  check(current, '联系人已不在当前目录，请刷新', 404);
  const fields = owners(local);
  let qqSyncedName: string | undefined;
  if (a.platform === 'qq-bot' && q.kind === 'groups' && !local?.server && !synced && !fields.name && (current.name === q.id || current.name === local?.qqSyncedName)) {
    const reach = socialContacts.get(a, {scope:'group',id:q.id})?.reach as import('../../infrastructure/storage.js').Reach | undefined;
    if (reach?.qqGroup?.name) {
      qqSyncedName = reach.qqGroup.name;
      current.name = qqSyncedName;
    }
  }
  const memberships = lists.lists.map(({ id, type, name, members }) => ({ id, type, name, selected: members.includes(q.id) }));
  const conflicts = synced && local ? differences(synced, local) : [];
  const profile = {
    ...a,
    kind: q.kind,
    id: q.id,
    name: current.name,
    note: current.note,
    synced,
    fields,
    conflicts,
    origin: local?.origin ?? ((local?.archived ? 'import' : local ? 'manual' : 'platform') as 'import' | 'manual' | 'platform'),
    lists: memberships,
    digest: hash(a, q.kind, q.id, synced ?? observed, local, qqSyncedName, lists.revision, memberships)
  };
  return { profile, book, lists, local, qqSyncedName };
}
export type ContactProfile = Awaited<ReturnType<typeof loadProfile>>['profile'];
export const getContactProfile = (q: ContactProfileQuery) => write(async () => (await loadProfile(q)).profile);
export const updateContactProfile = (q: ContactProfileChange, authorize: () => void) =>
  write(async () => {
    check(q.confirm === true, '请确认保存联系人资料');
    const { profile, book, lists, local, qqSyncedName } = await loadProfile(q);
    check(q.digest === profile.digest, '平台资料、人工资料或分组标签已变化，请刷新核对', 409);
    const { fields, synced } = profile;
    const row: SavedContact = {
      id: q.id,
      manual: true,
      origin: local?.origin ?? (local?.archived ? 'import' : local ? 'manual' : 'profile'),
      fields,
      ...(local?.accepted ? { accepted: { ...local.accepted } } : {}),
      ...(qqSyncedName && q.name === undefined ? { qqSyncedName } : {}),
      name: profile.name,
      note: profile.note,
      ...(local?.server || (synced && q.kind === 'groups' && serverPlatforms.includes(q.platform)) ? { server: true } : {})
    };
    let edited = false;
    for (const field of ['name', 'note'] as const) {
      const value = q[field];
      if (value === undefined) continue;
      edited = true;
      if (row.accepted) delete row.accepted[field];
      if (value === null) {
        delete fields[field];
        row[field] = synced?.[field] ?? (field === 'name' ? q.id : '');
      } else {
        check(
          typeof value === 'string' &&
            !value.includes('\0') &&
            (field === 'name' ? value.length <= 128 && !!value.trim() : value.length <= 2048),
          '名称需为 1 至 128 字，备注最多 2048 字'
        );
        fields[field] = 'manual';
        row[field] = field === 'name' ? value.trim() : value;
      }
    }
    let changed = false;
    for (const type of ['group', 'tag'] as const) {
      const ids = type === 'group' ? q.groupIds : q.tagIds;
      if (ids === undefined) continue;
      check(Array.isArray(ids) && ids.every(validId), '无效的分组或标签');
      const remaining = new Set(ids);
      for (const list of lists.lists) {
        if (list.type !== type) continue;
        const selected = remaining.delete(list.id);
        if (selected === list.members.includes(q.id)) continue;
        changed = true;
        list.members = selected ? [...list.members, q.id].sort() : list.members.filter((id) => id !== q.id);
      }
      check(!remaining.size, '分组或标签已变化，请刷新', 409);
    }
    if (edited) {
      const rows = book[q.kind];
      const index = rows.findIndex((x) => x.id === q.id);
      if (row.origin === 'profile' && !fields.name && !fields.note) {
        if (index >= 0) rows.splice(index, 1);
      } else if (index < 0) rows.push(row);
      else rows[index] = row;
      book.revision++;
      book.updatedAt = Date.now();
    }
    if (changed) lists.revision++;
    authorize();
    if (edited || changed)
      await persist(q, book, async (tx) => {
        if (changed) await put(listKey(q), lists, tx);
        authorize();
      });
    return (await loadProfile(q)).profile;
  });

export type ContactResolution = ListScope & { digest: string; confirm: boolean } & (
    | { changes: ({ id: string } & FieldDecisions)[]; all?: never }
    | { all: FieldDecisions; changes?: never }
  );
export const resolveContactConflicts = (q: ContactResolution, authorize: () => void, app?: string) =>
  write(async () => {
    listKey(q);
    check(q.confirm === true, '请确认批量核对');
    const book = await listManualContacts(q);
    const raw = await read(account(q), q.kind);
    check(q.digest === hash(account(q), q.kind, book[q.kind], raw.items), '平台或本地数据已变化，请刷新后重新选择', 409);
    const validate = (d: FieldDecisions) => {
      check(
        d &&
          (d.name !== undefined || d.note !== undefined) &&
          [d.name, d.note].every((x) => x === undefined || x === 'keep' || x === 'platform'),
        '请选择保留本地或恢复平台'
      );
    };
    const selected = new Map<string, FieldDecisions>();
    if (q.all !== undefined) {
      check(q.changes === undefined, '不能同时选择全部和指定行');
      validate(q.all);
    } else {
      check(Array.isArray(q.changes) && q.changes.length > 0 && q.changes.length <= 5000, '请选择 1 至 5000 条记录，或按字段处理全部');
      for (const d of q.changes) {
        check(validId(d?.id) && !selected.has(d.id), '联系人无效或重复');
        validate(d);
        selected.set(d.id, d);
      }
    }
    const { changes, next } = applyDecisions(book[q.kind], raw, q.all, selected);
    check(!selected.size && changes.length, '所选联系人不存在或没有可处理的差异', 409);
    book[q.kind] = next;
    book.revision++;
    book.updatedAt = Date.now();
    let result!: SyncRecord;
    authorize();
    await persist(q, book, async (tx) => {
      result = await recordSync(q, 'resolve', app, changes, tx);
      authorize();
    });
    return result;
  });
