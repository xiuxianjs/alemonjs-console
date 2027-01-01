import { type Contact, type Snapshot } from '../../infrastructure/storage.js';
import { type SavedContact, type ContactField } from './manual.js';
import type { FieldDecisions, SyncDetail } from './sync-log.js';
export declare function differences(synced: Contact, local: SavedContact): ("name" | "note")[];
export declare function applyDecisions(saved: SavedContact[], raw: Snapshot, all?: FieldDecisions, selected?: Map<string, Partial<Record<ContactField, "keep" | "platform">>>): {
    changes: SyncDetail[];
    next: SavedContact[];
};
