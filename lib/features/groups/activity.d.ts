import { type InteractionQuery } from './interaction.js';
export type ActivityQuery = Omit<InteractionQuery, 'userId'>;
export type ProfileQuery = Omit<InteractionQuery, 'page'> & {
    userId: string;
};
export declare function getGroupActivityRanking(input: ActivityQuery): Promise<{
    period: import("./interaction.js").Period;
    zone: number;
    from: number;
    until: number;
    page: number;
    size: number;
    total: number;
    items: {
        rank: number;
        name: string;
        activeDays: number;
        activeHours: number;
        messages: number;
    }[];
}>;
export declare function getGroupMemberProfile(input: ProfileQuery): Promise<{
    period: import("./interaction.js").Period;
    from: number;
    until: number;
    zone: number;
    name: string;
    hidden: boolean;
    messages: number;
    rank: number;
    activeDays: number;
    longestStreak: number;
    peakHour: number;
    peakMessages: number;
    hourly: number[];
    days: {
        date: number;
        messages: number;
    }[];
}>;
