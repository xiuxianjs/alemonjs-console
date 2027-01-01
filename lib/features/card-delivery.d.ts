import { type MediaCapabilities, Format, useMedia } from 'alemonjs';
import type { Card } from './groups/cards.js';
type Button = Card['buttons'][number];
type Source = NonNullable<Parameters<typeof useMedia>[0]>;
type Receipt = {
    code: number;
    message?: unknown;
    media?: {
        stage?: string;
        reason?: string;
        rejectedBeforeDelivery?: boolean;
    };
};
type Options = {
    source: Source;
    card: Card;
    footer: string;
    actor: string;
    keyboard?: {
        command: (button: Button) => string;
        issue?: (button: Extract<Button, {
            type: 'call';
        }>) => string;
    };
    commands: string[];
    fallback: string;
    authorize?: () => void;
    direct?: (format: Format) => Promise<readonly Receipt[]>;
    delivered?: (receipts: readonly Receipt[]) => void;
};
export declare function replyTarget(event: Record<string, any>): {
    eventId: any;
    replyId?: undefined;
} | {
    replyId: any;
    eventId?: undefined;
} | {
    eventId?: undefined;
    replyId?: undefined;
};
export declare function commandText(text: string): string;
type Rules = NonNullable<MediaCapabilities['combinations']>;
type Limits = NonNullable<Rules['buttonGroup']>;
type Keyboard = NonNullable<Options['keyboard']>;
export declare const platformCallbacks: (platform: string) => platform is "qq-bot";
export declare function layoutButtons(buttons: Card['buttons'], keyboard: Keyboard, limits?: Limits): {
    rows: ButtonRow[];
    overflow: string[];
};
export declare function cardButtons(buttons: Card['buttons'], actor: string, keyboard: Keyboard): import("alemonjs").FormatButtonGroup;
type ButtonRow = [title: string, data: string, type: 'command' | 'call'][];
export declare function buttonGroup(rows: ButtonRow[], actor: string): import("alemonjs").FormatButtonGroup;
export declare function deliverCard(options: Options): Promise<{
    readonly state: "confirmed";
    readonly mode: "text" | "image" | "buttons";
    readonly code?: undefined;
} | {
    readonly state: "unconfirmed";
    readonly mode: "text" | "image" | "buttons";
    readonly code: number | undefined;
} | undefined>;
export {};
