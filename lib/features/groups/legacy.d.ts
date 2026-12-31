import { validate, type Group } from './rules.js';
declare const counts: {
    muted: number;
    kicked: number;
    recalled: number;
    approved: number;
    rejected: number;
    verified: number;
};
type Counts = typeof counts;
export declare function listLegacyGroups(input: {
    platform: string;
    botId: string;
}): Promise<{
    items: {
        groupId: string;
        imported: boolean;
    }[];
}>;
export declare function previewLegacyGroup(input: Group): Promise<Report>;
type Report = {
    actor: string;
    fingerprint: string;
    imported: boolean;
    at: number;
    preserveRules: boolean;
    stats: Counts;
    rules: ReturnType<typeof validate>;
    ignoredRoles: number;
    conflicts: number;
    speakers: number;
    names: number;
};
export declare function importLegacyGroup(input: Group & {
    fingerprint: string;
    confirm: boolean;
}, actor: string, authorize?: () => void): Promise<Report>;
export declare function groupStats(input: Group): Promise<{
    muted: number;
    kicked: number;
    recalled: number;
    approved: number;
    rejected: number;
    verified: number;
}>;
export {};
