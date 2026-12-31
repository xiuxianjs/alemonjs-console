import type { Card } from './cards.js';
export declare function closeRenderer(): Promise<void>;
export declare function renderCard(card: Card, footer?: string, type?: 'webp' | 'png', platform?: string): Promise<Buffer<ArrayBufferLike>>;
