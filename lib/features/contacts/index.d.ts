import { type Contact, type Kind, type Snapshot } from '../../infrastructure/storage.js';
export type Query = {
    platform: string;
    botId: string;
    groupId?: string;
    search?: string;
    offset?: number;
    limit?: number;
};
export declare function list(kind: Kind, query: Query): Promise<{
    total: number;
    offset: number;
    limit: number;
    items: Contact[];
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
