import type { Transaction } from 'sequelize';
import { type Account, type Snapshot, type Contact } from '../../infrastructure/storage.js';
type Kind = 'friends' | 'groups';
export type ContactField = 'name' | 'note';
export type FieldOwners = Partial<Record<ContactField, 'manual' | 'import'>>;
export type SavedContact = Contact & {
    qqSyncedName?: string;
    archived?: boolean;
    origin?: 'manual' | 'import' | 'profile';
    fields?: FieldOwners;
    accepted?: Partial<Record<ContactField, string>>;
};
export declare function owners(row?: SavedContact): FieldOwners;
export declare const serverPlatforms: string[];
export declare const savedNote: (saved: SavedContact) => string;
export declare function effective(row: Contact | undefined, saved?: SavedContact): Contact | undefined;
export type ManualBook = {
    revision: number;
    updatedAt: number;
    friends: SavedContact[];
    groups: SavedContact[];
};
export type ContactBatch = Account & {
    ids: string | string[];
    recent?: boolean;
};
export type ContactChoice = {
    id: string;
    kind: Kind;
    name?: string;
    note?: string;
};
export type ContactImport = ContactBatch & {
    digest: string;
    choices: ContactChoice[];
    confirm: boolean;
};
export type ManualRemoval = Account & {
    kind: Kind;
    ids: string[];
    revision: number;
    confirm: boolean;
};
export declare const listManualContacts: (a: Account, tx?: Transaction) => Promise<ManualBook>;
export declare function persist(input: Account, book: ManualBook, extra?: (tx: Transaction) => Promise<void>): Promise<void>;
export declare function storeManualBook(input: Account, book: ManualBook, transaction: Transaction, extra?: (tx: Transaction) => Promise<void>): Promise<void>;
export declare function mergedDirectory(a: Account, kind: Kind, tx?: Transaction, book?: ManualBook): Promise<Snapshot>;
export declare function knownDirectory(a: Account, kind: Kind, tx?: Transaction, book?: ManualBook, panel?: boolean): Promise<Snapshot>;
export declare function mergeSnapshot(snapshot: Snapshot, manual: ManualBook, kind: Kind): Snapshot;
export declare function previewContactIds(input: ContactBatch): Promise<{
    rows: {
        id: string;
        allowed: Kind[];
        source: string;
        matched: Kind | undefined;
        kind: Kind | undefined;
        name: string | undefined;
    }[];
    duplicates: number;
    digest: string;
}>;
export type ContactPreview = Awaited<ReturnType<typeof previewContactIds>>;
export declare function importContactIds(input: ContactImport, authorize: () => void, actor?: string): Promise<ManualBook>;
export declare function removeManualContacts(input: ManualRemoval, authorize: () => void): Promise<ManualBook>;
export {};
