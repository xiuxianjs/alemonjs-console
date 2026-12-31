import { type Group } from './rules.js';
type Candidate = {
    userId: string;
    name: string;
    joinedAt: number;
    lastSeen: number;
};
export declare function clearCleanup(): void;
export declare function expirePlans(now: number): void;
export declare function listInactive(input: Group & {
    days: number;
}): Promise<Candidate[]>;
export declare function previewCleanup(input: Group & {
    days: number;
}, caller: string): Promise<{
    id: `${string}-${string}-${string}-${string}-${string}`;
    expiresAt: number;
    since: number;
    days: number;
    total: number;
    items: Candidate[];
}>;
export declare function resolveCleanup(input: Group & {
    id: string;
    execute: boolean;
    confirm: boolean;
}, caller: string, authorized?: () => Promise<boolean>): Promise<{
    cancelled: boolean;
    items: {
        userId: string;
        state: string;
    }[];
}>;
export {};
