import { social } from '../features/contacts/management.js';
import { type Account, type Contact } from './storage.js';
export type Directory = 'friends' | 'groups' | 'members';
export type Batch = {
    rows: Contact[];
    partial: boolean;
};
export declare const friends: Set<string>;
export declare const groups: Set<string>;
export { ambiguous } from './routing.js';
export declare function discover(): Promise<{
    platform: string;
    botId: string;
    ready: boolean;
    canRouteByBotId?: boolean;
    heartbeatRttMs?: number;
}[]>;
export declare function fetchList(a: Account, kind: Directory, groupId?: string, check?: () => void, ordinaryGroup?: boolean): Promise<Batch>;
export declare const platform: {
    discover: typeof discover;
    fetchList: typeof fetchList;
    social: typeof social;
};
