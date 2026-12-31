import type { Account } from '../infrastructure/storage.js';
export type Options = {
    legacyRoot?: string;
    database?: string;
    syncSeconds?: number;
    syncAccounts?: Account[];
    recent?: boolean;
    groupReaders?: string[];
    pushers?: string[];
    moderators?: string[];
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
