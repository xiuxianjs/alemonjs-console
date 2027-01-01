import { type Account } from '../../infrastructure/storage.js';
export declare function noteGuild(a: Account): boolean;
export declare const seenGuild: (a: Account) => boolean;
export declare function memberDue(a: Account, groupId: string, now?: number): boolean;
export declare function memberStatus(a: Account): {
    failures: number;
    until: number;
    reason: string;
} | undefined;
export declare function memberResult(a: Account, groupId: string, error?: string, now?: number): void;
export declare function resetQQSync(): void;
