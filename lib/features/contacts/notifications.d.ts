import { type Account } from '../../infrastructure/storage.js';
import type { ListScope } from './audience.js';
import type { PushInput, PushRecord } from './push.js';
export type NotificationEndpoint = {
    scope: 'user' | 'group' | 'channel' | 'direct';
    id: string;
    guildId?: string;
    topic?: string;
};
export type AlertBackup = Account & NotificationEndpoint;
export type AlertTarget = NotificationEndpoint & {
    sender?: Account;
    backups?: AlertBackup[];
};
export type SyncNotifications = {
    revision: number;
    enabled: boolean;
    targets: AlertTarget[];
    intervalSeconds: number;
    suppressDuplicates: boolean;
    notifyRecovery: boolean;
};
export type NotificationChange = ListScope & SyncNotifications & {
    confirm: boolean;
};
export declare const permittedCaller: (app?: string) => boolean;
export declare function routes(a: Account, t: AlertTarget): AlertBackup[];
export declare function listContactSyncSenders(q: ListScope): Promise<{
    platform: string;
    capabilities: {
        user: boolean;
        direct: boolean;
        group: boolean;
        channel: boolean;
    };
    bots: {
        botId: string;
        state: string;
    }[];
}[]>;
export declare function getContactSyncNotifications(q: ListScope): Promise<{
    settings: SyncNotifications;
    capabilities: {
        user: boolean;
        direct: boolean;
        group: boolean;
        channel: boolean;
    };
}>;
export declare function validateTargets(a: Account, list: AlertTarget[], enabled: boolean): AlertTarget[];
export declare function setContactSyncNotifications(q: NotificationChange, authorize: () => void, app?: string): Promise<{
    revision: number;
    enabled: boolean;
    targets: AlertTarget[];
    intervalSeconds: number;
    suppressDuplicates: boolean;
    notifyRecovery: boolean;
}>;
export type NoticeRef = {
    directory: string;
    target: string;
    incident: number;
    recovery: boolean;
    job?: string;
    report?: string;
};
export type NotificationAttempt = AlertBackup & {
    role: number;
    requestId: string;
    startedAt: number;
    endedAt?: number;
    result: 'waiting' | 'sending' | 'confirmed' | 'failed' | 'unconfirmed' | 'cancelled';
    reason?: string;
};
export type NotificationRecord = {
    id: string;
    source: ListScope;
    revision: number;
    createdAt: number;
    updatedAt: number;
    type: 'alert' | 'recovery' | 'test';
    state: 'pending' | 'confirmed' | 'failed' | 'unconfirmed' | 'cancelled';
    attempts: NotificationAttempt[];
    retryOf?: string;
    trigger: 'automatic' | 'test' | 'manual';
    retriedBy?: string;
};
export type NotificationQuery = ListScope & {
    id: string;
};
export type TestNotification = ListScope & {
    revision: number;
    targetIndex: number;
    requestId: string;
    confirm: boolean;
};
export type RetryNotification = NotificationQuery & {
    revision: number;
    confirm: boolean;
};
export declare const decodeNotification: (payload: string) => NotificationRecord;
export declare function getContactSyncNotification(q: NotificationQuery): Promise<NotificationRecord>;
export declare function notificationSources(): Promise<ListScope[]>;
export declare function protectedNotificationIds(d: string): Promise<Set<string>>;
export declare function noticeAllowed(n: NoticeRef, requestId: string): Promise<boolean>;
export type Submit = (input: PushInput, n: NoticeRef) => Promise<PushRecord | null>;
export declare function sendNotification(q: TestNotification | RetryNotification, submit: Submit, authorize: () => void, app?: string, defer?: boolean): Promise<NotificationRecord>;
export declare function dispatchNotifications(submit: Submit, now?: number): Promise<void>;
