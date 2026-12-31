import type { CommandFinishedContext, EventFinishedContext } from 'alemonjs';
import { type Account } from '../../infrastructure/storage.js';
export type MessageQuery = Account & {
    from: number;
    until: number;
    scope?: 'group' | 'private';
};
export declare function recordMessage({ event, name, reason, hasSendAttempted, hasSendSucceeded }: EventFinishedContext, now?: number): Promise<void>;
export declare function recordCommand(c: CommandFinishedContext, now?: number): Promise<void>;
type CommandCounts = Pick<CommandFinishedContext, 'app' | 'kind' | 'command'> & {
    completed: number;
    failed: number;
    denied: number;
    invalid: number;
};
export declare function pruneMessages(now?: number): Promise<number>;
export declare function messageStats(q: MessageQuery): Promise<{
    commands: CommandCounts[];
    trend: {
        messages: number;
        private: number;
        group: number;
        errors: number;
        replied: number;
        replyFailed: number;
        users: number;
        date: number;
    }[];
    messages: number;
    private: number;
    group: number;
    errors: number;
    replied: number;
    replyFailed: number;
    users: number;
}>;
export declare function statisticsAccounts(): Promise<Account[]>;
export declare function runtimeToday(now?: number): Promise<{
    messages: number;
    users: number;
    replied: number;
    failed: number;
    errors: number;
}>;
export {};
