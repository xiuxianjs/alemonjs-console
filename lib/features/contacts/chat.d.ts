import type { SocialDestination } from 'alemonjs';
type Address = {
    platform: string;
    botId: string;
    scope: 'group' | 'user';
    id: string;
    destination?: SocialDestination;
};
export declare function recordChat(address: Address, event: Record<string, unknown>): Promise<void>;
export declare function previews(account: Pick<Address, 'platform' | 'botId'>, contacts: import('../../infrastructure/storage.js').Contact[]): Promise<{
    id: string;
    scope: "user" | "group" | undefined;
    destination: SocialDestination | undefined;
    preview: {
        key: any;
        at: any;
        mine: any;
        text: string;
    };
}[]>;
export declare function history(address: Address, before: string, query?: string, sender?: string, around?: string, direction?: string, category?: string): Promise<{
    more: boolean;
    cursor: string;
    items: any[];
}>;
export {};
