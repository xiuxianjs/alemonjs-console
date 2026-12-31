import { type Group } from './rules.js';
export declare function getGroupInfo(input: Group): Promise<{
    groupId: string;
    name: string;
    description: string;
    memberCount: number;
    ownerId: string;
}>;
export declare function readBot(input: Group): Promise<{
    removal: boolean | undefined;
    role: string;
    receiveMode: string;
    proactive: string;
    permissions: string[];
}>;
export declare function getGroupBotInfo(input: Group): Promise<{
    role: string;
    receiveMode: string;
    proactive: string;
    permissions: string[];
}>;
export declare function getGroupMember(input: Group & {
    userId: string;
}): Promise<{
    name: string;
    role: string;
    joinedAt: number;
    master: boolean;
    protected: boolean;
    userId: string;
}>;
export declare function refreshGroupMembers(input: Group): Promise<{
    queued: boolean;
}>;
export declare function clearReplies(): void;
export declare function rememberReply(g: Group, receipts: readonly any[], channelId?: string): void;
export declare function recallGroupReply(input: Group & {
    confirm: boolean;
}, actor: string, authorize?: () => void): Promise<{
    id: string;
    state: string;
}>;
