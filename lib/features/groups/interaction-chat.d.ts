import { settings, type Group } from './rules.js';
import { type InteractionQuery, type Period } from './interaction.js';
import { type Card } from './cards.js';
import { type Event } from './platform.js';
declare const views: {
    ranking: string;
    activity: string;
    profile: string;
    personal: string;
    overview: string;
    menu: string;
};
type View = keyof typeof views;
export type InteractionCardQuery = InteractionQuery & {
    view: View;
};
export declare function getGroupInteractionMenu(g: Group): Card;
export declare function getInteractionCard(q: InteractionCardQuery): Promise<Card>;
type InteractionRules = ReturnType<typeof settings>['rules'];
export type InteractionRoute = {
    key: string;
    rawArgs: string[];
};
export declare function matchInteraction(raw: string, rules: InteractionRules): {
    annual: {
        personal: boolean;
        token: string;
    };
    kind?: undefined;
    menu?: undefined;
    visibility?: undefined;
    view?: undefined;
    period?: undefined;
    page?: undefined;
} | {
    kind: "daily" | "weekly" | "monthly";
    annual?: undefined;
    menu?: undefined;
    visibility?: undefined;
    view?: undefined;
    period?: undefined;
    page?: undefined;
} | {
    menu: boolean;
    annual?: undefined;
    kind?: undefined;
    visibility?: undefined;
    view?: undefined;
    period?: undefined;
    page?: undefined;
} | {
    visibility: {
        title: string;
        hidden: boolean;
    };
    annual?: undefined;
    kind?: undefined;
    menu?: undefined;
    view?: undefined;
    period?: undefined;
    page?: undefined;
} | {
    view: "ranking" | "profile" | "activity" | "overview" | "personal";
    period: Period;
    page: number;
    annual?: undefined;
    kind?: undefined;
    menu?: undefined;
    visibility?: undefined;
} | undefined;
export declare const interactionRoutes: {
    path: string;
    description: string;
}[];
export declare function handleInteraction(g: Group, u: string, e: Event, route?: InteractionRoute): Promise<boolean>;
export {};
