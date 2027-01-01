import { type Transaction } from 'sequelize';
import type { ListScope } from './audience.js';
export type ConflictPolicy = 'review' | 'keep' | 'platform';
export type SyncPolicy = {
    channelMode?: 'auto' | 'always' | 'off';
    enabled: boolean;
    intervalSeconds: number;
    name: ConflictPolicy;
    note: ConflictPolicy;
    retentionDays: number;
    retries: number;
    retrySeconds: number;
    alertAfter: number;
};
export declare const layers: readonly ["global", "kind", "platform", "platformKind", "bot", "botKind"];
export type PolicyLayer = (typeof layers)[number];
export type PolicyChange = ListScope & {
    layer: PolicyLayer;
    values: Partial<SyncPolicy>;
    revision: number;
    confirm: boolean;
};
type PolicyBook = {
    revision: number;
    rules: Record<string, Partial<SyncPolicy>>;
};
export declare const readPolicies: (tx?: Transaction) => Promise<PolicyBook>;
export declare function scope(q: ListScope): {
    kind: "friends" | "groups";
    platform: string;
    botId: string;
};
export declare function policyFor(q: ListScope, book: PolicyBook): {
    revision: number;
    defaults: SyncPolicy;
    overrides: {
        layer: "platform" | "bot" | "kind" | "global" | "platformKind" | "botKind";
        values: Partial<SyncPolicy>;
    }[];
    effective: {
        channelMode?: "auto" | "always" | "off";
        enabled: boolean;
        intervalSeconds: number;
        name: ConflictPolicy;
        note: ConflictPolicy;
        retentionDays: number;
        retries: number;
        retrySeconds: number;
        alertAfter: number;
    };
};
export type ContactSyncPolicy = ReturnType<typeof policyFor>;
export declare const getContactSyncPolicy: (q: ListScope) => Promise<{
    revision: number;
    defaults: SyncPolicy;
    overrides: {
        layer: "platform" | "bot" | "kind" | "global" | "platformKind" | "botKind";
        values: Partial<SyncPolicy>;
    }[];
    effective: {
        channelMode?: "auto" | "always" | "off";
        enabled: boolean;
        intervalSeconds: number;
        name: ConflictPolicy;
        note: ConflictPolicy;
        retentionDays: number;
        retries: number;
        retrySeconds: number;
        alertAfter: number;
    };
}>;
export declare const setContactSyncPolicy: (q: PolicyChange, authorize: () => void) => Promise<{
    revision: number;
    defaults: SyncPolicy;
    overrides: {
        layer: "platform" | "bot" | "kind" | "global" | "platformKind" | "botKind";
        values: Partial<SyncPolicy>;
    }[];
    effective: {
        channelMode?: "auto" | "always" | "off";
        enabled: boolean;
        intervalSeconds: number;
        name: ConflictPolicy;
        note: ConflictPolicy;
        retentionDays: number;
        retries: number;
        retrySeconds: number;
        alertAfter: number;
    };
}>;
export type SyncState = {
    lastAttemptAt?: number;
    lastSuccessAt?: number;
    lastFailureAt?: number;
    lastError?: string;
    failures: number;
    attempt: number;
    acknowledgedAt?: number;
    recoveredAt?: number;
    requestedAt?: number;
    alertedAt?: number;
    incidentAt?: number;
};
export declare function readState(q: ListScope, tx?: Transaction): Promise<SyncState>;
export declare function describe(s: SyncState, p: SyncPolicy, q?: ListScope): {
    enabled: boolean;
    channelWaiting: boolean;
    cooling: boolean;
    retrying: boolean;
    nextAt: number | undefined;
    alert: boolean;
    lastAttemptAt?: number;
    lastSuccessAt?: number;
    lastFailureAt?: number;
    lastError?: string;
    failures: number;
    attempt: number;
    acknowledgedAt?: number;
    recoveredAt?: number;
    requestedAt?: number;
    alertedAt?: number;
    incidentAt?: number;
};
export type SyncStatus = ReturnType<typeof describe>;
export declare function getContactSyncStatus(q: ListScope): Promise<{
    supported: boolean;
    memberStatus?: {
        failures: number;
        until: number;
        reason: string;
    } | undefined;
    directoryEnabled: boolean;
    enabled: boolean;
    channelWaiting: boolean;
    cooling: boolean;
    retrying: boolean;
    nextAt: number | undefined;
    alert: boolean;
    lastAttemptAt?: number;
    lastSuccessAt?: number;
    lastFailureAt?: number;
    lastError?: string;
    failures: number;
    attempt: number;
    acknowledgedAt?: number;
    recoveredAt?: number;
    requestedAt?: number;
    alertedAt?: number;
    incidentAt?: number;
}>;
export type SyncControl = ListScope & {
    confirm: boolean;
    lastAttemptAt: number;
};
export declare const controlSync: (q: SyncControl, retry: boolean, authorize: () => void) => Promise<{
    enabled: boolean;
    channelWaiting: boolean;
    cooling: boolean;
    retrying: boolean;
    nextAt: number | undefined;
    alert: boolean;
    lastAttemptAt?: number;
    lastSuccessAt?: number;
    lastFailureAt?: number;
    lastError?: string;
    failures: number;
    attempt: number;
    acknowledgedAt?: number;
    recoveredAt?: number;
    requestedAt?: number;
    alertedAt?: number;
    incidentAt?: number;
}>;
export declare function syncResult(q: ListScope, success: boolean, tx: Transaction, reason?: string): Promise<{
    channelMode?: "auto" | "always" | "off";
    enabled: boolean;
    intervalSeconds: number;
    name: ConflictPolicy;
    note: ConflictPolicy;
    retentionDays: number;
    retries: number;
    retrySeconds: number;
    alertAfter: number;
}>;
export declare function states(): Promise<Map<string, {
    scope: {
        platform: string;
        botId: string;
        kind: ListScope["kind"];
    };
    state: SyncState;
}>>;
export declare function listContactSyncAlerts(): Promise<{
    enabled: boolean;
    channelWaiting: boolean;
    cooling: boolean;
    retrying: boolean;
    nextAt: number | undefined;
    alert: boolean;
    lastAttemptAt?: number;
    lastSuccessAt?: number;
    lastFailureAt?: number;
    lastError?: string;
    failures: number;
    attempt: number;
    acknowledgedAt?: number;
    recoveredAt?: number;
    requestedAt?: number;
    alertedAt?: number;
    incidentAt?: number;
    platform: string;
    botId: string;
    kind: ListScope["kind"];
}[]>;
export type SyncAlert = ListScope & SyncStatus;
export declare function pruneHistory(now?: number): Promise<void>;
export {};
