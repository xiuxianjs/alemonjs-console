import { type Account } from '../../infrastructure/storage.js';
import { type Address } from './chat.js';
type Member = {
    id: string;
    name: string;
};
type Draft = {
    text: string;
    image?: string;
    mention?: Member;
    quote?: string;
    timestamp?: number;
};
type Thread = {
    name?: string;
    pinned?: boolean;
    muted?: boolean;
    alias?: string;
    position?: string;
    hidden?: boolean;
    later?: string[];
    stars?: string[];
    draft?: Draft;
    alternate?: Draft;
    revision?: string;
};
export type Archive = {
    last?: string;
    rows: Record<string, Thread>;
};
export declare function parseAddress(a: Account, input: unknown): Address;
export declare function continuity(operator: string, input: any, authorize: () => void, assets?: boolean): Promise<Thread | Archive | {
    revision: string | undefined;
    alternate: Draft;
    draft: Draft | {
        image: undefined;
        text?: string | undefined;
        mention?: Member;
        quote?: string;
        timestamp?: number;
    } | undefined;
} | {
    original: any;
    items?: undefined;
} | {
    items: any[];
    original?: undefined;
}>;
export {};
