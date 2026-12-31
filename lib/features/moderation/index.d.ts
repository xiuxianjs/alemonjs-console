import { type Account } from '../../infrastructure/storage.js';
export type Command = Account & {
    groupId: string;
    userId: string;
    operation: 'mute' | 'unmute' | 'kick';
    seconds?: number;
    requestId: string;
    confirm: boolean;
};
export type Receipt = {
    requestId: string;
    state: string;
};
export declare function mayManage(caller?: string): boolean;
export declare const actions: {
    role(c: Command): Promise<string>;
    execute(c: Command): Promise<boolean>;
};
export declare function moderate(c: Command, caller: string): Promise<Receipt>;
export declare function settleOperations(): Promise<void>;
export declare function activityVersion(a: Account, g: string, u: string): number;
export declare function clearVersions(): void;
export declare function recordActivity(a: Account, g: string, u: string, name: string): void;
export declare function flushActivity(): Promise<void>;
