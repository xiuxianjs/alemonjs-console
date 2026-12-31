export type BotRoute = {
    Platform: string;
    BotId: string;
    state: string;
    canRouteByBotId?: boolean;
};
export declare const ambiguous: (platform: string) => platform is "onebot" | "milky";
export declare const liveRoute: (bot: BotRoute) => boolean;
export declare function routable(bots: BotRoute[], platform: string, botId: string): boolean;
