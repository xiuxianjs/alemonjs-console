import { type Group } from './rules.js';
export declare function markMute(g: Group, u: string, identity?: string, seconds?: number): void;
export declare function canUndo(g: Group, u: string, identity: string): boolean;
export declare function expireMutes(now: number): void;
