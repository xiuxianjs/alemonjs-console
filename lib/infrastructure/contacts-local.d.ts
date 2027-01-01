import { type SocialDestination } from 'alemonjs';
type Account = {
    platform: string;
    botId: string;
};
type Contact = {
    id: string;
    name: string;
    note: string;
    manual?: boolean;
    server?: boolean;
    reach?: SocialContactReach;
};
type Snapshot = Account & {
    items: Contact[];
    partial?: boolean;
    updatedAt: number;
};
export type SocialContactReach = {
    relation: 'active' | 'removed' | 'unknown';
    proactive: 'yes' | 'no' | 'unknown';
    source: 'event' | 'history' | 'sync' | 'manual' | 'import';
    firstSeen: number;
    lastInteraction?: number;
    interactions: number;
    permissionAt?: number;
    /** Derived for UI and batch selection, never persisted as the source of truth. */
    blockedReason?: string;
    lastPush?: {
        at: number;
        state: 'confirmed' | 'failed' | 'unconfirmed';
        detail: string;
    };
};
type Kind = 'friends' | 'groups';
type Entry = SocialContactReach & {
    id: string;
    name: string;
    receipts?: string[];
    relationAt?: number;
};
type Target = Pick<SocialDestination, 'scope' | 'id'>;
declare function blocked(info?: SocialContactReach): "" | "关系已解除" | "目标禁止主动消息";
declare function close(): void;
declare function accounts(): Account[];
declare function reason(a: Account, t: Target): "" | "关系已解除" | "目标禁止主动消息";
declare function recordDelivery(a: Account, t: Target, result: NonNullable<SocialContactReach['lastPush']>): void;
declare function recordRemoval(a: Account, t: Target, started: number): void;
declare function recordPermission(a: Account, id: string, enabled: boolean, started: number): void;
declare function observeContact(e: Record<string, unknown>): void;
declare function observedContact(a: Account, kind: Kind, id: string): Contact | undefined;
declare function get(a: Account, t: Target): {
    id: string;
    name: string;
    reach: SocialContactReach;
} | undefined;
declare function list(a: Account, k: Kind): {
    id: string;
    name: string;
    reach: SocialContactReach;
}[];
declare function enrich<T extends Snapshot>(snapshot: T, k: Kind, panel?: boolean): T;
declare function recordSnapshot(a: Account, k: Kind, items: Contact[], at: number, { complete, manual, seedOnly }?: {
    complete?: boolean;
    manual?: boolean;
    seedOnly?: boolean;
}): void;
declare function restore(a: Account, k: Kind, old: Entry): void;
export declare function importReach(rows: {
    account: Account;
    kind: Kind;
    payload: string;
}[], repair: boolean): void;
declare function history(a: Account, t: Target, name: string, at: number, count?: number): void;
declare function summarize(items: Contact[]): {
    total: number;
    active: number;
    removed: number;
    yes: number;
    no: number;
    unknown: number;
};
/** Plugin-owned store for hosts without the shared contact service. */
export declare const localContacts: {
    accounts: typeof accounts;
    get: typeof get;
    list: typeof list;
    observe: typeof observeContact;
    reason: typeof reason;
    blocked: typeof blocked;
    recordDelivery: typeof recordDelivery;
    recordPermission: typeof recordPermission;
    recordRemoval: typeof recordRemoval;
    recordSnapshot: typeof recordSnapshot;
    observedContact: typeof observedContact;
    enrich: typeof enrich;
    summarize: typeof summarize;
    restore: typeof restore;
    history: typeof history;
    close: typeof close;
};
export {};
