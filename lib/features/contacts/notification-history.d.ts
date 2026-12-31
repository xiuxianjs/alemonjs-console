import { type PeriodOptions } from './notification-statistics.js';
import type { ListScope } from './audience.js';
import { type NotificationRecord, type NotificationAttempt, type Submit } from './notifications.js';
type Cursor = {
    createdAt: number;
    id: string;
};
export type NotificationFilter = ListScope & PeriodOptions & {
    allSources?: boolean;
    sourcePlatform?: string;
    sourceBotId?: string;
    senderPlatform?: string;
    senderBotId?: string;
    type?: NotificationRecord['type'];
    state?: NotificationRecord['state'];
    from?: number;
    until?: number;
};
export type NotificationPage = NotificationFilter & {
    offset?: number;
    limit?: number;
};
export type NotificationExport = NotificationFilter & {
    cursor?: Cursor;
    limit?: number;
};
export type NotificationBatch = ListScope & {
    items: (ListScope & {
        id: string;
        revision: number;
    })[];
    confirm: boolean;
};
export type NotificationRetention = ListScope & {
    revision: number;
    days: number;
    confirm: boolean;
};
export declare function getContactSyncNotificationRetention(q: ListScope): Promise<{
    revision: number;
    days: number;
}>;
export declare function setContactSyncNotificationRetention(q: NotificationRetention, authorize: () => void): Promise<{
    revision: number;
    days: number;
}>;
export declare function pruneNotifications(now?: number): Promise<number>;
export declare function listContactSyncNotifications(q: NotificationPage): Promise<{
    total: number;
    items: NotificationRecord[];
    statistics: {
        period: import("./notification-statistics.js").NotificationPeriod;
        timeZone: string;
        sparse: boolean;
        trend: {
            successRate: number | null;
            notifications: number;
            switches: number;
            retries: number;
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
            start: string;
        }[];
        failureReasons: {
            reason: string;
            count: number;
            share: number;
        }[];
        platforms: ({
            primary: number;
            backup: number;
            switches: number;
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
        } & {
            platform: string;
        } & {
            successRate: number | null;
        })[];
        senders: ({
            primary: number;
            backup: number;
            switches: number;
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
        } & {
            platform: string;
            botId: string;
        } & {
            successRate: number | null;
        })[];
        routes: ({
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
        } & {
            from: ReturnType<(a: NotificationAttempt) => {
                platform: string;
                botId: string;
                role: number;
            }>;
            to: ReturnType<(a: NotificationAttempt) => {
                platform: string;
                botId: string;
                role: number;
            }>;
        } & {
            successRate: number | null;
        })[];
        switchedNotifications: number;
        rescued: number;
        primary: {
            successRate: number | null;
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
        };
        backup: {
            successRate: number | null;
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
        };
        delivery: {
            successRate: number | null;
            notifications: number;
            switches: number;
            retries: number;
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
        };
        successRate: number | null;
        total: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        pending: number;
        cancelled: number;
        switches: number;
        retries: number;
        attempts: number;
    };
}>;
export type NotificationResults = Awaited<ReturnType<typeof listContactSyncNotifications>>;
export declare const getContactSyncNotificationStats: (q: NotificationFilter) => Promise<{
    period: import("./notification-statistics.js").NotificationPeriod;
    timeZone: string;
    sparse: boolean;
    trend: {
        successRate: number | null;
        notifications: number;
        switches: number;
        retries: number;
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
        start: string;
    }[];
    failureReasons: {
        reason: string;
        count: number;
        share: number;
    }[];
    platforms: ({
        primary: number;
        backup: number;
        switches: number;
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
    } & {
        platform: string;
    } & {
        successRate: number | null;
    })[];
    senders: ({
        primary: number;
        backup: number;
        switches: number;
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
    } & {
        platform: string;
        botId: string;
    } & {
        successRate: number | null;
    })[];
    routes: ({
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
    } & {
        from: ReturnType<(a: NotificationAttempt) => {
            platform: string;
            botId: string;
            role: number;
        }>;
        to: ReturnType<(a: NotificationAttempt) => {
            platform: string;
            botId: string;
            role: number;
        }>;
    } & {
        successRate: number | null;
    })[];
    switchedNotifications: number;
    rescued: number;
    primary: {
        successRate: number | null;
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
    };
    backup: {
        successRate: number | null;
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
    };
    delivery: {
        successRate: number | null;
        notifications: number;
        switches: number;
        retries: number;
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
    };
    successRate: number | null;
    total: number;
    confirmed: number;
    failed: number;
    unconfirmed: number;
    pending: number;
    cancelled: number;
    switches: number;
    retries: number;
    attempts: number;
}>;
export declare function exportContactSyncNotifications(q: NotificationExport): Promise<{
    content: string;
    count: number;
    next: Cursor | undefined;
}>;
export declare function retryContactSyncNotifications(q: NotificationBatch, submit: Submit, authorize: () => void, app?: string): Promise<{
    id: string;
    retryId?: string;
    reason?: string;
}[]>;
export {};
