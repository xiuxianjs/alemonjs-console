import type { SocialDestination } from 'alemonjs';
type Address = {
    platform: string;
    botId: string;
    scope: 'group' | 'user';
    id: string;
    destination?: SocialDestination;
};
export declare function recordChat(address: Address, event: Record<string, unknown>): Promise<void>;
export declare function history(address: Address, before: string): Promise<{
    more: boolean;
    items: any[];
}>;
export {};
