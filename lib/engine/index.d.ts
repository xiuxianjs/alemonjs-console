import type { EventKeys, Events } from 'alemonjs';
export declare function activeSignal(): AbortSignal | undefined;
export declare function runRules(event: Events[EventKeys], observe: () => Promise<void>, next: () => Promise<void>): Promise<void>;
export declare function activate(): void;
export declare function deactivate(): void;
