import type { Transaction } from 'sequelize';
import type { ContactList, ListScope } from './audience.js';
import type { ManualBook } from './manual.js';
import type { ContactIssue } from './sheets.js';
export type ImportInfo = {
    fileName?: string;
    templateName?: string;
    format?: 'csv' | 'xlsx' | 'xls' | 'json' | 'ids';
};
export type ContactImportRecord = Required<ImportInfo> & {
    id: string;
    createdAt: number;
    status: 'partial' | 'imported' | 'failed' | 'undone';
    undoneAt?: number;
    correctedFrom?: string;
    corrected?: number;
    count: number;
    added: number;
    created: number;
    links: number;
    failed: number;
    changed: boolean;
    actor: string;
};
export type ImportQuery = ListScope & {
    id: string;
};
export type ImportHistory = ListScope & {
    offset?: number;
    limit?: number;
};
export type FailureReport = ListScope & ImportInfo & {
    issues: ContactIssue[];
};
export type UndoImport = ImportQuery & {
    confirm: boolean;
};
type Rows = ManualBook['friends'];
type Delta<T> = {
    id: string;
    before?: T;
    after: string;
};
export type Restore = {
    rows: Delta<Rows[number]>[];
    lists: Delta<ContactList>[];
    links: string;
};
export declare function directory(scope: ListScope): string;
export declare const importScope: (q: ListScope, app?: string) => {
    caller?: string | undefined;
    directory: string;
};
export declare function linkState(rows: Restore['rows'], lists: ContactList[]): string;
export declare function restorePoint(before: Rows, after: Rows, oldLists: ContactList[], lists: ContactList[]): Restore;
export declare function logImport(scope: ListScope, info: ImportInfo, actor: string | undefined, stats: {
    count: number;
    added: number;
    created?: number;
    links?: number;
}, issues: ContactIssue[], undo?: Restore, transaction?: Transaction): Promise<ContactImportRecord>;
export declare function normalizeIssues(input: ContactIssue[]): {
    row?: {
        name: string;
        note: string;
        groups: string;
        tags: string;
        target: string;
    } | undefined;
    code?: "unsafe_id" | "source_mismatch" | "invalid_row" | undefined;
    kind?: "friends" | "groups" | undefined;
    source?: import("../../infrastructure/storage.js").Account | undefined;
    line: number;
    id: string;
    reason: string;
}[];
export {};
