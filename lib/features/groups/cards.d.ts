import { action, callback } from './management-cards.js';
import { type Event } from './platform.js';
import { type Group } from './rules.js';
export type CardQuery = Group & {
    view: 'help' | 'panel' | 'ranking' | 'inactive' | 'requests' | 'policy';
    days?: number;
    page?: number;
};
type Row = {
    label: string;
    value: string;
};
type Button = ReturnType<typeof action> | ReturnType<typeof callback>;
export type Card = {
    layout?: 'navigation' | 'list' | 'result' | 'words' | 'cleanup';
    text?: string;
    manualText?: string;
    caption?: string;
    offset?: number;
    title: string;
    subtitle: string;
    rows: Row[];
    buttons: Button[];
    trend?: {
        label: string;
        counts: number[];
    };
};
export declare function getGroupCard(input: CardQuery): Promise<Card>;
import { renderCard } from './render.js';
export { renderCard };
type Shortcut = {
    muteId?: string;
    scope: string;
    actor: string;
    command: string;
    until: number;
    revision: number;
};
export declare function clearButtons(): void;
export declare function expireButtons(now: number): void;
export declare function takeButton(g: Group, u: string, raw: string, consume?: boolean): Shortcut | undefined;
export declare function issueButton(g: Group, actor: string, command: string, muteId?: string): string;
export declare const transport: {
    send(g: Group, card: Card, event?: Event, actor?: string, authorize?: () => void, interactive?: boolean, receipt?: (code: number) => void): Promise<{
        state: string;
        mode: string;
    }>;
};
export declare function sendGroupCard(input: CardQuery & {
    confirm: boolean;
}, _caller?: string, authorize?: () => void): Promise<{
    state: string;
    mode: string;
}>;
