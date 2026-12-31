import { type ListScope } from './audience.js';
import { type ContactImportRecord, type FailureReport, type ImportQuery, type ImportHistory, type UndoImport } from './import-log.js';
import type { ContactIssue, MappingPreset } from './sheets.js';
export type ContactTemplate = MappingPreset & {
    id: string;
    name: string;
};
export type ContactTemplates = {
    revision: number;
    items: ContactTemplate[];
};
export type TemplateChange = ListScope & {
    revision: number;
} & ({
    action: 'save';
    name: string;
    id?: string;
    preset: MappingPreset;
} | {
    action: 'delete';
    id: string;
    confirm: boolean;
});
export declare const listContactTemplates: (q: ListScope) => Promise<ContactTemplates>;
export declare function changeContactTemplate(q: TemplateChange, authorize: () => void): Promise<ContactTemplates>;
export declare function listContactImports(q: ImportHistory, app?: string): Promise<{
    total: number;
    items: ContactImportRecord[];
}>;
export declare function getContactFailures(q: ImportQuery, app?: string): Promise<ContactIssue[]>;
export declare function reportContactFailures(q: FailureReport, authorize: () => void, actor?: string): Promise<ContactImportRecord>;
export declare function undoContactImport(q: UndoImport, authorize: () => void, app?: string): Promise<ContactImportRecord>;
export type ContactCorrection = {
    index: number;
    id: string;
} & Partial<NonNullable<ContactIssue['row']>>;
export type CorrectionQuery = ImportQuery & {
    changes: ContactCorrection[];
    overwrite?: boolean;
};
export type CorrectionCommit = CorrectionQuery & {
    digest: string;
    confirm: boolean;
};
export declare const previewContactCorrections: (q: CorrectionQuery, app?: string) => Promise<{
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
export declare const importContactCorrections: (q: CorrectionCommit, authorize: () => void, actor?: string) => Promise<{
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
