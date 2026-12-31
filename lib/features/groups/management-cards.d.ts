import type { Card } from './cards.js';
import type { Rules } from './rules.js';
export declare const action: (title: string, command?: string) => {
    title: string;
    command: string;
};
export declare const panel: {
    title: string;
    command: string;
};
export declare const field: (label: string, value: string | number) => {
    label: string;
    value: string;
};
export declare const pageNumber: (raw?: string) => number;
export declare function pages(command: string, page: number, total: number, size: number): {
    title: string;
    command: string;
}[];
export declare function listCard(title: string, command: string, rows: Card['rows'], page: number, total: number, size?: number, extra?: Card['buttons'], prefix?: string): Card;
export declare function configCard(cmd: string, r: Rules, updated: boolean): Card;
export declare const stateText: (state: string) => string;
export declare function resultCard(title: string, text: string, next: string, target?: string): Card;
