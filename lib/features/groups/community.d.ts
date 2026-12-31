import { type Group } from './rules.js';
export declare function listGroupChannels(input: Group): Promise<{
    partial: boolean;
    items: {
        id: string;
        name: string;
        text: boolean;
    }[];
}>;
export declare function listGroupRoles(input: Group): Promise<{
    partial: boolean;
    items: {
        id: string;
        name: string;
        locked: boolean;
    }[];
}>;
export declare function listCommunityMembers(input: Group): Promise<{
    partial: boolean;
    items: {
        id: string;
        name: string;
        joinedAt?: number;
        protected?: boolean;
    }[];
}>;
export declare function searchGroupMembers(input: Group & {
    keyword: string;
}): Promise<{
    partial: boolean;
    items: {
        id: string;
        name: string;
        joinedAt?: number;
        protected?: boolean;
    }[];
}>;
export declare const communityActions: readonly ["muteAll", "unmuteAll", "promote", "demote", "adminTitle", "rename", "card", "kick", "ban", "unban", "timeout", "clearTimeout", "voiceMute", "voiceUnmute", "createRole", "renameRole", "deleteRole", "assignRole", "removeRole", "createChannel", "renameChannel", "deleteChannel", "pin", "unpin", "deleteMessage"];
type Action = (typeof communityActions)[number];
export type CommunityCommand = Group & {
    action: Action;
    requestId: string;
    confirm: boolean;
    userId?: string;
    resourceId?: string;
    messageId?: string;
    value?: string;
    seconds?: number;
};
export declare function communityAction(input: CommunityCommand, caller: string, authorize?: () => void): Promise<{
    id: string;
    state: string;
}>;
export {};
