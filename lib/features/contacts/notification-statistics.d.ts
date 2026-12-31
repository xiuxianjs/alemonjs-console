import type { NotificationRecord, NotificationAttempt } from './notifications.js';
export type NotificationPeriod = 'day' | 'week' | 'month';
export type PeriodOptions = {
    period?: NotificationPeriod;
    timeZone?: string;
};
type Range = PeriodOptions & {
    from?: number;
    until?: number;
};
declare function node(a: NotificationAttempt): {
    platform: string;
    botId: string;
    role: number;
};
export declare function collectStatistics({ period, timeZone, from, until }: Range): {
    add: (r: NotificationRecord, match: (a: NotificationAttempt) => boolean) => void;
    result: () => {
        period: NotificationPeriod;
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
            from: ReturnType<typeof node>;
            to: ReturnType<typeof node>;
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
    };
};
export {};
