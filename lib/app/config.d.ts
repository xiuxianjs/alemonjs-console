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
export declare function config(): Options;
