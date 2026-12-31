import { type EventKeys, type Events } from 'alemonjs';
import { catalog } from 'alemonjs/panel';
import { type Rule } from './storage.js';
export declare function variableList(): {
    key: string;
    title: string;
    example: string;
}[];
type Event = Events[EventKeys];
type Entry = ReturnType<typeof catalog>[number];
export declare function matchReply(event: Event, select: EventKeys): Rule | undefined;
export declare function helpText(rules: Rule[], entries: Entry[]): string;
export declare function sendReply(rule: Rule, event: Event, select: EventKeys, signal: AbortSignal): Promise<void>;
export {};
