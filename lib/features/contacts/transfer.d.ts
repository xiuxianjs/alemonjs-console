import { type ContactIssue } from './sheets.js';
import type { Transaction } from 'sequelize';
import { type ImportInfo } from './import-log.js';
import { type Contact, type Account } from '../../infrastructure/storage.js';
import { type ListScope, type ContactList } from './audience.js';
import { type SavedContact } from './manual.js';
export type ContactBundle = {
    format: 'alemonjs-console.contacts';
    version: 1;
    source: Account;
    kind: ListScope['kind'];
    contacts: Pick<Contact, 'id' | 'name' | 'note' | 'server'>[];
    lists: Omit<ContactList, 'id'>[];
};
export type ContactTransfer = ListScope & {
    bundle: ContactBundle;
    overwrite?: boolean;
    skipInvalid?: boolean;
    rowIssues?: ContactIssue[];
    lines?: number[];
};
export type ContactCommit = ContactTransfer & ImportInfo & {
    digest: string;
    confirm: boolean;
};
type Progress = (done: number, invalid: number[]) => Promise<void>;
type Checkpoint = {
    processed: number;
    invalid: number[];
};
export declare function exportContactBundle(input: ListScope): Promise<ContactBundle>;
export declare function plan(input: ContactTransfer, issues?: ContactIssue[], progress?: Progress, checkpoint?: Checkpoint): Promise<{
    state: string;
    issues: ContactIssue[];
    prior: SavedContact[];
    oldLists: ContactList[];
    book: import("./manual.js").ManualBook;
    lists: import("./audience.js").ContactLists;
    summary: {
        digest: string;
        skippedIndexes: number[];
        failed: number;
        added: number;
        existing: number;
        conflicts: number;
        protectedFields: number;
        conflictSamples: {
            id: string;
            field: "name" | "note";
            current: string;
            incoming: string;
            decision: "manual" | "keep" | "file";
        }[];
        created: number;
        links: number;
        dormant: number;
    };
}>;
export type ContactTransferPreview = Awaited<ReturnType<typeof plan>>['summary'];
export type ContactInspection = {
    issues: ContactIssue[];
    preview?: ContactTransferPreview;
};
export declare const inspectContactImport: (input: ContactTransfer) => Promise<ContactInspection>;
export declare const previewContactImport: (input: ContactTransfer) => Promise<{
    digest: string;
    skippedIndexes: number[];
    failed: number;
    added: number;
    existing: number;
    conflicts: number;
    protectedFields: number;
    conflictSamples: {
        id: string;
        field: "name" | "note";
        current: string;
        incoming: string;
        decision: "manual" | "keep" | "file";
    }[];
    created: number;
    links: number;
    dormant: number;
}>;
export declare function commitPlan(input: ContactCommit, prepared: Awaited<ReturnType<typeof plan>>, authorize: () => void, actor: string | undefined, finish?: (tx: Transaction, importId: string) => Promise<void>): Promise<{
    importId: string;
    digest: string;
    skippedIndexes: number[];
    failed: number;
    added: number;
    existing: number;
    conflicts: number;
    protectedFields: number;
    conflictSamples: {
        id: string;
        field: "name" | "note";
        current: string;
        incoming: string;
        decision: "manual" | "keep" | "file";
    }[];
    created: number;
    links: number;
    dormant: number;
}>;
export declare function importContactBundle(input: ContactCommit, authorize: () => void, actor?: string): Promise<{
    importId: string;
    digest: string;
    skippedIndexes: number[];
    failed: number;
    added: number;
    existing: number;
    conflicts: number;
    protectedFields: number;
    conflictSamples: {
        id: string;
        field: "name" | "note";
        current: string;
        incoming: string;
        decision: "manual" | "keep" | "file";
    }[];
    created: number;
    links: number;
    dormant: number;
}>;
export {};
