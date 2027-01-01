import type { Account } from '../infrastructure/storage.js';
export type Options = {
    legacyRoot?: string;
    database?: string;
    chatDays?: number;
    workflowDays?: number;
    syncSeconds?: number;
    syncAccounts?: Account[];
    recent?: boolean;
    statistics?: boolean;
    activity?: boolean;
};
export declare const collectionDefaults: {
    recent: boolean;
    statistics: boolean;
    activity: boolean;
};
export declare function config(): Options;
export declare function collecting(key: keyof typeof collectionDefaults): boolean;
export declare const historyDefaults: {
    chatDays: number;
    workflowDays: number;
};
export declare function historyDays(key: keyof typeof historyDefaults): number;
