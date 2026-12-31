import { type Group } from './rules.js';
export declare const temporary: {
    lookup(g: Group, userId: string): Promise<number>;
    set(g: Group, userId: string, expires: number): Promise<boolean>;
};
export declare function hold(c: Group & {
    id: string;
    name: string;
    userId: string;
    expiresAt: number;
}): Promise<void>;
export declare function release(id: string): Promise<void>;
export declare function releaseFinished(): Promise<void>;
