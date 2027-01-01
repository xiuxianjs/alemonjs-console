import { type Transaction } from 'sequelize';
export type Account = {
    platform: string;
    botId: string;
};
export type Kind = 'friends' | 'groups' | 'recent' | 'members';
export type Reach = import('./contacts-local.js').SocialContactReach & {
    qqGroup?: import('../features/contacts/qq-groups.js').QQGroup;
};
export type Contact = {
    reach?: Reach;
    id: string;
    name: string;
    note: string;
    server?: boolean;
    manual?: boolean;
    localName?: boolean;
    localNote?: boolean;
    role?: string;
    joinedAt?: number;
    protected?: boolean;
    scope?: 'user' | 'group';
    destination?: import('alemonjs').SocialDestination;
    lastSeen?: number;
    count?: number;
};
export type Snapshot = Account & {
    kind: Kind;
    groupId?: string;
    partial?: boolean;
    updatedAt: number;
    items: Contact[];
};
export declare function isPluginCaller(value: unknown): value is string;
export declare function validId(v: unknown): v is string;
export declare function account(value: unknown): Account;
export declare function hash(...values: unknown[]): string;
export declare const owner: (a: Account) => string;
export declare function key(a: Account, kind: Kind, groupId?: string): string;
export declare function recentKey(row: Pick<Contact, 'scope' | 'id' | 'destination'>): string;
export declare function read(a: Account, kind: Kind, groupId?: string, transaction?: Transaction): Promise<Snapshot>;
export declare function withActivity(a: Account, groupId: string, items: Contact[]): Promise<Contact[]>;
export declare function page(a: Account, kind: Kind, groupId: string, search: string, offset: number, limit: number, recentScope?: Contact['scope']): Promise<{
    total: number;
    offset: number;
    limit: number;
    updatedAt: number;
    partial: boolean;
    items: Contact[];
    groupId?: string | undefined;
    kind: Kind;
    platform: string;
    botId: string;
}>;
export declare function getMember(a: Account, groupId: string, userId: string): Promise<{
    updatedAt: number;
    partial: boolean;
    target: Contact | undefined;
}>;
type SnapshotObserver = (previous: Snapshot, current: Snapshot, tx: Transaction) => Promise<void>;
export declare function save(data: Snapshot, onlyMissing?: boolean, observer?: SnapshotObserver, check?: () => void): Promise<Snapshot>;
export declare function storeSnapshot(data: Snapshot, transaction: Transaction, onlyMissing?: boolean, observer?: SnapshotObserver, restoring?: boolean): Promise<Snapshot>;
export declare function savedAccounts(): Promise<Account[]>;
export declare function migrateLegacy(): Promise<void>;
export {};
