export declare function sendWithHistory<T>(chatId: string | undefined, images: string[], send: () => Promise<T>): Promise<T>;
export declare function observingSends(): boolean;
export declare function startOutgoing(enabled: () => boolean, remember: typeof import('../../app/lifecycle.js').remember): void;
export declare function stopOutgoing(): Promise<void>;
