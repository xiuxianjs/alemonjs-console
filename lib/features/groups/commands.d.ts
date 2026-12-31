import { type Event } from './platform.js';
import { type Group } from './rules.js';
export declare function resetChat(): void;
export declare function getGroupHelp(g: Group): {
    text: string;
};
export declare function handleChat(g: Group, u: string, e: Event, buttonKey?: string, parsed?: {
    cmd: string;
    args: string[];
    raw: string;
} | undefined): Promise<boolean>;
