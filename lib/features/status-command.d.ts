import { type RobotStatus } from './runtime-status.js';
import type { Card } from './groups/cards.js';
type Event = Record<string, any>;
export declare function statusView(e: Event, args?: readonly string[]): string | undefined;
export declare function statusCard(s: RobotStatus, view: string): Card;
export declare function handleStatus(e: Event, args?: readonly string[]): Promise<boolean>;
export {};
