import { type Group } from './rules.js';
import type { Card } from './cards.js';
export type AnnualQuery = Group & {
    year?: number;
    userId?: string;
};
export declare function archiveAnnual(now: number, stopped?: () => boolean): Promise<void>;
export declare function getGroupAnnualReport(input: AnnualQuery): Promise<{
    year: number;
    currentYear: number;
    zone: number;
    personal: boolean;
    messages: number;
    activeMembers: number;
    activeDays: number;
    longestStreak: number;
    firstDate: string;
    lastDate: string;
    peakDate: string;
    peakMessages: number;
    peakHour: number;
    monthly: number[];
    hourly: number[];
}>;
export declare function getGroupAnnualCard(q: AnnualQuery): Promise<Card>;
