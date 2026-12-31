import { groupCommand } from '../../command-patterns.js';
import { type InteractionRoute } from './interaction-chat.js';
import { type Group } from './rules.js';
import { type Event } from './platform.js';
export declare function restartVerification(input: Group & {
    userId: string;
    confirm: boolean;
}, actor: string, authorize?: () => void): Promise<{
    id: string;
    state: string;
}>;
export declare function bypassVerification(input: Group & {
    userId: string;
    confirm: boolean;
}, actor: string, authorize?: () => void): Promise<{
    id: string;
    state: string;
}>;
export declare function review(input: Group & {
    id: string;
    accept: boolean;
    confirm: boolean;
}, caller: string, authorize?: () => void): Promise<{
    id: string;
    state: string;
}>;
export declare function dispatchGroupCommand(e: Event, parsed: ReturnType<typeof groupCommand>): Promise<boolean>;
export declare function dispatchInteraction(e: Event, route: InteractionRoute): Promise<boolean>;
export declare const groupButtonPattern: RegExp;
export declare function dispatchGroupButton(e: Event): Promise<boolean>;
export declare function processEvent(e: Event): Promise<void>;
export declare function tick(): Promise<void> | undefined;
export declare function startEngine(): Promise<void>;
export declare function stopEngine(): Promise<void>;
