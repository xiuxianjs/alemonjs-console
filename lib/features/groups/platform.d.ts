import { type Group } from './rules.js';
export declare function supportsWelcomeMention(g: Group): Promise<boolean>;
export type Event = Record<string, any>;
export type Approval = Group & {
    userId: string;
    flag: string;
    subtype: string;
    filtered: boolean;
    approve: boolean;
    reason: string;
};
export declare const context: (g: Group) => {
    Platform: string;
    BotId: string;
    GuildId: string;
    ChannelId: string;
    SpaceId: string;
};
export declare function messageContext(g: Group, event?: Event): {
    ChannelId: string;
    IsPrivate: boolean;
    Target: {
        scope: "group" | "channel";
        targetId: string;
        BotId: string;
    };
    Platform: string;
    BotId: string;
    GuildId: string;
    SpaceId: string;
};
export declare const groupPlatform: {
    resolveRequestGroup(g: Group): Promise<string>;
    decide(c: Approval): Promise<boolean>;
    buttons(g: Group, event: Event): Promise<boolean>;
    say(g: Group, text: string, event?: Event, quiz?: {
        id: string;
        answer: string;
        userId: string;
    }, welcomeUser?: string, onReceipt?: (code: number) => void): Promise<boolean>;
    info(g: Group, userId: string): Promise<{
        name: string;
        role: string;
        joinedAt: number;
        master: boolean;
        protected: boolean;
    }>;
    role(g: Group, userId: string): Promise<string>;
    punish(g: Group, userId: string, operation: "mute" | "kick", seconds: number): Promise<boolean>;
};
