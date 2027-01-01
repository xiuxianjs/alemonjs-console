import { type Account } from '../../infrastructure/storage.js';
type Gap = {
    start: number;
    end?: number;
    reason: string;
};
export declare function captured(a: Account, stable: boolean, transaction: import('sequelize').Transaction): Promise<void>;
export declare function failed(a: Account, data: string): Promise<void>;
export declare function forgetConnections(): void;
export declare function connection(a: Account, ready: boolean): void;
export declare function repair(a: Account): Promise<void>;
type Search = {
    filter?: string;
    platform?: string;
    botId?: string;
    retry?: boolean;
    query?: string;
    cursor?: string;
};
export declare function archive(input: Search, authorize: () => void, preferences?: import('./continuity.js').Archive): Promise<{
    days: number;
    health: {
        pending: number;
        online?: boolean;
        lastSuccess?: number;
        failedAt?: number;
        failures: number;
        degraded?: boolean;
        gaps: Gap[];
        repaired?: number;
        unstable?: number;
    };
    results: {
        room: {
            scope: "user" | "group";
            id: string;
            name: string;
            destination: import("alemonjs").SocialDestination | undefined;
            note: string;
        };
        media: any;
        key: string;
        at: number;
        name: any;
        text: any;
    }[];
    cursor: string;
}>;
export {};
