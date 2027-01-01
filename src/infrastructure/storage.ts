import { socialContacts } from './social-contacts.js';
import { createFileStore } from '@alemonjs/db';
import { createHash } from 'node:crypto';
import { Op, fn, col, where, type Transaction } from 'sequelize';
import { sql, write } from './sql.js';

export type Account = { platform: string; botId: string };
export type Kind = 'friends' | 'groups' | 'recent' | 'members';
export type Reach = import('./contacts-local.js').SocialContactReach & { qqGroup?: import('../features/contacts/qq-groups.js').QQGroup };
export type Contact = {
  reach?: Reach;
  id: string;
  name: string;
  note: string;
  server?: boolean;
  manual?: boolean;
  localName?: boolean;
  localNote?: boolean;
  role?: string;
  joinedAt?: number;
  protected?: boolean;
  scope?: 'user' | 'group';
  destination?: import('alemonjs').SocialDestination;
  lastSeen?: number;
  count?: number;
};
export type Snapshot = Account & { kind: Kind; groupId?: string; partial?: boolean; updatedAt: number; items: Contact[] };
// Expose supplies the caller identity. It still scopes receipts and audit records.
export function isPluginCaller(value: unknown): value is string {
  return validId(value) && !/\s/.test(value);
}

export function validId(v: unknown): v is string {
  return typeof v === 'string' && !!v && v.trim() === v && v.length <= 256 && !v.includes('\0');
}
export function account(value: unknown): Account {
  const { platform, botId } = (value ?? {}) as Account;
  if (!validId(platform) || !validId(botId)) throw Error('缺少平台或机器人 ID');
  return { platform, botId };
}
export function hash(...values: unknown[]) {
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}
export const owner = (a: Account) => hash(a.platform, a.botId);
export function key(a: Account, kind: Kind, groupId = '') {
  if (kind === 'members' && !validId(groupId)) throw Error('缺少群 ID');
  return hash(a.platform, a.botId, kind, kind === 'members' ? groupId : '');
}
export function recentKey(row: Pick<Contact, 'scope' | 'id' | 'destination'>) {
  const d = row.destination;
  return JSON.stringify([d?.scope ?? `readonly-${row.scope}`, row.id, d?.guildId, d?.topic]);
}
function contact(row: Record<string, unknown>): Contact {
  return {
    id: String(row.id),
    name: String(row.name),
    note: String(row.note),
    ...(row.memberProtected != null ? { protected: !!row.memberProtected } : {}),
    ...(row.role ? { role: String(row.role) } : {}),
    ...(row.destination ? { destination: JSON.parse(String(row.destination)) } : {}),
    ...(row.scope ? { scope: row.scope as Contact['scope'] } : {}),
    ...(row.lastSeen != null ? { lastSeen: Number(row.lastSeen) } : {}),
    ...(row.count != null ? { count: Number(row.count) } : {})
  };
}
export async function read(a: Account, kind: Kind, groupId = '', transaction?: Transaction): Promise<Snapshot> {
  const { sets, entries } = await sql(),
    id = key(a, kind, groupId);
  const meta = await sets.findByPk(id, { transaction });
  const items = meta
    ? (await entries.findAll({ where: { directory: id }, order: [['position', 'ASC']], transaction })).map(m => contact(m.get()))
    : [];
  return {
    ...account(a),
    kind,
    ...(kind === 'members' ? { groupId } : {}),
    updatedAt: Number(meta?.get('updatedAt') ?? 0),
    partial: !!meta?.get('partial'),
    items
  };
}

