import { socialContacts } from '../../infrastructure/social-contacts.js';
import { importReach } from '../../infrastructure/contacts-local.js';
import { QueryTypes } from 'sequelize';
import { account, hash, key, read, validId } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { get, put as saveSetting } from './settings.js';
import { listManualContacts as loadBook } from './manual.js';

type Kind = 'friends' | 'groups';
// The old table is read only. Retain it for rollback, never mirror new events.
export async function migrateContacts() {
  const { sets, rooms, db } = await sql();
  await write(() =>
    db.transaction(async transaction => {
      const marker = hash('framework-contacts-v1');
      const fields = hash('framework-contacts-fields-v2');
      if (await get(fields, false, transaction)) return;
      const migrated = !!(await get(marker, false, transaction));
      if (await db.getQueryInterface().tableExists('ac_contact_reach', { transaction })) {
        const legacy = await db.query<{ platform: string; botId: string; directory: string; payload: string }>(
          'SELECT * FROM ac_contact_reach',
          { transaction, type: QueryTypes.SELECT }
        );
        importReach(legacy.map(row => {
          const a = account(row);
          const kind = (['friends', 'groups'] as const).find(k => key(a, k) === row.directory);
          if (!kind) throw Error('旧联系人目录无法匹配，保留原表以便排查');
          return { account: a, kind, payload: row.payload };
        }), migrated);
      }
      await saveSetting(fields, true, transaction);
      if (migrated) return;
      const rows = await sets.findAll({ where: { kind: ['friends', 'groups', 'recent', 'manual'] }, transaction });
      for (const row of rows) {
        if (row.get('kind') === 'manual') continue;
        const a = account(row.get());
        const k = String(row.get('kind')) as 'recent' | Kind;
        const snapshot = await read(a, k, '', transaction);
        if (k !== 'recent') {
          socialContacts.recordSnapshot(a, k, snapshot.items, snapshot.updatedAt, { seedOnly: true });
          continue;
        }
        for (const item of snapshot.items) {
          const to = item.destination;
          if (!to || to.topic || !validId(to.id)) continue;
          socialContacts.history(a, to, item.name, item.lastSeen || snapshot.updatedAt, item.count);
        }
      }
      for (const row of rows) {
        if (row.get('kind') !== 'manual') continue;
        const a = account(row.get());
        const book = await loadBook(a, transaction);
        for (const kind of ['friends', 'groups'] as const) {
          socialContacts.recordSnapshot(
            a,
            kind,
            book[kind].filter(r => r.origin !== 'profile'),
            book.updatedAt,
            { manual: true }
          );
        }
      }
      for (const row of await rooms.findAll({ where: { platform: 'qq-bot' }, transaction })) {
        const a = account(row.get()),
          id = String(row.get('groupId'));
        if (validId(id)) socialContacts.history(a, { scope: 'group', id }, String(row.get('name') || id), 0);
      }
      await saveSetting(marker, true, transaction);
    })
  );
}
