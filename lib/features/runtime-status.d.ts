declare function collect(): Promise<{
    at: number;
    enabled: boolean;
    today: {
        messages: number;
        users: number;
        replied: number;
        failed: number;
        errors: number;
    } | null;
    accounts: {
        platform: string;
        botId: string;
        state: string;
    }[] | null;
    online: number | null;
    loaded: number;
    version: string;
    uptime: number;
    sampledAt: number;
    cpu: number;
    rss: number;
    heap: number;
    loopP99: number;
    minuteErrors: number;
    schedules: {
        total: number;
        active: number;
        running: number;
        withFailures: number;
    };
    apps: {
        name: string;
        status: import("alemonjs").RuntimeAppStatus;
    }[];
}>;
export type RobotStatus = Awaited<ReturnType<typeof collect>>;
export declare function robotStatus(): Promise<{
    at: number;
    enabled: boolean;
    today: {
        messages: number;
        users: number;
        replied: number;
        failed: number;
        errors: number;
    } | null;
    accounts: {
        platform: string;
        botId: string;
        state: string;
    }[] | null;
    online: number | null;
    loaded: number;
    version: string;
    uptime: number;
    sampledAt: number;
    cpu: number;
    rss: number;
    heap: number;
    loopP99: number;
    minuteErrors: number;
    schedules: {
        total: number;
        active: number;
        running: number;
        withFailures: number;
    };
    apps: {
        name: string;
        status: import("alemonjs").RuntimeAppStatus;
    }[];
}>;
export {};
