import type { SocialDestination } from 'alemonjs';
export type Address = {
    platform: string;
    botId: string;
    scope: 'group' | 'user';
    id: string;
    destination?: SocialDestination;
};
export declare function roomKey({ platform, botId, scope, id, destination }: Address): string;
export type ButtonPreview = {
    offset: number;
    rows: string[][];
};
export declare function recordChat(address: Address, event: Record<string, unknown>, delivery?: {
    transaction?: import('sequelize').Transaction;
    jobId: string;
}, outgoing?: {
    receipts: string[];
    existing: boolean;
    plugin?: string;
}, buttonGroups?: ButtonPreview[]): Promise<boolean | undefined>;
export declare function replay(data: string): Promise<boolean | undefined>;
export declare function resolveOriginal(address: Address, key: string, authorize: () => void): Promise<any>;
export declare function readerIdentity(actor: {
    administrator: boolean;
    id: string;
}): Promise<string>;
export declare function pairReader(actor: {
    administrator: boolean;
    id: string;
    remainingMs: number;
}, token: string, authorize: () => void): Promise<{
    paired: boolean;
} | {
    code: `${string}-${string}-${string}-${string}-${string}`;
} | undefined>;
export declare function readThrough(address: Address, operator: string, key: string, authorize?: () => void): Promise<boolean>;
export declare function previews(account: Pick<Address, 'platform' | 'botId'>, contacts: import('../../infrastructure/storage.js').Contact[], operator?: string): Promise<{
    id: string;
    scope: "user" | "group" | undefined;
    destination: SocialDestination | undefined;
    preview: {
        key: any;
        at: any;
        mine: any;
        text: string;
    } | {
        key: any;
        at: any;
        mine: any;
        text: string;
        unread: number;
        mentions: number;
        firstUnread: string | undefined;
    } | {
        key: any;
        at: any;
        mine: any;
        text: string;
        unread: number;
        mentions: number;
    };
}[]>;
export declare function starredMessages(address: Address, keys: string[]): Promise<any[]>;
export declare function history(address: Address, before: string, query?: string, sender?: string, around?: string, direction?: string, category?: string, after?: string): Promise<{
    more: boolean;
    cursor: string;
    items: any[];
    newer?: boolean | undefined;
}>;
