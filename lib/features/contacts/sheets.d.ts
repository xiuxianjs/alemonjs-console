import type { ContactBundle } from './transfer.js';
export declare const columns: {
    id: string;
    name: string;
    note: string;
    groups: string;
    tags: string;
    target: string;
};
type Field = keyof typeof columns;
export type ContactMapping = Partial<Record<Field, string | number | null>>;
export type TableReadOptions = {
    format: 'csv' | 'xlsx' | 'xls';
    sheet?: string;
    headerRow?: number;
    encoding?: 'utf-8' | 'gb18030';
    delimiter?: ',' | ';' | '\t' | '|';
};
export type TableMapOptions = {
    kind: ContactBundle['kind'];
    skipInvalid?: boolean;
    mapping?: ContactMapping;
    separator?: string;
    source?: ContactBundle['source'];
};
export type TableWriteOptions = {
    format: 'csv' | 'xlsx';
    headers?: Partial<Record<Field, string>>;
};
export type ContactTable = {
    headers: string[];
    rows: string[][];
    sheets: string[];
    sheet: string;
    headerRow: number;
    mapping: ContactMapping;
    unsafeIds: Set<string>;
    format: TableReadOptions['format'];
};
export declare function qqExportKind(headers: string[]): ContactBundle['kind'] | undefined;
export declare function readContactTable(data: Uint8Array, options: TableReadOptions): Promise<ContactTable>;
export declare const scientificId: (id: string) => boolean;
export type ContactIssue = {
    source?: ContactBundle['source'];
    kind?: ContactBundle['kind'];
    code?: 'unsafe_id' | 'source_mismatch' | 'invalid_row';
    resolvedBy?: string;
    line: number;
    id: string;
    reason: string;
    row?: {
        name: string;
        note: string;
        groups: string;
        tags: string;
        target: string;
    };
};
export declare function contactIssueCode(x: ContactIssue): NonNullable<ContactIssue['code']>;
export declare function contactCorrectionDraft(issues: ContactIssue[], index: number): {
    index: number;
    id: string;
    name?: string | undefined;
    note?: string | undefined;
    groups?: string | undefined;
    tags?: string | undefined;
    target?: string | undefined;
} | undefined;
export type MappingPreset = {
    options: TableReadOptions;
    mapping: ContactMapping;
    separator?: string;
};
export declare function createMappingPreset(table: ContactTable, options: TableReadOptions, mapping: ContactMapping, separator?: string): MappingPreset;
export declare function applyMappingPreset(table: ContactTable, preset: MappingPreset): ContactMapping;
export declare function mapContactTable(table: ContactTable, options: TableMapOptions): ContactBundle;
export declare function inspectContactTable(table: ContactTable, options: TableMapOptions): {
    bundle?: ContactBundle;
    issues: ContactIssue[];
    lines: number[];
};
export declare function writeContactTable(bundle: ContactBundle, options: TableWriteOptions): Promise<Uint8Array>;
export type FailureExportMode = 'pending' | 'audit';
export declare function writeContactFailures(issues: ContactIssue[], format?: TableWriteOptions['format'], mode?: FailureExportMode): Promise<Uint8Array<ArrayBufferLike>>;
type ReportCell = string | number | null;
export type ReportTable = {
    name: string;
    columns: string[];
    rows: ReportCell[][];
};
export declare function writeReportTables(tables: ReportTable[], format: 'csv' | 'xlsx'): Promise<Uint8Array<any>>;
export {};
