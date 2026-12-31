import type { ReportTable } from './sheets.js';
import type { NotificationFilter, NotificationResults } from './notification-history.js';
export type NotificationReportQuery = NotificationFilter & {
    format: 'xlsx' | 'csv';
};
export type NotificationStatistics = NotificationResults['statistics'];
export declare function notificationReportTables(q: NotificationReportQuery, s: NotificationStatistics): {
    tables: ReportTable[];
    total: number;
};
