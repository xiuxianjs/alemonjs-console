import { type Group } from './rules.js';
export type Period = 'today' | 'yesterday' | 'week' | 'month' | '7d' | '30d';
export type InteractionQuery = Group & {
    period?: Period;
    page?: number;
    userId?: string;
};
export declare const periods: Record<Period, string>;
export declare function interval(period: Period, zone: number, now: number): {
    from: number;
    until: number;
};
export declare function scope(g: Group): string;
export declare function inScope(g: Group, channel?: string): boolean;
export declare function countInteraction(g: Group, u: string, name: string, mid: string, channel: string, at: number): Promise<boolean>;
export declare function setVisibility(g: Group, u: string, hidden: boolean, revision: number): Promise<void>;
export declare function pruneInteraction(now: number, stopped?: () => boolean): Promise<void>;
export declare function getGroupInteraction(input: InteractionQuery): Promise<{
    period: Period;
    from: number;
    until: number;
    zone: number;
    page: number;
    size: number;
    total: number;
    items: {
        rank: number;
        name: string;
        messages: number;
    }[];
    messages: number;
    active: number;
    days: {
        date: number;
        messages: number;
        mine: number;
    }[];
    hourly: number[];
    mineHourly: number[];
    mine: number;
    rank: number;
    hidden: boolean;
}>;
export declare function aggregate(input: InteractionQuery, range?: {
    from: number;
    until: number;
}, profile?: boolean): Promise<{
    period: Period;
    from: number;
    until: number;
    zone: number;
    page: number;
    size: number;
    total: number;
    items: {
        rank: number;
        name: string;
        messages: number;
    }[];
    messages: number;
    active: number;
    days: {
        date: number;
        messages: number;
        mine: number;
    }[];
    hourly: number[];
    mineHourly: number[];
    mine: number;
    rank: number;
    hidden: boolean;
}>;
