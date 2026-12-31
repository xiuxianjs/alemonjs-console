import { randomUUID } from 'node:crypto';
import { check } from 'alemonjs/panel';
import type { Transaction } from 'sequelize';
import { account, hash, owner, validId, type Account } from '../../infrastructure/storage.js';
import { get, put } from './settings.js';
import { knownDirectory } from './manual.js';
import { write } from '../../infrastructure/sql.js';

export type ListScope = Account & { kind: 'friends' | 'groups' };
export type ContactList = { id: string; type: 'group' | 'tag'; name: string; members: string[] };
export type ContactLists = { revision: number; lists: ContactList[] };
export type ListChange = ListScope & { revision: number; confirm: boolean } & (
    | { action: 'save'; id?: string; type: ContactList['type']; name: string; members: string[] }
    | { action: 'delete'; id: string }
    | { action: 'move'; id: string; members: string[] }
  );
export type AudienceFilter = { groupIds?: string[]; tagIds?: string[]; tagMode?: 'any' | 'all'; excludeIds?: string[] };
export type PushRate = { intervalMs: number; perMinute: number; revision: number };
export type RateChange = Account & PushRate & { confirm: boolean };
type RateState = PushRate & { times: number[] };
export function listKey(query: ListScope) {
  check(query.kind === 'friends' || query.kind === 'groups', '无效通讯录类型');
  return hash('lists', owner(account(query)), query.kind);
}
export const listContactLists = (query: ListScope, transaction?: Transaction) =>
  get<ContactLists>(listKey(query), { revision: 0, lists: [] }, transaction);
function ids(input: unknown) {
  check(Array.isArray(input) && input.every(validId), '无效的目标或分组编号');
  return [...new Set(input as string[])].sort();
}
export function normalizeFilter(input: AudienceFilter) {
  const { groupIds = [], tagIds = [], tagMode = 'any', excludeIds = [] } = input;
  check(tagMode === 'any' || tagMode === 'all', '标签匹配方式无效');
  return { groupIds: ids(groupIds), tagIds: ids(tagIds), excludeIds: ids(excludeIds), tagMode };
}
export function changeContactList(query: ListChange, authorize: () => void) {
  return write(async () => {
    const key = listKey(query);
    const book = await listContactLists(query);
    check(query.confirm === true && query.revision === book.revision, '名单配置已变化，请刷新后确认', 409);
    const old = book.lists.find((x) => x.id === query.id);
    if (query.action === 'move') {
      check(query.id === '' || old?.type === 'group', '目标分组不存在，请刷新', 409);
      const selected = new Set(ids(query.members));
      check(selected.size > 0, '请选择联系人');
      const directory = await knownDirectory(account(query), query.kind, undefined, undefined, true);
      const known = new Set(directory.items.map(row => row.id));
      check([...selected].every(id => known.has(id)), '名单已变化，请刷新后重新选择', 409);
      for (const group of book.lists) {
        if (group.type !== 'group') continue;
        const keep = group.members.filter(id => !selected.has(id));
        if (group === old) keep.push(...selected);
        group.members = keep.sort();
      }
    } else if (query.action === 'delete') {
      check(old, '分组或标签不存在', 404);
      book.lists = book.lists.filter((x) => x !== old);
    } else {
      check(query.action === 'save' && (query.type === 'group' || query.type === 'tag'), '请选择分组或标签');
      check(query.id === undefined || old?.type === query.type, '分组或标签不匹配');
      const name = typeof query.name === 'string' ? query.name.trim() : '';
      check(name.length > 0 && name.length <= 48 && !/[\u0000-\u001f]/.test(name), '名称需要 1 至 48 个字符');
      check(!book.lists.some((x) => x !== old && x.type === query.type && x.name === name), '名称已存在', 409);
      const members = ids(query.members);
      const known = new Set((await knownDirectory(account(query), query.kind, undefined, undefined, true)).items.map((x) => x.id));
      for (const id of old?.members ?? []) known.add(id);
      check(
        members.every((id) => known.has(id)),
        '只能添加当前通讯录中的对象'
      );
      if (old) Object.assign(old, { name, members });
      else book.lists.push({ id: randomUUID(), type: query.type, name, members });
    }
    book.revision++;
    authorize();
    await put(key, book);
    return book;
  });
}
export async function filterAudience<T extends { id: string }>(input: ListScope & AudienceFilter, all: T[], transaction?: Transaction) {
  const filter = normalizeFilter(input);
  const excluded = new Set(filter.excludeIds);
  const groups = new Set<string>(),
    tagCounts = new Map<string, number>();
  const labels: string[] = [];
  if (filter.groupIds.length || filter.tagIds.length) {
    const book = await listContactLists(input, transaction);
    for (const type of ['group', 'tag'] as const)
      for (const key of type === 'group' ? filter.groupIds : filter.tagIds) {
        const list = book.lists.find((l) => l.id === key && l.type === type);
        check(list, '分组或标签已变化，请重新选择', 409);
        labels.push((type === 'group' ? '分组 · ' : '标签 · ') + list.name);
        for (const id of list.members)
          if (type === 'group') groups.add(id);
          else tagCounts.set(id, (tagCounts.get(id) ?? 0) + 1);
      }
  }
  const matches = all.filter(
    (x) =>
      (!filter.groupIds.length || groups.has(x.id)) &&
      (!filter.tagIds.length || (tagCounts.get(x.id) ?? 0) >= (filter.tagMode === 'all' ? filter.tagIds.length : 1))
  );
  const items = matches.filter((x) => !excluded.has(x.id));
  return { items, filter, labels, excluded: matches.length - items.length };
}

const rateKey = (a: Account) => hash('rate', owner(account(a)));
const rateState = (a: Account) => get<RateState>(rateKey(a), { intervalMs: 0, perMinute: 0, revision: 0, times: [] });
export async function getPushRate(a: Account): Promise<PushRate> {
  const { times, ...policy } = await rateState(a);
  return policy;
}
const blocked = new Map<string, number>();
export function delayedAccounts() {
  for (const [id, time] of blocked) if (time <= Date.now()) blocked.delete(id);
  return [...blocked.keys()];
}
export function setPushRate(input: RateChange, authorize: () => void) {
  return write(async () => {
    const { intervalMs, perMinute } = input;
    check(Number.isInteger(intervalMs) && intervalMs >= 0 && intervalMs <= 3600000, '间隔应为 0 至 3600000 毫秒');
    check(Number.isInteger(perMinute) && perMinute >= 0 && perMinute <= 6000, '每分钟上限应为 0 至 6000');
    const { revision, times } = await rateState(input);
    check(input.confirm === true && revision === input.revision, '频率配置已更新，请刷新后确认', 409);
    const policy = { revision: revision + 1, intervalMs, perMinute };
    authorize();
    await put(rateKey(input), { ...policy, times });
    blocked.delete(owner(input));
    return policy;
  });
}
// A slot is shared across jobs and callers. Reserve before submitting each bubble.
export function reserveBubble(a: Account) {
  return write(async () => {
    const state = await rateState(a);
    const { intervalMs, perMinute } = state;
    if (!intervalMs && !perMinute) return 0;
    const now = Date.now();
    const last = state.times.at(-1);
    const times = state.times.filter((t) => t > now - 60000);
    const due = Math.max(
      last === undefined ? 0 : last + intervalMs,
      perMinute && times.length >= perMinute ? times[times.length - perMinute] + 60000 : 0
    );
    if (due > now) {
      blocked.set(owner(a), due);
      return due;
    }
    times.push(now);
    await put(rateKey(a), { ...state, times: times.slice(-6000) });
    return 0;
  });
}
