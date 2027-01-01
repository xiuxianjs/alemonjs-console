export declare const socialContacts: {
    accounts: () => {
        platform: string;
        botId: string;
    }[];
    get: (a: {
        platform: string;
        botId: string;
    }, t: {
        scope: "user" | "group" | "channel" | "direct";
        id: string;
    }) => {
        id: string;
        name: string;
        reach: import("./contacts-local.js").SocialContactReach;
    } | undefined;
    list: (a: {
        platform: string;
        botId: string;
    }, k: "friends" | "groups") => {
        id: string;
        name: string;
        reach: import("./contacts-local.js").SocialContactReach;
    }[];
    observe: (e: Record<string, unknown>) => void;
    reason: (a: {
        platform: string;
        botId: string;
    }, t: {
        scope: "user" | "group" | "channel" | "direct";
        id: string;
    }) => "" | "关系已解除" | "目标禁止主动消息";
    blocked: (info?: import("./contacts-local.js").SocialContactReach) => "" | "关系已解除" | "目标禁止主动消息";
    recordDelivery: (a: {
        platform: string;
        botId: string;
    }, t: {
        scope: "user" | "group" | "channel" | "direct";
        id: string;
    }, result: NonNullable<import("./contacts-local.js").SocialContactReach["lastPush"]>) => void;
    recordPermission: (a: {
        platform: string;
        botId: string;
    }, id: string, enabled: boolean, started: number) => void;
    recordRemoval: (a: {
        platform: string;
        botId: string;
    }, t: {
        scope: "user" | "group" | "channel" | "direct";
        id: string;
    }, started: number) => void;
    recordSnapshot: (a: {
        platform: string;
        botId: string;
    }, k: "friends" | "groups", items: {
        id: string;
        name: string;
        note: string;
        manual?: boolean;
        server?: boolean;
        reach?: import("./contacts-local.js").SocialContactReach;
    }[], at: number, { complete, manual, seedOnly }?: {
        complete?: boolean;
        manual?: boolean;
        seedOnly?: boolean;
    }) => void;
    observedContact: (a: {
        platform: string;
        botId: string;
    }, kind: "friends" | "groups", id: string) => {
        id: string;
        name: string;
        note: string;
        manual?: boolean;
        server?: boolean;
        reach?: import("./contacts-local.js").SocialContactReach;
    } | undefined;
    enrich: <T extends {
        platform: string;
        botId: string;
    } & {
        items: {
            id: string;
            name: string;
            note: string;
            manual?: boolean;
            server?: boolean;
            reach?: import("./contacts-local.js").SocialContactReach;
        }[];
        partial?: boolean;
        updatedAt: number;
    }>(snapshot: T, k: "friends" | "groups", panel?: boolean) => T;
    summarize: (items: {
        id: string;
        name: string;
        note: string;
        manual?: boolean;
        server?: boolean;
        reach?: import("./contacts-local.js").SocialContactReach;
    }[]) => {
        total: number;
        active: number;
        removed: number;
        yes: number;
        no: number;
        unknown: number;
    };
    restore: (a: {
        platform: string;
        botId: string;
    }, k: "friends" | "groups", old: import("./contacts-local.js").SocialContactReach & {
        id: string;
        name: string;
        receipts?: string[];
        relationAt?: number;
    }) => void;
    history: (a: {
        platform: string;
        botId: string;
    }, t: {
        scope: "user" | "group" | "channel" | "direct";
        id: string;
    }, name: string, at: number, count?: number) => void;
    close: () => void;
};
export declare const fallbackContacts: {
    accounts: () => {
        platform: string;
        botId: string;
    }[];
    get: (a: {
        platform: string;
        botId: string;
    }, t: {
        scope: "user" | "group" | "channel" | "direct";
        id: string;
    }) => {
        id: string;
        name: string;
        reach: import("./contacts-local.js").SocialContactReach;
    } | undefined;
    list: (a: {
        platform: string;
        botId: string;
    }, k: "friends" | "groups") => {
        id: string;
        name: string;
        reach: import("./contacts-local.js").SocialContactReach;
    }[];
    observe: (e: Record<string, unknown>) => void;
    reason: (a: {
        platform: string;
        botId: string;
    }, t: {
        scope: "user" | "group" | "channel" | "direct";
        id: string;
    }) => "" | "关系已解除" | "目标禁止主动消息";
    blocked: (info?: import("./contacts-local.js").SocialContactReach) => "" | "关系已解除" | "目标禁止主动消息";
    recordDelivery: (a: {
        platform: string;
        botId: string;
    }, t: {
        scope: "user" | "group" | "channel" | "direct";
        id: string;
    }, result: NonNullable<import("./contacts-local.js").SocialContactReach["lastPush"]>) => void;
    recordPermission: (a: {
        platform: string;
        botId: string;
    }, id: string, enabled: boolean, started: number) => void;
    recordRemoval: (a: {
        platform: string;
        botId: string;
    }, t: {
        scope: "user" | "group" | "channel" | "direct";
        id: string;
    }, started: number) => void;
    recordSnapshot: (a: {
        platform: string;
        botId: string;
    }, k: "friends" | "groups", items: {
        id: string;
        name: string;
        note: string;
        manual?: boolean;
        server?: boolean;
        reach?: import("./contacts-local.js").SocialContactReach;
    }[], at: number, { complete, manual, seedOnly }?: {
        complete?: boolean;
        manual?: boolean;
        seedOnly?: boolean;
    }) => void;
    observedContact: (a: {
        platform: string;
        botId: string;
    }, kind: "friends" | "groups", id: string) => {
        id: string;
        name: string;
        note: string;
        manual?: boolean;
        server?: boolean;
        reach?: import("./contacts-local.js").SocialContactReach;
    } | undefined;
    enrich: <T extends {
        platform: string;
        botId: string;
    } & {
        items: {
            id: string;
            name: string;
            note: string;
            manual?: boolean;
            server?: boolean;
            reach?: import("./contacts-local.js").SocialContactReach;
        }[];
        partial?: boolean;
        updatedAt: number;
    }>(snapshot: T, k: "friends" | "groups", panel?: boolean) => T;
    summarize: (items: {
        id: string;
        name: string;
        note: string;
        manual?: boolean;
        server?: boolean;
        reach?: import("./contacts-local.js").SocialContactReach;
    }[]) => {
        total: number;
        active: number;
        removed: number;
        yes: number;
        no: number;
        unknown: number;
    };
    restore: (a: {
        platform: string;
        botId: string;
    }, k: "friends" | "groups", old: import("./contacts-local.js").SocialContactReach & {
        id: string;
        name: string;
        receipts?: string[];
        relationAt?: number;
    }) => void;
    history: (a: {
        platform: string;
        botId: string;
    }, t: {
        scope: "user" | "group" | "channel" | "direct";
        id: string;
    }, name: string, at: number, count?: number) => void;
    close: () => void;
} | undefined;
