import { type ImportHistory, type ImportQuery } from './import-log.js';
import { type ContactCommit } from './transfer.js';
export type ContactJobInput = ContactCommit & {
    requestId: string;
};
export type ContactJobRetry = ImportQuery & {
    digest: string;
    confirm: boolean;
};
export type ContactJobCancel = ImportQuery & {
    confirm: boolean;
};
export type ContactJob = {
    id: string;
    state: 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
    retries: number;
    retryable: boolean;
    failedRows?: number;
    total: number;
    processed: number;
    createdAt: number;
    updatedAt: number;
    fileName: string;
    importId?: string;
    accepted?: number;
    skipped?: number;
    error?: string;
};
export declare function getContactImportJob(q: ImportQuery, app?: string): Promise<ContactJob>;
export declare function listContactImportJobs(q: ImportHistory, app?: string): Promise<{
    total: number;
    items: ContactJob[];
}>;
export declare function createContactImportJob(input: ContactJobInput, authorize: () => void, app?: string): Promise<ContactJob>;
export declare function changeContactJobState(q: ImportQuery, pause: boolean, authorize: () => void, app?: string): Promise<ContactJob>;
export declare function previewContactJobRetry(q: ImportQuery, app?: string): Promise<{
    digest: string;
    overwrite: boolean;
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
export declare function retryContactImportJob(q: ContactJobRetry, authorize: () => void, app?: string): Promise<ContactJob>;
export declare function cancelContactImportJob(q: ContactJobCancel, authorize: () => void, app?: string): Promise<ContactJob>;
export declare function tickContactImports(): Promise<void> | undefined;
export declare function startContactImports(): Promise<void>;
export declare function stopContactImports(): Promise<void>;
