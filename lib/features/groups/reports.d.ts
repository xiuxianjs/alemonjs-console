import { type ReportRun } from './report-history.js';
import { type Group } from './rules.js';
import { type ReportKind, type ReportPlan } from './report-settings.js';
import { type Card } from './cards.js';
export type ReportQuery = Group & {
    kind: ReportKind;
};
export declare function reportRange(kind: ReportKind, zone: number, now: number): {
    from: number;
    until: number;
};
export declare function getGroupReport(q: ReportQuery): Promise<{
    zone: number;
    revision: number;
    card: Card;
    from: number;
    until: number;
    kind: "daily" | "weekly" | "monthly";
}>;
export declare function due(kind: ReportKind, p: ReportPlan, zone: number, now: number): number | undefined;
export declare function pruneReports(now: number): Promise<void>;
type Confirmation = {
    revision: number;
    confirm: boolean;
};
type Action = ReportQuery & Confirmation;
export declare function sendGroupReport(q: Action, _caller?: string, authorize?: () => void): Promise<ReportRun>;
export declare function testGroupReport(q: Action, _caller?: string, authorize?: () => void): Promise<ReportRun>;
export declare function resendGroupReport(q: Action & {
    date: string;
}, _caller?: string, authorize?: () => void): Promise<ReportRun>;
export declare function retryGroupReport(q: Group & Confirmation & {
    id: string;
}, _caller?: string, authorize?: () => void): Promise<ReportRun>;
export declare function runReports(now: number, stopped?: () => boolean): Promise<void>;
export {};
