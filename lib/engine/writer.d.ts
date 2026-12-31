import { requirePanelSession } from 'alemonjs/panel';
export declare function panelWriter(ctx: Parameters<typeof requirePanelSession>[0]): {
    saveRules(input: unknown): void;
    saveEventReplies(items: unknown[]): void;
    saveEventReply(input: unknown): void;
    saveFlows(input: unknown): void;
    setHook(id: string, secret: string): void;
    upload(data: Buffer): string;
    setPolicy(id: string, value: unknown): void;
};
