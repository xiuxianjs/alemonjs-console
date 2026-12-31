export declare const titles: {
    daily: string;
    weekly: string;
    monthly: string;
};
export type ReportKind = keyof typeof titles;
export declare const kinds: ReportKind[];
export declare function reportDefaults(): {
    enabled: boolean;
    automatic: boolean;
    time: string;
    day: number;
    summary: boolean;
    peak: boolean;
    trend: boolean;
    ranking: boolean;
};
export type ReportPlan = ReturnType<typeof reportDefaults>;
export declare function validateReport(kind: ReportKind, p: ReportPlan): {
    enabled: boolean;
    automatic: boolean;
    time: string;
    day: number;
    summary: boolean;
    peak: boolean;
    trend: boolean;
    ranking: boolean;
};
