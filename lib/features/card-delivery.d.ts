import { Format, useMedia } from 'alemonjs';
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
    issue?: (button: Button) => string;
    commands: string[];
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
export declare function cardButtons(buttons: Card['buttons'], actor: string, issue: (button: Button) => string): import("alemonjs").FormatButtonGroup;
export declare function deliverCard(options: Options): Promise<{
    readonly state: "confirmed";
    readonly mode: "image" | "buttons";
    readonly code?: undefined;
} | {
    readonly state: "unconfirmed";
    readonly mode: "image" | "buttons";
    readonly code: number | undefined;
} | undefined>;
export {};
