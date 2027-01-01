import { type Contact, type Kind, type Snapshot } from '../../infrastructure/storage.js';
export type Query = {
    recentScope?: Contact['scope'];
    platform: string;
    botId: string;
    groupId?: string;
    search?: string;
    offset?: number;
    limit?: number;
};
export declare function list(kind: Kind, query: Query, panel?: boolean): Promise<{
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
} | {
    total: number;
    offset: number;
    limit: number;
    items: Contact[];
    stats?: {
        total: number;
        active: number;
        removed: number;
        yes: number;
        no: number;
        unknown: number;
    } | undefined;
    platform: string;
    botId: string;
    kind: Kind;
    groupId?: string;
    partial?: boolean;
    updatedAt: number;
}>;
export declare function sync(...args: Parameters<typeof syncBatch>): Promise<Snapshot>;
export declare function syncBatch(query: Query, kind: 'friends' | 'groups' | 'members', fetchRows: () => Promise<Contact[] | {
    rows: Contact[];
    partial: boolean;
}>, check?: () => void, source?: 'auto' | 'panel' | 'plugin', app?: string): Promise<{
    snapshot: Snapshot;
    groupIds: string[];
}>;
export declare function drain(): Promise<void>;
