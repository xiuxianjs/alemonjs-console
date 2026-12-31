import { type RequestQuery, type RequestDecision } from './social-requests.js';
import { type SocialDestination } from 'alemonjs';
import { type Account } from '../../infrastructure/storage.js';
import { type Directory } from '../../infrastructure/platform.js';
export type Push = Account & SocialDestination & {
    requestId: string;
    confirm: boolean;
    text: string;
};
type Status = {
    requestId: string;
    state: string;
};
export declare function enableSocial(): void;
export declare function drainSocial(): Promise<void>;
declare function push(input: Push, caller: string): Promise<Status>;
export declare const socialOps: {
    listSocialRequests(input: RequestQuery, caller: string): Promise<{
        total: number;
        items: import("./social-requests.js").SocialRequest[];
    }>;
    decideSocialRequest(input: RequestDecision, caller: string): Promise<{
        id: string;
        state: "accepted" | "rejected";
    }>;
    getSocialCapabilities(input: Account): Promise<{
        features: string[];
        friendKind: string;
        groupKind: string;
        partial: boolean;
        online: boolean;
        routingBlocked: boolean;
        platform: string;
        botId: string;
    }>;
    syncContacts(input: Account & {
        kind: Directory;
        groupId?: string;
    }, caller: string): Promise<{
        total: number;
        updatedAt: number;
        partial: boolean;
    }>;
    listPushChannels(input: Account & {
        guildId: string;
    }): Promise<{
        partial: boolean;
        items: {
            id: string;
            name: string;
        }[];
    }>;
    pushMessage: typeof push;
    getPushReceipt(input: Account & {
        requestId: string;
    }, caller: string): Promise<Status>;
};
export declare const socialActions: {
    [k: string]: {
        description: "读取好友申请和群邀请" | "审批好友申请或群邀请" | "查询账号的通讯录和主动推送能力" | "刷新通讯录快照" | "列出服务器可推送的文字频道" | "向明确目标主动推送文字，要求 pushers 授权、确认及唯一请求编号" | "查询本插件的推送回执";
        inputSchema: {
            type: "object";
            additionalProperties: false;
            properties: {
                history: {
                    type: "boolean";
                };
                limit: {
                    type: "integer";
                };
                offset: {
                    type: "integer";
                };
                platform: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                botId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
        } | {
            type: "object";
            additionalProperties: false;
            properties: {
                id: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                approve: {
                    type: "boolean";
                };
                confirm: {
                    type: "boolean";
                };
                platform: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                botId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
        } | {
            type: "object";
            additionalProperties: false;
            properties: {
                platform: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                botId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
        } | {
            type: "object";
            additionalProperties: false;
            properties: {
                kind: {
                    enum: string[];
                    type: "string";
                };
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                platform: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                botId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
        } | {
            type: "object";
            additionalProperties: false;
            properties: {
                guildId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                platform: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                botId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
        } | {
            type: "object";
            additionalProperties: false;
            properties: {
                scope: {
                    enum: string[];
                    type: "string";
                };
                id: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                guildId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                topic: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                text: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                requestId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                confirm: {
                    type: "boolean";
                };
                platform: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                botId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
        } | {
            type: "object";
            additionalProperties: false;
            properties: {
                requestId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                platform: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                botId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
        };
        outputSchema: {
            type: "object";
            additionalProperties: false;
            properties: {
                total: {
                    type: "integer";
                };
                items: {
                    type: "array";
                    items: {
                        type: "object";
                        additionalProperties: false;
                        properties: {
                            id: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            time: {
                                type: "integer";
                            };
                            kind: {
                                type: "string";
                            };
                            userId: {
                                type: "string";
                            };
                            groupId: {
                                type: "string";
                            };
                            state: {
                                type: "string";
                            };
                        };
                        required: string[];
                    };
                };
            };
            required: string[];
        } | {
            type: "object";
            additionalProperties: false;
            properties: {
                id: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                state: {
                    type: "string";
                };
            };
            required: string[];
        } | {
            type: "object";
            additionalProperties: false;
            properties: {
                features: {
                    type: "array";
                    items: {
                        type: "string";
                    };
                };
                online: {
                    type: "boolean";
                };
                routingBlocked: {
                    type: "boolean";
                };
                partial: {
                    type: "boolean";
                };
                friendKind: {
                    type: "string";
                };
                groupKind: {
                    type: "string";
                };
                platform: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                botId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
        } | {
            type: "object";
            additionalProperties: false;
            properties: {
                total: {
                    type: "integer";
                };
                updatedAt: {
                    type: "integer";
                };
                partial: {
                    type: "boolean";
                };
            };
            required: string[];
        } | {
            type: "object";
            additionalProperties: false;
            properties: {
                partial: {
                    type: "boolean";
                };
                items: {
                    type: "array";
                    items: {
                        type: "object";
                        additionalProperties: false;
                        properties: {
                            id: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            name: {
                                type: "string";
                            };
                        };
                        required: string[];
                    };
                };
            };
            required: string[];
        } | {
            type: "object";
            additionalProperties: false;
            properties: {
                requestId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                state: {
                    type: "string";
                };
            };
            required: string[];
        };
        effect: "write" | "read";
        authorize: (_: unknown, { callerApp }: {
            callerApp?: string;
        }) => boolean;
        handler: (input: unknown, { callerApp }: {
            callerApp?: string;
        }) => Promise<{
            total: number;
            items: import("./social-requests.js").SocialRequest[];
        }> | Promise<Status> | Promise<{
            id: string;
            state: "accepted" | "rejected";
        }> | Promise<{
            features: string[];
            friendKind: string;
            groupKind: string;
            partial: boolean;
            online: boolean;
            routingBlocked: boolean;
            platform: string;
            botId: string;
        }> | Promise<{
            total: number;
            updatedAt: number;
            partial: boolean;
        }> | Promise<{
            partial: boolean;
            items: {
                id: string;
                name: string;
            }[];
        }>;
    };
};
export {};
