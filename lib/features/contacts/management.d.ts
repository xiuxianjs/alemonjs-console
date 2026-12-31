export { observeRequest } from './social-requests.js';
export declare function social(input: Record<string, any>, authorize?: () => void, actor?: string): Promise<{
    routingBlocked: boolean;
    requiresMemberRole: boolean;
    features: string[];
    Platform: string;
    BotId: string;
    key: string;
    state: string;
    seen: number;
    canReconnect: boolean;
    canRouteByBotId: boolean | undefined;
}[] | {
    id: string;
    name: string;
    text: boolean;
}[] | {
    id: string;
    name: string;
    note: string;
}[] | {
    id: string;
    state: "accepted" | "rejected";
} | {
    accounts: {
        key: string;
        id: string;
    }[];
    bot?: undefined;
    available?: undefined;
    estimated?: undefined;
    quota?: undefined;
} | {
    accounts: {
        key: string;
        id: string;
    }[];
    bot: string;
    available?: undefined;
    estimated?: undefined;
    quota?: undefined;
} | {
    accounts: {
        key: string;
        id: string;
    }[];
    bot: string;
    available: boolean | undefined;
    estimated: {
        uploads: number;
        quotaCost?: number;
    };
    quota: import("alemonjs").MediaQuota | undefined;
}>;
