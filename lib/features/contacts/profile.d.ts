import { type FieldDecisions, type SyncRecord } from './sync-log.js';
import { type Contact } from '../../infrastructure/storage.js';
import { type ListScope } from './audience.js';
import { owners, type SavedContact } from './manual.js';
export type ContactProfileQuery = ListScope & {
    id: string;
};
export type ContactProfileChange = ContactProfileQuery & {
    digest: string;
    confirm: boolean;
    name?: string | null;
    note?: string | null;
    groupIds?: string[];
    tagIds?: string[];
};
import { differences } from './decisions.js';
export type ContactConflictQuery = ListScope & {
    offset?: number;
    limit?: number;
};
export declare const listContactConflicts: (q: ContactConflictQuery) => Promise<{
    items: {
        id: string;
        name: string;
        note: string;
        synced: Contact;
        fields: ReturnType<typeof owners>;
        conflicts: ReturnType<typeof differences>;
    }[];
    total: number;
    names: number;
    notes: number;
    offset: number;
    limit: number;
    updatedAt: number;
    digest: string;
}>;
export type ContactConflicts = Awaited<ReturnType<typeof listContactConflicts>>;
declare function loadProfile(q: ContactProfileQuery): Promise<{
    profile: {
        kind: "friends" | "groups";
        id: string;
        name: string;
        note: string;
        synced: {
            id: string;
            name: string;
            note: string;
        } | undefined;
        fields: Partial<Record<import("./manual.js").ContactField, "manual" | "import">>;
        conflicts: ("name" | "note")[];
        origin: "manual" | "import" | "profile" | "platform";
        lists: {
            id: string;
            type: "group" | "tag";
            name: string;
            selected: boolean;
        }[];
        digest: string;
        platform: string;
        botId: string;
    };
    book: import("./manual.js").ManualBook;
    lists: import("./audience.js").ContactLists;
    local: SavedContact | undefined;
    qqSyncedName: string | undefined;
}>;
export type ContactProfile = Awaited<ReturnType<typeof loadProfile>>['profile'];
export declare const getContactProfile: (q: ContactProfileQuery) => Promise<{
    kind: "friends" | "groups";
    id: string;
    name: string;
    note: string;
    synced: {
        id: string;
        name: string;
        note: string;
    } | undefined;
    fields: Partial<Record<import("./manual.js").ContactField, "manual" | "import">>;
    conflicts: ("name" | "note")[];
    origin: "manual" | "import" | "profile" | "platform";
    lists: {
        id: string;
        type: "group" | "tag";
        name: string;
        selected: boolean;
    }[];
    digest: string;
    platform: string;
    botId: string;
}>;
export declare const updateContactProfile: (q: ContactProfileChange, authorize: () => void) => Promise<{
    kind: "friends" | "groups";
    id: string;
    name: string;
    note: string;
    synced: {
        id: string;
        name: string;
        note: string;
    } | undefined;
    fields: Partial<Record<import("./manual.js").ContactField, "manual" | "import">>;
    conflicts: ("name" | "note")[];
    origin: "manual" | "import" | "profile" | "platform";
    lists: {
        id: string;
        type: "group" | "tag";
        name: string;
        selected: boolean;
    }[];
    digest: string;
    platform: string;
    botId: string;
}>;
export type ContactResolution = ListScope & {
    digest: string;
    confirm: boolean;
} & ({
    changes: ({
        id: string;
    } & FieldDecisions)[];
    all?: never;
} | {
    all: FieldDecisions;
    changes?: never;
});
export declare const resolveContactConflicts: (q: ContactResolution, authorize: () => void, app?: string) => Promise<SyncRecord>;
export {};
