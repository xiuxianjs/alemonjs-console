import { type Transaction } from 'sequelize';
import { type Contact, type Snapshot } from '../../infrastructure/storage.js';
import type { ListScope } from './audience.js';
import { type SavedContact, type ContactField } from './manual.js';
export type SyncSource = 'auto' | 'panel' | 'plugin' | 'resolve';
export type SyncHistoryQuery = ListScope & {
    offset?: number;
    limit?: number;
};
export type SyncRecordQuery = SyncHistoryQuery & {
    id: string;
};
export type SyncUndo = ListScope & {
    id: string;
    confirm: boolean;
    snapshot?: boolean;
};
export type FieldDecisions = Partial<Record<ContactField, 'keep' | 'platform'>>;
export type SyncDetail = {
    id: string;
    before?: SavedContact;
    after?: SavedContact;
    synced?: Contact;
    decisions?: FieldDecisions;
    position?: number;
};
export type SyncRecord = {
    id: string;
    createdAt: number;
    source: SyncSource;
    actor: string;
    total: number;
    added: number;
    removed: number;
    updated: number;
    kept: number;
    restored: number;
    automatic?: boolean;
    repeats?: number;
    partial?: boolean;
    previousPartial?: boolean;
    error?: string;
    undoneAt?: number;
    beforeDigest?: string;
    afterDigest?: string;
};
export declare function recordSync(q: ListScope, source: SyncSource, app: string | undefined, changes: SyncDetail[], transaction: Transaction, meta?: Partial<Pick<SyncRecord, 'automatic' | 'partial' | 'previousPartial' | 'beforeDigest' | 'afterDigest' | 'error'>>): Promise<{
    total: number;
    partial?: boolean;
    error?: string;
    automatic?: boolean;
    previousPartial?: boolean;
    beforeDigest?: string;
    afterDigest?: string;
    id: string;
    createdAt: number;
    source: SyncSource;
    actor: string;
    added: number;
    removed: number;
    updated: number;
    kept: number;
    restored: number;
    repeats?: number;
    undoneAt?: number;
}>;
export declare function captureSync(q: ListScope, source: SyncSource, app?: string, received?: Set<string>): (previous: Snapshot, current: Snapshot, tx: Transaction) => Promise<void>;
export declare const failedSync: (q: ListScope, source: SyncSource, app?: string, error?: unknown) => Promise<void>;
export declare function listContactSyncRecords(q: SyncHistoryQuery, app?: string): Promise<{
    total: number;
    items: SyncRecord[];
}>;
export declare function getContactSyncDetails(q: SyncRecordQuery, app?: string): Promise<{
    record: SyncRecord;
    items: SyncDetail[];
}>;
export declare const undoContactSync: (q: SyncUndo, authorize: () => void, app?: string) => Promise<SyncRecord>;
