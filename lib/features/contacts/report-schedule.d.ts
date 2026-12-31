import type { ListScope } from './audience.js';
import { type AlertTarget, type NotificationAttempt, type Submit, type NoticeRef } from './notifications.js';
import type { NotificationPeriod } from './notification-statistics.js';
import type { ReportTable } from './sheets.js';
export declare const sections: readonly ["overview", "trend", "failures", "platforms", "bots", "switches"];
export type ReportSection = (typeof sections)[number];
export type ScheduleQuery = ListScope & {
    period: NotificationPeriod;
};
export type ReportSchedule = ScheduleQuery & {
    revision: number;
    enabled: boolean;
    timeZone: string;
    time: string;
    weekday: number;
    monthDay: number;
    sections: ReportSection[];
    targets: AlertTarget[];
    retries: number;
    retrySeconds: number;
    allSources: boolean;
    nextAt?: number;
};
export type ScheduleChange = ReportSchedule & {
    confirm: boolean;
};
export type ReportQuery = ListScope & {
    id: string;
};
export type ReportList = ListScope & {
    period?: NotificationPeriod;
    limit?: number;
    offset?: number;
};
export type ReportRetry = ReportQuery & {
    revision: number;
    confirm: boolean;
    targetIndex?: number;
};
export declare function reportWindow(p: Pick<ReportSchedule, 'timeZone' | 'period' | 'time' | 'weekday' | 'monthDay'>, now: number): {
    due: number;
    next: number;
    from: number;
    until: number;
    label: string;
};
export declare function getContactSyncReportSchedule(q: ScheduleQuery): Promise<ReportSchedule>;
export declare function setContactSyncReportSchedule(q: ScheduleChange, authorize: () => void, app?: string): Promise<ReportSchedule>;
type Destination = {
    state: 'pending' | 'confirmed' | 'failed' | 'unconfirmed' | 'cancelled';
    attempts: NotificationAttempt[];
    round: number;
    nextAt?: number;
};
export type ReportRun = {
    id: string;
    source: ListScope;
    period: NotificationPeriod;
    revision: number;
    planRevision: number;
    createdAt: number;
    from: number;
    until: number;
    due: number;
    label: string;
    text: string;
    deliveries: Destination[];
};
export declare function listContactSyncReports(q: ReportList): Promise<{
    total: number;
    items: ReportRun[];
}>;
export declare function getContactSyncReport(q: ReportQuery): Promise<{
    tables: ReportTable[];
    id: string;
    source: ListScope;
    period: NotificationPeriod;
    revision: number;
    planRevision: number;
    createdAt: number;
    from: number;
    until: number;
    due: number;
    label: string;
    text: string;
    deliveries: Destination[];
}>;
export declare function retryContactSyncReport(q: ReportRetry, authorize: () => void, app?: string): Promise<ReportRun>;
export declare function reportAllowed(ref: NoticeRef, requestId: string): Promise<boolean>;
export declare function dispatchReports(submit: Submit, now?: number): Promise<void>;
export type ReportRetention = {
    days: number;
    revision: number;
};
export type ReportRetentionChange = ScheduleQuery & ReportRetention & {
    confirm: boolean;
};
export declare function getContactSyncReportRetention(q: ScheduleQuery): Promise<{
    days: number;
    revision: number;
}>;
export declare function setContactSyncReportRetention(q: ReportRetentionChange, authorize: () => void, app?: string): Promise<{
    days: number;
    revision: number;
}>;
type ArchiveCursor = {
    createdAt: number;
    id: string;
};
export type ReportArchiveQuery = ScheduleQuery & {
    cursor?: ArchiveCursor;
    limit?: number;
};
export type ReportArchive = {
    items: (ReportRun & {
        tables: ReportTable[];
    })[];
    next?: ArchiveCursor;
};
export declare function exportContactSyncReportArchive(q: ReportArchiveQuery): Promise<ReportArchive>;
export declare function pruneReports(now?: number): Promise<{
    deleted: number;
}>;
export declare function cleanContactSyncReports(q: ScheduleQuery & {
    revision: number;
    confirm: boolean;
}, authorize: () => void): Promise<{
    deleted: number;
}>;
export {};
