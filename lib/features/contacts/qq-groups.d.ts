import { type Account } from '../../infrastructure/storage.js';
import { readPolicies } from './policy.js';
export type QQGroup = {
    at: number;
    name: string;
    members?: number;
    owner?: string;
    memo?: string;
    category?: string;
    tags?: string[];
    joinedAt?: string;
    role?: string;
};
export declare function readQQGroup(a: Account, id: string): Promise<{
    info: any;
    bot: any;
}>;
export declare function refreshQQGroups(a: Account, active: () => boolean, interval: number, signal: AbortSignal, fetchGroup?: typeof readQQGroup): Promise<number | undefined>;
export declare function scheduleQQGroups(a: Account, book: Awaited<ReturnType<typeof readPolicies>>, online: () => boolean, signal: AbortSignal): void;
export declare function stopQQGroups(): Promise<void>;
