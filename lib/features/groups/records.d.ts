import { type Group } from './rules.js';
import { type Event } from './platform.js';
export type Collection = 'requests' | 'challenges' | 'logs';
export type Filter = Group & {
    state?: string;
    limit?: number;
    offset?: number;
};
export type Decision = Group & {
    id: string;
    approve: boolean;
    reason?: string;
    confirm: boolean;
};
export declare function base(g: Group, id: string, userId: string, name: string, detail: string, now?: number): {
    id: string;
    directory: string;
    userId: string;
    name: string;
    detail: string;
    state: string;
    createdAt: number;
    updatedAt: number;
    expiresAt: number;
    actor: string;
    groupId: string;
    platform: string;
    botId: string;
};
export declare function joinInbox(owner: Pick<Group, 'platform' | 'botId'>, offset: number): Promise<{
    id: string;
    groupId: string;
    userId: string;
    name: string;
    note: string;
    state: string;
    time: number;
}[]>;
export declare function records(kind: Collection, input: Filter): Promise<{
    total: number;
    items: {
        id: string;
        userId: string;
        name: string;
        state: string;
        detail: string;
        actor: string;
        createdAt: number;
        updatedAt: number;
        expiresAt: number;
        remaining: number;
        action: string;
        seconds: number;
        reason: string;
    }[];
}>;
export declare function clearObserved(): void;
export declare function rememberGroup(g: Group, e: Event): Promise<void>;
export declare function knownGroups(): Promise<{
    name: string;
    pending: number;
    platform: string;
    botId: string;
    groupId: string;
}[]>;
export declare function incoming(g: Group, e: Event, manualOnly?: boolean): Promise<void>;
export declare function decide(input: Decision, caller: string, policy?: 'blacklist' | 'allowlist', authorize?: () => void): Promise<{
    id: string;
    state: string;
}>;
export declare function syncJoinRequests(input: Group, _caller?: string, authorize?: () => void): Promise<{
    total: number;
    inserted: number;
}>;