export async function withActivity(a: Account, groupId: string, items: Contact[]) {
  if (!items.length) return items;
  const { activity } = await sql();
  const map = new Map<string, number>();
  for (let i = 0; i < items.length; i += 400) {
    const rows = await activity.findAll({
      where: { groupKey: key(a, 'members', groupId), userId: { [Op.in]: items.slice(i, i + 400).map(x => x.id) } }
    });
    for (const row of rows) map.set(String(row.get('userId')), Number(row.get('lastSeen')));
  }
  return items.map(r => (map.has(r.id) ? { ...r, lastSeen: map.get(r.id) } : r));
}
export async function page(a: Account, kind: Kind, groupId: string, search: string, offset: number, limit: number, recentScope?: Contact['scope']) {
  const { sets, entries, db } = await sql(),
    directory = key(a, kind, groupId);
  const q = search.trim().toLowerCase();
  // Avoid treating % and _ in a nickname as SQL wildcards.
  const matches = q
    ? {
        [Op.or]: ['id', 'name', 'note'].map(field =>
          where(fn(db.getDialect() === 'postgres' ? 'strpos' : 'instr', fn('lower', col(field)), q), Op.gt, 0)
        )
      }
    : {};
  const meta = await sets.findByPk(directory);
  const { rows, count } = await entries.findAndCountAll({ where: { directory, ...(recentScope && kind==='recent' ? {scope:recentScope} : {}), ...matches }, order: [['position', 'ASC']], offset, limit });
  const items = rows.map(row => contact(row.get()));
  return {
    ...a,
    kind,
    ...(kind === 'members' ? { groupId } : {}),
    total: count,
    offset,
    limit,
    updatedAt: Number(meta?.get('updatedAt') ?? 0),
    partial: !!meta?.get('partial'),
    items: kind === 'members' ? await withActivity(a, groupId, items) : items
  };
}
export async function getMember(a: Account, groupId: string, userId: string) {
  const { sets, entries } = await sql(),
    directory = key(a, 'members', groupId);
  const meta = await sets.findByPk(directory);
  const row = await entries.findByPk(hash(directory, undefined, userId));
  return { updatedAt: Number(meta?.get('updatedAt') ?? 0), partial: !!meta?.get('partial'), target: row ? contact(row.get()) : undefined };
}
type SnapshotObserver = (previous: Snapshot, current: Snapshot, tx: Transaction) => Promise<void>;
export async function save(data: Snapshot, onlyMissing = false, observer?: SnapshotObserver, check?: () => void) {
  const { db } = await sql();
  return write(() =>
    db.transaction(async tx => {
      check?.();
      const snapshot = await storeSnapshot(data, tx, onlyMissing, observer);
      check?.();
      return snapshot;
    })
  );
}
export async function storeSnapshot(
  data: Snapshot,
  transaction: Transaction,
  onlyMissing = false,
  observer?: SnapshotObserver,
  restoring = false
) {
  const { sets, entries, activity } = await sql();
  const a = account(data),
    { kind, groupId = '', updatedAt, partial = false } = data,
    id = key(a, kind, groupId);
  const prior = await sets.findByPk(id, { transaction });
  if (onlyMissing && prior) return data;
  const unchanged = observer && !partial && prior?.get('digest') === hash(data.items);
  const previous = unchanged ? data : observer || (partial && !restoring) ? await read(a, kind, groupId, transaction) : undefined;
  if (partial && !restoring && previous) {
    const seen = new Set(data.items.map(x => x.id));

    data = { ...data, items: [...data.items, ...previous.items.filter(x => !seen.has(x.id))] };
  }
  const digest = hash(data.items);
  await sets.upsert({ id, owner: owner(a), ...a, kind, groupId, updatedAt, partial, digest }, { transaction });
  if (prior?.get('digest') !== digest) {
    await entries.destroy({ where: { directory: id }, transaction });
    const values = data.items.map((r, position) => ({
      pk: kind === 'recent' ? hash(id, recentKey(r)) : hash(id, r.scope, r.id),
      destination: kind === 'recent' && r.destination ? JSON.stringify(r.destination) : null,
      directory: id,
      position,
      id: r.id,
      name: r.name,
      note: r.note,
      role: r.role,
      memberProtected: kind === 'members' ? r.protected ?? null : null,
      scope: r.scope,
      lastSeen: r.lastSeen,
      count: r.count
    }));
    for (let i = 0; i < values.length; i += 250) await entries.bulkCreate(values.slice(i, i + 250), { transaction });
  }
  if (kind === 'groups' && !partial && !restoring) {
    const active = new Set(data.items.map(x => x.id));
    const stale = (await sets.findAll({ where: { owner: owner(a), kind: 'members' }, transaction }))
      .filter(m => !active.has(String(m.get('groupId'))))
      .map(m => m.get('id') as string);
    for (let i = 0; i < stale.length; i += 200) {
      const ids = stale.slice(i, i + 200);
      await entries.destroy({ where: { directory: { [Op.in]: ids } }, transaction });
      await sets.destroy({ where: { id: { [Op.in]: ids } }, transaction });
      await activity.destroy({ where: { groupKey: { [Op.in]: ids } }, transaction });
    }
  }
  if (observer && previous) await observer(previous, data, transaction);
  return data;
}
export async function savedAccounts() {
  const { sets } = await sql();
  const accounts = new Map<string, Account>();
  for (const a of socialContacts.accounts()) accounts.set(owner(a),a);
  for (const row of await sets.findAll({attributes:['platform','botId'],group:['platform','botId']})){
    const a=account(row.get());
    accounts.set(owner(a),a);
  }
  return [...accounts.values()];
}
export async function migrateLegacy() {
  const store = createFileStore('alemonjs-console');
  if (!(await store.exists('accounts'))) return;
  const { sets } = await sql();
  for (const file of await store.readdir('accounts')) {
    if (!/^[a-f0-9]{64}\.json$/.test(file)) continue;
    const a = account(JSON.parse(await store.readFile('accounts/' + file, 'utf8')));
    for (const kind of ['friends', 'groups', 'recent'] as const) {
      const path = hash(a.platform, a.botId, kind) + '.json';
      if ((await sets.findByPk(key(a, kind))) || !(await store.exists(path))) continue;
      const old = JSON.parse(await store.readFile(path, 'utf8'));
      if (
        old.kind !== kind ||
        old.platform !== a.platform ||
        old.botId !== a.botId ||
        !Array.isArray(old.items) ||
        !old.items.every((x: Contact) => validId(x.id))
      )
        throw Error('旧版快照格式异常');
      await save(old, true);
    }
  }
}
