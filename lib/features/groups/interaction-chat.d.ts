import { settings, type Group } from './rules.js';
import { type InteractionQuery } from './interaction.js';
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
export declare function matchInteraction(raw: string, rules: ReturnType<typeof settings>['rules']): {
    annual: RegExpExecArray;
    kind?: undefined;
    menu?: undefined;
    visibility?: undefined;
    view?: undefined;
    match?: undefined;
} | {
    kind: "daily" | "weekly" | "monthly";
    annual?: undefined;
    menu?: undefined;
    visibility?: undefined;
    view?: undefined;
    match?: undefined;
} | {
    menu: boolean;
    annual?: undefined;
    kind?: undefined;
    visibility?: undefined;
    view?: undefined;
    match?: undefined;
} | {
    visibility: RegExpExecArray;
    annual?: undefined;
    kind?: undefined;
    menu?: undefined;
    view?: undefined;
    match?: undefined;
} | {
    view: "activity" | "profile" | "ranking" | "menu" | "overview" | "personal";
    match: RegExpExecArray;
    annual?: undefined;
    kind?: undefined;
    menu?: undefined;
    visibility?: undefined;
} | undefined;
export declare function handleInteraction(g: Group, u: string, e: Event): Promise<void>;
export {};
