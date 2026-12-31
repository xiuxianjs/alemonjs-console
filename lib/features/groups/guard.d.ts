import { type Event } from './platform.js';
import { type Group } from './rules.js';
export declare function sweepWindows(now: number): void;
export declare function clearWindows(): void;
export declare function ordinaryMember(role?: string): boolean;
export declare function exempt(g: Group, userId: string, e?: Event): any;
export declare function apply(g: Group, userId: string, name: string, detail: string, action: 'mute' | 'unmute' | 'kick' | 'warn', seconds: number, identity: string, event?: Event, stillValid?: () => boolean, actor?: string, joinedAt?: number, authorized?: () => Promise<boolean>): Promise<string>;
export declare function guard(g: Group, userId: string, name: string, e: Event): Promise<true | undefined>;
