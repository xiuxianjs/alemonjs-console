import { sql } from '../infrastructure/sql.js';
type Action = 'chat' | 'workflows' | 'assets' | 'trash' | 'restore';
type Pool = Awaited<ReturnType<typeof sql>>;
type Plan = {
    policy: number;
    action: Action;
    token: string;
    expires: number;
    cutoff: number;
    days: number;
    rows: number;
    bytes: number;
    linked: number;
    fingerprint: string;
    session: string;
    database: string;
};
declare function overview(pool: Pool): Promise<{
    database: string;
    owned: boolean;
    fileBytes: number | null;
    pendingSwitch: boolean;
    chatDays: number;
    workflowDays: number;
    rows: {
        kind: "stats" | "chat" | "contacts" | "jobs" | "workflows" | "assets" | "trash" | "other";
        label: string;
        rows: number;
        bytes: number;
    }[];
    measured: number;
}>;
export type StorageOverview = Awaited<ReturnType<typeof overview>>;
export type StoragePreview = Pick<Plan, 'action' | 'token' | 'expires' | 'cutoff' | 'days' | 'rows' | 'bytes' | 'linked'>;
export declare function manageStorage(input: Record<string, unknown>, session: string, authorize: () => void): Promise<{
    database: string;
    owned: boolean;
    fileBytes: number | null;
    pendingSwitch: boolean;
    chatDays: number;
    workflowDays: number;
    rows: {
        kind: "stats" | "chat" | "contacts" | "jobs" | "workflows" | "assets" | "trash" | "other";
        label: string;
        rows: number;
        bytes: number;
    }[];
    measured: number;
} | {
    action: string;
    token: `${string}-${string}-${string}-${string}-${string}`;
    expires: number;
    cutoff: number;
    days: number;
    rows: number;
    bytes: number;
    linked: number;
} | {
    action: unknown;
    rows: number;
    bytes: number;
    token?: undefined;
    expires?: undefined;
    cutoff?: undefined;
    days?: undefined;
    linked?: undefined;
}>;
export {};
