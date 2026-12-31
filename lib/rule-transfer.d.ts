import { eventNames, validateEventReply } from './engine/event-replies.js';
import type { panelWriter } from './engine/writer.js';
import { type Rule } from './engine/storage.js';
import { type ReplyBlock } from 'alemonjs/panel';
export declare function exportRules(current: Rule[], triggers: unknown): {
    version: number;
    rules: Rule[];
} & {
    assets: Record<string, string>;
};
export declare function planImport(current: Rule[], bundle: {
    version?: unknown;
    rules?: unknown;
    assets?: unknown;
}): {
    rules: Rule[];
    entries: {
        trigger: string;
        aliases: string[];
        enabled: boolean;
        scope: "channel" | "private" | "all";
        status: string;
        reason: string;
    }[];
    files: Map<string, Buffer<ArrayBufferLike>>;
};
export declare function commitImport(current: Rule[], bundle: Parameters<typeof planImport>[1], replace: unknown, writer: ReturnType<typeof panelWriter>): void;
type EventRule = ReturnType<typeof validateEventReply>;
type EventBundle = {
    version?: unknown;
    kind?: unknown;
    responses?: unknown;
    assets?: unknown;
};
export declare function exportEvents(current: EventRule[], events: unknown): {
    version: number;
    kind: string;
    responses: {
        event: keyof typeof eventNames;
        enabled: boolean;
        forward: boolean;
        blocks: ReplyBlock[];
    }[];
} & {
    assets: Record<string, string>;
};
export declare function planEvents(current: EventRule[], bundle: EventBundle): {
    responses: {
        event: keyof typeof eventNames;
        enabled: boolean;
        forward: boolean;
        blocks: ReplyBlock[];
    }[];
    entries: {
        event: "message.create" | "private.message.create" | "member.add" | "member.remove" | "interaction.create" | "private.interaction.create" | "message.update" | "message.delete" | "message.reaction.add" | "message.reaction.remove" | "message.pin" | "channel.create" | "channel.delete" | "channel.update" | "guild.join" | "guild.exit" | "guild.update" | "member.ban" | "member.unban" | "member.update" | "notice.create" | "private.message.update" | "private.message.delete" | "private.friend.add" | "private.friend.remove" | "private.guild.add" | "private.notice.create";
        enabled: boolean;
        forward: boolean;
        bubbles: number;
        status: string;
    }[];
    files: Map<string, Buffer<ArrayBufferLike>>;
};
export declare function commitEvents(current: EventRule[], bundle: EventBundle, replace: unknown, writer: ReturnType<typeof panelWriter>): void;
export {};
