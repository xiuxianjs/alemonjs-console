import type { CommandFinishedContext, EventFinishedContext } from 'alemonjs';
import { type Account, type Contact } from '../infrastructure/storage.js';
export declare function remember(input: Account, scope: 'user' | 'group', id: string, name: string, messageId?: string, sender?: string, destination?: Contact['destination']): void;
export declare function flush(): Promise<void>;
export declare const lifecycle: {
    onCommandFinished(context: CommandFinishedContext): Promise<void>;
    onEventFinished(context: EventFinishedContext): Promise<void>;
    onReady(): Promise<void>;
    onDispose(): Promise<void>;
};
export declare function recentEnabled(): boolean;
