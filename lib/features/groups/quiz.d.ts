import type { Rules } from './rules.js';
export declare const sets: {
    lower: string;
    upper: string;
    digit: string;
    cn: string;
};
export declare function pool(r: Rules): string;
export declare function draw(r: Rules): string;
export declare function message(template: string, c: {
    name: string;
    userId: string;
    groupId: string;
    expiresAt: number;
    answer: string;
    remaining: number;
}, seconds: number): string;
