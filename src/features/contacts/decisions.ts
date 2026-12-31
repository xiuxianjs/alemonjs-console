import { check } from 'alemonjs/panel';
import { hash, type Contact, type Snapshot } from '../../infrastructure/storage.js';
import { owners, type SavedContact, type ContactField } from './manual.js';
import type { FieldDecisions, SyncDetail } from './sync-log.js';
const acceptance = (synced: Contact, local: SavedContact, field: ContactField) => hash(local[field], synced[field]);
export function differences(synced: Contact, local: SavedContact) {
  const fields = owners(local);
  return (['name', 'note'] as const).filter(
    (field) => fields[field] && local[field] !== synced[field] && local.accepted?.[field] !== acceptance(synced, local, field)
  );
}

export function applyDecisions(saved: SavedContact[], raw: Snapshot, all?: FieldDecisions, selected = new Map<string, FieldDecisions>()) {
  const map = new Map(raw.items.map((x) => [x.id, x]));
  const changes: SyncDetail[] = [];
  const next: SavedContact[] = [];
  for (const before of saved) {
    const synced = map.get(before.id);
    const requested = all ?? selected.get(before.id);
    if (!requested || !synced) {
      next.push(before);
      continue;
    }
    const conflicts = differences(synced, before);
    const decisions: FieldDecisions = {};
    const fields = owners(before);
    const after: SavedContact = { ...before, fields, accepted: { ...before.accepted } };
    for (const field of ['name', 'note'] as const) {
      const choice = requested[field];
      if (!choice) continue;
      if (!conflicts.includes(field)) {
        check(all !== undefined, '所选字段已不存在差异', 409);
        continue;
      }
      decisions[field] = choice;
      if (choice === 'keep') after.accepted![field] = acceptance(synced, before, field);
      else {
        after[field] = synced[field];
        delete fields[field];
        delete after.accepted![field];
      }
    }
    selected.delete(before.id);
    if (!decisions.name && !decisions.note) {
      next.push(before);
      continue;
    }
    const remove = after.origin === 'profile' && !fields.name && !fields.note;
    changes.push({ id: before.id, before, after: remove ? undefined : after, synced, decisions });
    if (!remove) next.push(after);
  }
  return { changes, next };
}
