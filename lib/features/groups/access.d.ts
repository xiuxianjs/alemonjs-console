import { type Group } from './rules.js';
export declare function checkGroupPermission(input: Group & {
    userId: string;
}): Promise<{
    role: string;
    delegated: boolean;
    canManage: boolean;
    canGrant: boolean;
}>;
export declare function getGroupAccess(input: Group): {
    revision: number;
    admins: string[];
    blacklist: string[];
    chat: boolean;
};
export declare function setGroupAccess(input: Group & {
    list: 'admins' | 'blacklist';
    userId: string;
    enabled: boolean;
    revision: number;
    confirm: boolean;
}, caller: string, authorize?: () => void): Promise<{
    revision: number;
    admins: string[];
    blacklist: string[];
    chat: boolean;
}>;
export declare function listPlatformBlacklist(input: Group & {
    after?: string;
}): Promise<{
    items: {
        userId: string;
        name: string;
        bannedAt: string;
    }[];
    next: string;
}>;
export declare function platformAction(input: Group & {
    action: 'ban' | 'unban' | 'muteAll' | 'unmuteAll' | 'rename' | 'card' | 'title' | 'grantAdmin' | 'revokeAdmin';
    value?: string;
    userId?: string;
    requestId: string;
    confirm: boolean;
}, caller: string, authorize?: () => void): Promise<{
    id: string;
    state: string;
}>;
export declare function getGroupMuteState(input: Group): Promise<{
    mode: string;
    members: {
        userId: string;
        name: string;
        expiresAt: string;
    }[];
}>;
