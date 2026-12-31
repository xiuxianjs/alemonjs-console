type Command = {
    enabled: boolean;
    trigger?: string;
    aliases?: string[];
    permission?: {
        enabled: boolean;
        scope: string;
        platforms?: string[];
        bots?: string[];
        master?: boolean;
        mention?: boolean;
        users?: string[];
        deniedUsers?: string[];
        channels?: string[];
        deniedChannels?: string[];
    };
};
type Response = {
    event: string;
    enabled: boolean;
    forward: boolean;
    blocks: readonly unknown[];
};
type GroupRules = {
    welcome: string;
    leave: string;
    verify: boolean;
    chat?: boolean;
    interaction?: boolean;
    guard?: boolean;
    words?: readonly string[];
    floodCount?: number;
};
export type GroupReplies = {
    welcome: number;
    leave: number;
    verify: number;
    chat?: number;
    interaction?: number;
    guard?: number;
    verifiedWelcome?: number;
};
export declare function groupReplies(groups: Iterable<GroupRules>): GroupReplies;
export declare const cleanupCommand: RegExp;
export declare function groupCommand(text: string): {
    raw: string;
    match: RegExpExecArray;
} | undefined;
export declare const statusCommand: RegExp;
export declare function replyConflicts(events: readonly Response[], commands: readonly Command[], groups?: GroupReplies, commandsOnly?: boolean): string[];
type DiagnosisTarget = {
    platform: string;
    botId: string;
    groupId: string;
    channelId?: string;
    userId?: string;
    master?: boolean;
    mention?: boolean;
};
export declare function diagnoseGroup(target: DiagnosisTarget, events: readonly Response[], commands: readonly Command[], rules: GroupRules & {
    channelId?: string;
}, interactionMatch?: (trigger: string) => boolean): {
    channel: string;
    checked: number;
    warnings: string[];
    hits: {
        trigger: string;
        command: string | undefined;
        reasons: string[];
    }[];
};
export {};
