import type { Transaction } from 'sequelize';
import { type Account } from '../../infrastructure/storage.js';
export type ListScope = Account & {
    kind: 'friends' | 'groups';
};
export type ContactList = {
    id: string;
    type: 'group' | 'tag';
    name: string;
    members: string[];
};
export type ContactLists = {
    revision: number;
    lists: ContactList[];
};
export type ListChange = ListScope & {
    revision: number;
    confirm: boolean;
} & ({
    action: 'save';
    id?: string;
    type: ContactList['type'];
    name: string;
    members: string[];
} | {
    action: 'delete';
    id: string;
} | {
    action: 'move';
    id: string;
    members: string[];
});
export type AudienceFilter = {
    groupIds?: string[];
    tagIds?: string[];
    tagMode?: 'any' | 'all';
    excludeIds?: string[];
};
export type PushRate = {
    intervalMs: number;
    perMinute: number;
    revision: number;
};
export type RateChange = Account & PushRate & {
    confirm: boolean;
};
export declare function listKey(query: ListScope): string;
export declare const listContactLists: (query: ListScope, transaction?: Transaction) => Promise<ContactLists>;
export declare function normalizeFilter(input: AudienceFilter): {
    groupIds: string[];
    tagIds: string[];
    excludeIds: string[];
    tagMode: "all" | "any";
};
export declare function changeContactList(query: ListChange, authorize: () => void): Promise<ContactLists>;
export declare function filterAudience<T extends {
    id: string;
}>(input: ListScope & AudienceFilter, all: T[], transaction?: Transaction): Promise<{
    items: T[];
    filter: {
        groupIds: string[];
        tagIds: string[];
        excludeIds: string[];
        tagMode: "all" | "any";
    };
    labels: string[];
    excluded: number;
}>;
export declare function getPushRate(a: Account): Promise<PushRate>;
export declare function delayedAccounts(): string[];
export declare function setPushRate(input: RateChange, authorize: () => void): Promise<{
    revision: number;
    intervalMs: number;
    perMinute: number;
}>;
export declare function reserveBubble(a: Account): Promise<number>;
