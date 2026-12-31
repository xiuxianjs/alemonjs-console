import { getGroupAnnualReport, getGroupAnnualCard } from './annual.js';
import { getGroupActivityRanking, getGroupMemberProfile } from './activity.js';
import { listGroupReportRuns } from './report-history.js';
import { getGroupReport, sendGroupReport, testGroupReport, retryGroupReport, resendGroupReport } from './reports.js';
import { getGroupInteraction } from './interaction.js';
import { getGroupInteractionMenu, getInteractionCard } from './interaction-chat.js';
import { listCommunityMembers, communityAction, listGroupChannels, listGroupRoles, searchGroupMembers } from './community.js';
import { update, type Group } from './rules.js';
import { syncJoinRequests, decide, type Filter } from './records.js';
import { review } from './engine.js';
import { getGroupMuteState, checkGroupPermission, getGroupAccess, setGroupAccess, listPlatformBlacklist, platformAction } from './access.js';
import { previewCleanup, resolveCleanup } from './cleanup.js';
import { listSpeakers, getNicknameHistory } from './stats.js';
import { getGroupCard, sendGroupCard } from './cards.js';
import { getJoinPolicy, setJoinPolicy } from './policy.js';
import { getGroupCapabilities } from './capabilities.js';
import { getGroupHelp } from './commands.js';
import { getGroupInfo, getGroupBotInfo, getGroupMember, refreshGroupMembers, recallGroupReply } from './details.js';
import { groupStats, listLegacyGroups, previewLegacyGroup, importLegacyGroup } from './legacy.js';
import { restartVerification, bypassVerification } from './engine.js';
export declare const operations: {
    getGroupAnnualReport: typeof getGroupAnnualReport;
    getGroupAnnualCard: typeof getGroupAnnualCard;
    getGroupInteractionMenu: typeof getGroupInteractionMenu;
    getGroupMemberProfile: typeof getGroupMemberProfile;
    getGroupActivityRanking: typeof getGroupActivityRanking;
    getGroupInteraction: typeof getGroupInteraction;
    getInteractionCard: typeof getInteractionCard;
    getGroupReport: typeof getGroupReport;
    sendGroupReport: typeof sendGroupReport;
    testGroupReport: typeof testGroupReport;
    retryGroupReport: typeof retryGroupReport;
    resendGroupReport: typeof resendGroupReport;
    listGroupReportRuns: typeof listGroupReportRuns;
    listCommunityMembers: typeof listCommunityMembers;
    communityAction: typeof communityAction;
    listGroupRoles: typeof listGroupRoles;
    listGroupChannels: typeof listGroupChannels;
    searchGroupMembers: typeof searchGroupMembers;
    syncJoinRequests: typeof syncJoinRequests;
    getGroupCapabilities: typeof getGroupCapabilities;
    getGroupHelp: typeof getGroupHelp;
    getGroupInfo: typeof getGroupInfo;
    getGroupBotInfo: typeof getGroupBotInfo;
    getGroupMember: typeof getGroupMember;
    groupStats: typeof groupStats;
    refreshGroupMembers: typeof refreshGroupMembers;
    recallGroupReply: typeof recallGroupReply;
    restartVerification: typeof restartVerification;
    bypassVerification: typeof bypassVerification;
    listLegacyGroups: typeof listLegacyGroups;
    previewLegacyGroup: typeof previewLegacyGroup;
    importLegacyGroup: typeof importLegacyGroup;
    listSpeakers: typeof listSpeakers;
    getNicknameHistory: typeof getNicknameHistory;
    getGroupCard: typeof getGroupCard;
    sendGroupCard: typeof sendGroupCard;
    getJoinPolicy: typeof getJoinPolicy;
    setJoinPolicy: typeof setJoinPolicy;
    getGroupMuteState: typeof getGroupMuteState;
    checkGroupPermission: typeof checkGroupPermission;
    getGroupAccess: typeof getGroupAccess;
    setGroupAccess: typeof setGroupAccess;
    listPlatformBlacklist: typeof listPlatformBlacklist;
    platformAction: typeof platformAction;
    previewCleanup: typeof previewCleanup;
    resolveCleanup: typeof resolveCleanup;
    listManagedGroups: ({ platform, botId, offset, limit }: {
        platform: string;
        botId: string;
        offset?: number;
        limit?: number;
    }) => Promise<{
        total: number;
        items: {
            name: string;
            pending: number;
            platform: string;
            botId: string;
            groupId: string;
        }[];
    }>;
    getGroupRules: (g: Group) => {
        revision: number;
        rules: import("./rules.js").Rules;
    };
    updateGroupRules: typeof update;
    listJoinRequests: (q: Filter) => Promise<{
        total: number;
        items: {
            id: string;
            userId: string;
            name: string;
            state: string;
            detail: string;
            actor: string;
            createdAt: number;
            updatedAt: number;
            expiresAt: number;
            remaining: number;
            action: string;
            seconds: number;
            reason: string;
        }[];
    }>;
    decideJoinRequest: typeof decide;
    listVerifications: (q: Filter) => Promise<{
        total: number;
        items: {
            id: string;
            userId: string;
            name: string;
            state: string;
            detail: string;
            actor: string;
            createdAt: number;
            updatedAt: number;
            expiresAt: number;
            remaining: number;
            action: string;
            seconds: number;
            reason: string;
        }[];
    }>;
    reviewVerification: typeof review;
    listGuardLogs: (q: Filter) => Promise<{
        total: number;
        items: {
            id: string;
            userId: string;
            name: string;
            state: string;
            detail: string;
            actor: string;
            createdAt: number;
            updatedAt: number;
            expiresAt: number;
            remaining: number;
            action: string;
            seconds: number;
            reason: string;
        }[];
    }>;
};
type Method = keyof typeof operations;
export declare function enableApi(): void;
export declare function drainApi(): Promise<void>;
export declare function call(method: Method, input: unknown, caller: string, authorize?: () => void): Promise<unknown>;
export declare const groupActions: {
    [k: string]: {
        description: "查询群聊或个人年度汇总" | "生成群聊或个人年度报告卡片" | "获取本群已启用的互动入口" | "查询群活跃榜" | "获取成员群名片统计" | "按群和时间查询报表推送记录" | "向本群发送带测试标记的报表" | "重试本群失败报表" | "按所属日期向本群补发报表" | "生成已结束的群聊日报、周报或月报" | "立即推送本群已配置的互动报表" | "群聊互动统计、公开排名与成员发言" | "群聊互动卡片与快捷操作" | "读取频道成员或 Telegram 管理员样本" | "读取服务器频道" | "读取服务器身份组" | "按关键词实时查询成员" | "服务器成员、身份组、频道及抖音群名管理" | "补录 QQ 官方群入群申请，不触发自动审批" | "查询本群平台能力与机器人身份" | "读取群管指令说明" | "实时读取群资料" | "读取本群机器人身份和权限" | "读取单个群成员实时资料" | "累计处置和审批统计" | "调度刷新成员列表" | "撤回本插件最近两分钟的最后一条群管回复" | "为指定普通成员重新出题" | "放行指定成员的当前验证" | "发现旧群管数据中的群" | "预览旧群数据与冲突" | "按预览导入旧群数据" | "发言榜和潜水榜" | "读取成员最近 50 条昵称记录" | "查询 QQ 官方审批策略" | "修改当前群独占的 QQ 官方审批策略" | "读取群管卡片内容与操作" | "发送带可用快捷操作的群管卡片" | "读取平台全员和成员禁言状态" | "核对本群成员的管理与授权权限" | "读取本群授权和本地黑名单" | "修改本群授权或本地黑名单" | "读取 QQ 官方黑名单" | "平台黑名单、全员禁言、群名、名片、头衔及管理员" | "生成五分钟有效的清理预览" | "确认或取消清理预览" | "列出本账号已知群聊和待审批数" | "读取分群规则和版本" | "按版本合并分群配置" | "分页读取群申请，不返回审批凭据" | "同意或拒绝一条待处理入群申请" | "查询验证状态，不公开验证答案" | "人工放行或取消验证，不移出成员" | "分页读取自动群管处置记录";
        inputSchema: {
            type: "object";
            properties: {
                state: {
                    type: "string";
                };
                offset: {
                    type: "integer";
                };
                limit: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                year: {
                    type: "integer";
                };
                userId: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                period: {
                    enum: string[];
                    type: "string";
                };
                page: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                userId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                period: {
                    enum: string[];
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                kind: {
                    enum: string[];
                    type: "string";
                };
                state: {
                    enum: ("pending" | "unconfirmed" | "failed" | "confirmed")[];
                    type: "string";
                };
                from: {
                    type: "integer";
                };
                until: {
                    type: "integer";
                };
                offset: {
                    type: "integer";
                };
                limit: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                revision: {
                    type: "integer";
                };
                confirm: {
                    type: "boolean";
                };
                kind: {
                    enum: string[];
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                id: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                revision: {
                    type: "integer";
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                date: {
                    type: "string";
                };
                revision: {
                    type: "integer";
                };
                confirm: {
                    type: "boolean";
                };
                kind: {
                    enum: string[];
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                kind: {
                    enum: string[];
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                period: {
                    enum: string[];
                    type: "string";
                };
                page: {
                    type: "integer";
                };
                userId: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                view: {
                    enum: string[];
                    type: "string";
                };
                period: {
                    enum: string[];
                    type: "string";
                };
                page: {
                    type: "integer";
                };
                userId: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                keyword: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                action: {
                    enum: ("card" | "kick" | "rename" | "ban" | "muteAll" | "unmuteAll" | "promote" | "demote" | "adminTitle" | "unban" | "timeout" | "clearTimeout" | "voiceMute" | "voiceUnmute" | "createRole" | "renameRole" | "deleteRole" | "assignRole" | "removeRole" | "createChannel" | "renameChannel" | "deleteChannel" | "pin" | "unpin" | "deleteMessage")[];
                    type: "string";
                };
                userId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                resourceId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                messageId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                value: {
                    type: "string";
                };
                seconds: {
                    type: "integer";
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                userId: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                userId: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                userId: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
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
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                fingerprint: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                days: {
                    type: "integer";
                };
                inactive: {
                    type: "boolean";
                };
                offset: {
                    type: "integer";
                };
                limit: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                userId: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                id: {
                    type: "string";
                };
                enabled: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                view: {
                    enum: string[];
                    type: "string";
                };
                days: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                view: {
                    enum: string[];
                    type: "string";
                };
                days: {
                    type: "integer";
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                userId: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                list: {
                    enum: string[];
                    type: "string";
                };
                userId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                enabled: {
                    type: "boolean";
                };
                revision: {
                    type: "integer";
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                after: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                action: {
                    enum: string[];
                    type: "string";
                };
                value: {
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
                userId: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                days: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                id: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                execute: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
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
                offset: {
                    type: "integer";
                };
                limit: {
                    type: "integer";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                revision: {
                    type: "integer";
                };
                patch: {
                    type: "object";
                    properties: {
                        daily: {
                            type: "object";
                            properties: {
                                enabled: {
                                    type: "boolean";
                                };
                                automatic: {
                                    type: "boolean";
                                };
                                time: {
                                    type: "string";
                                };
                                day: {
                                    type: "integer";
                                };
                                summary: {
                                    type: "boolean";
                                };
                                peak: {
                                    type: "boolean";
                                };
                                trend: {
                                    type: "boolean";
                                };
                                ranking: {
                                    type: "boolean";
                                };
                            };
                            required: string[];
                            additionalProperties: false;
                        };
                        weekly: {
                            type: "object";
                            properties: {
                                enabled: {
                                    type: "boolean";
                                };
                                automatic: {
                                    type: "boolean";
                                };
                                time: {
                                    type: "string";
                                };
                                day: {
                                    type: "integer";
                                };
                                summary: {
                                    type: "boolean";
                                };
                                peak: {
                                    type: "boolean";
                                };
                                trend: {
                                    type: "boolean";
                                };
                                ranking: {
                                    type: "boolean";
                                };
                            };
                            required: string[];
                            additionalProperties: false;
                        };
                        monthly: {
                            type: "object";
                            properties: {
                                enabled: {
                                    type: "boolean";
                                };
                                automatic: {
                                    type: "boolean";
                                };
                                time: {
                                    type: "string";
                                };
                                day: {
                                    type: "integer";
                                };
                                summary: {
                                    type: "boolean";
                                };
                                peak: {
                                    type: "boolean";
                                };
                                trend: {
                                    type: "boolean";
                                };
                                ranking: {
                                    type: "boolean";
                                };
                            };
                            required: string[];
                            additionalProperties: false;
                        };
                        channelId: {
                            type: "string";
                        };
                        muteDuring: {
                            type: "boolean";
                        };
                        choiceCount: {
                            type: "integer";
                        };
                        choiceTargets: {
                            type: "integer";
                        };
                        choiceSets: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        delaySeconds: {
                            type: "integer";
                        };
                        choicePrompt: {
                            type: "string";
                        };
                        successText: {
                            type: "string";
                        };
                        timeoutText: {
                            type: "string";
                        };
                        failKickText: {
                            type: "string";
                        };
                        remindText: {
                            type: "string";
                        };
                        ownerApproval: {
                            type: "boolean";
                        };
                        requestButtons: {
                            type: "boolean";
                        };
                        requestTemplate: {
                            type: "string";
                        };
                        cards: {
                            type: "boolean";
                        };
                        autoApprove: {
                            type: "boolean";
                        };
                        allow: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        chat: {
                            type: "boolean";
                        };
                        interaction: {
                            type: "boolean";
                        };
                        annualGroup: {
                            type: "boolean";
                        };
                        annualPersonal: {
                            type: "boolean";
                        };
                        interactionMenu: {
                            type: "boolean";
                        };
                        activityRanking: {
                            type: "boolean";
                        };
                        memberProfile: {
                            type: "boolean";
                        };
                        publicRanking: {
                            type: "boolean";
                        };
                        personalStats: {
                            type: "boolean";
                        };
                        groupOverview: {
                            type: "boolean";
                        };
                        interactionCards: {
                            type: "boolean";
                        };
                        interactionZone: {
                            type: "integer";
                        };
                        rankingSize: {
                            type: "integer";
                        };
                        admins: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        blacklist: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        notify: {
                            type: "boolean";
                        };
                        welcomeMention: {
                            type: "boolean";
                        };
                        welcome: {
                            type: "string";
                        };
                        leave: {
                            type: "string";
                        };
                        verify: {
                            type: "boolean";
                        };
                        timeout: {
                            type: "integer";
                        };
                        attempts: {
                            type: "integer";
                        };
                        reminder: {
                            type: "integer";
                        };
                        penalty: {
                            enum: string[];
                            type: "string";
                        };
                        guard: {
                            type: "boolean";
                        };
                        words: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        wordMute: {
                            type: "integer";
                        };
                        floodCount: {
                            type: "integer";
                        };
                        floodSeconds: {
                            type: "integer";
                        };
                        floodMute: {
                            type: "integer";
                        };
                        exempt: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                    };
                    required: string[];
                    additionalProperties: false;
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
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
                reason: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                id: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                accept: {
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        };
        outputSchema: {
            type: "object";
            properties: {
                total: {
                    type: "integer";
                };
                items: {
                    type: "array";
                    items: {
                        type: "object";
                        properties: {
                            id: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            userId: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            name: {
                                type: "string";
                            };
                            state: {
                                type: "string";
                            };
                            detail: {
                                type: "string";
                            };
                            actor: {
                                type: "string";
                            };
                            createdAt: {
                                type: "integer";
                            };
                            updatedAt: {
                                type: "integer";
                            };
                            expiresAt: {
                                type: "integer";
                            };
                            remaining: {
                                type: "integer";
                            };
                            action: {
                                type: "string";
                            };
                            seconds: {
                                type: "integer";
                            };
                            reason: {
                                type: "string";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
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
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                rules: {
                    type: "object";
                    properties: {
                        daily: {
                            type: "object";
                            properties: {
                                enabled: {
                                    type: "boolean";
                                };
                                automatic: {
                                    type: "boolean";
                                };
                                time: {
                                    type: "string";
                                };
                                day: {
                                    type: "integer";
                                };
                                summary: {
                                    type: "boolean";
                                };
                                peak: {
                                    type: "boolean";
                                };
                                trend: {
                                    type: "boolean";
                                };
                                ranking: {
                                    type: "boolean";
                                };
                            };
                            required: string[];
                            additionalProperties: false;
                        };
                        weekly: {
                            type: "object";
                            properties: {
                                enabled: {
                                    type: "boolean";
                                };
                                automatic: {
                                    type: "boolean";
                                };
                                time: {
                                    type: "string";
                                };
                                day: {
                                    type: "integer";
                                };
                                summary: {
                                    type: "boolean";
                                };
                                peak: {
                                    type: "boolean";
                                };
                                trend: {
                                    type: "boolean";
                                };
                                ranking: {
                                    type: "boolean";
                                };
                            };
                            required: string[];
                            additionalProperties: false;
                        };
                        monthly: {
                            type: "object";
                            properties: {
                                enabled: {
                                    type: "boolean";
                                };
                                automatic: {
                                    type: "boolean";
                                };
                                time: {
                                    type: "string";
                                };
                                day: {
                                    type: "integer";
                                };
                                summary: {
                                    type: "boolean";
                                };
                                peak: {
                                    type: "boolean";
                                };
                                trend: {
                                    type: "boolean";
                                };
                                ranking: {
                                    type: "boolean";
                                };
                            };
                            required: string[];
                            additionalProperties: false;
                        };
                        channelId: {
                            type: "string";
                        };
                        muteDuring: {
                            type: "boolean";
                        };
                        choiceCount: {
                            type: "integer";
                        };
                        choiceTargets: {
                            type: "integer";
                        };
                        choiceSets: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        delaySeconds: {
                            type: "integer";
                        };
                        choicePrompt: {
                            type: "string";
                        };
                        successText: {
                            type: "string";
                        };
                        timeoutText: {
                            type: "string";
                        };
                        failKickText: {
                            type: "string";
                        };
                        remindText: {
                            type: "string";
                        };
                        ownerApproval: {
                            type: "boolean";
                        };
                        requestButtons: {
                            type: "boolean";
                        };
                        requestTemplate: {
                            type: "string";
                        };
                        cards: {
                            type: "boolean";
                        };
                        autoApprove: {
                            type: "boolean";
                        };
                        allow: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        chat: {
                            type: "boolean";
                        };
                        interaction: {
                            type: "boolean";
                        };
                        annualGroup: {
                            type: "boolean";
                        };
                        annualPersonal: {
                            type: "boolean";
                        };
                        interactionMenu: {
                            type: "boolean";
                        };
                        activityRanking: {
                            type: "boolean";
                        };
                        memberProfile: {
                            type: "boolean";
                        };
                        publicRanking: {
                            type: "boolean";
                        };
                        personalStats: {
                            type: "boolean";
                        };
                        groupOverview: {
                            type: "boolean";
                        };
                        interactionCards: {
                            type: "boolean";
                        };
                        interactionZone: {
                            type: "integer";
                        };
                        rankingSize: {
                            type: "integer";
                        };
                        admins: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        blacklist: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        notify: {
                            type: "boolean";
                        };
                        welcomeMention: {
                            type: "boolean";
                        };
                        welcome: {
                            type: "string";
                        };
                        leave: {
                            type: "string";
                        };
                        verify: {
                            type: "boolean";
                        };
                        timeout: {
                            type: "integer";
                        };
                        attempts: {
                            type: "integer";
                        };
                        reminder: {
                            type: "integer";
                        };
                        penalty: {
                            enum: string[];
                            type: "string";
                        };
                        guard: {
                            type: "boolean";
                        };
                        words: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        wordMute: {
                            type: "integer";
                        };
                        floodCount: {
                            type: "integer";
                        };
                        floodSeconds: {
                            type: "integer";
                        };
                        floodMute: {
                            type: "integer";
                        };
                        exempt: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                    };
                    required: string[];
                    additionalProperties: false;
                };
                revision: {
                    type: "integer";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                revision: {
                    type: "integer";
                };
                chat: {
                    type: "boolean";
                };
                admins: {
                    type: "array";
                    items: {
                        minLength: number;
                        maxLength: number;
                        type: "string";
                    };
                    maxItems: number;
                };
                blacklist: {
                    type: "array";
                    items: {
                        minLength: number;
                        maxLength: number;
                        type: "string";
                    };
                    maxItems: number;
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                id: {
                    type: "string";
                };
                enabled: {
                    type: "boolean";
                };
                shared: {
                    type: "boolean";
                };
                remark: {
                    type: "string";
                };
                expiresAt: {
                    type: "string";
                };
                whitelistCount: {
                    type: "integer";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                muted: {
                    type: "integer";
                };
                kicked: {
                    type: "integer";
                };
                recalled: {
                    type: "integer";
                };
                approved: {
                    type: "integer";
                };
                rejected: {
                    type: "integer";
                };
                verified: {
                    type: "integer";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                actor: {
                    type: "string";
                };
                fingerprint: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                at: {
                    type: "integer";
                };
                imported: {
                    type: "boolean";
                };
                preserveRules: {
                    type: "boolean";
                };
                stats: {
                    type: "object";
                    properties: {
                        muted: {
                            type: "integer";
                        };
                        kicked: {
                            type: "integer";
                        };
                        recalled: {
                            type: "integer";
                        };
                        approved: {
                            type: "integer";
                        };
                        rejected: {
                            type: "integer";
                        };
                        verified: {
                            type: "integer";
                        };
                    };
                    required: string[];
                    additionalProperties: false;
                };
                rules: {
                    type: "object";
                    properties: {
                        daily: {
                            type: "object";
                            properties: {
                                enabled: {
                                    type: "boolean";
                                };
                                automatic: {
                                    type: "boolean";
                                };
                                time: {
                                    type: "string";
                                };
                                day: {
                                    type: "integer";
                                };
                                summary: {
                                    type: "boolean";
                                };
                                peak: {
                                    type: "boolean";
                                };
                                trend: {
                                    type: "boolean";
                                };
                                ranking: {
                                    type: "boolean";
                                };
                            };
                            required: string[];
                            additionalProperties: false;
                        };
                        weekly: {
                            type: "object";
                            properties: {
                                enabled: {
                                    type: "boolean";
                                };
                                automatic: {
                                    type: "boolean";
                                };
                                time: {
                                    type: "string";
                                };
                                day: {
                                    type: "integer";
                                };
                                summary: {
                                    type: "boolean";
                                };
                                peak: {
                                    type: "boolean";
                                };
                                trend: {
                                    type: "boolean";
                                };
                                ranking: {
                                    type: "boolean";
                                };
                            };
                            required: string[];
                            additionalProperties: false;
                        };
                        monthly: {
                            type: "object";
                            properties: {
                                enabled: {
                                    type: "boolean";
                                };
                                automatic: {
                                    type: "boolean";
                                };
                                time: {
                                    type: "string";
                                };
                                day: {
                                    type: "integer";
                                };
                                summary: {
                                    type: "boolean";
                                };
                                peak: {
                                    type: "boolean";
                                };
                                trend: {
                                    type: "boolean";
                                };
                                ranking: {
                                    type: "boolean";
                                };
                            };
                            required: string[];
                            additionalProperties: false;
                        };
                        channelId: {
                            type: "string";
                        };
                        muteDuring: {
                            type: "boolean";
                        };
                        choiceCount: {
                            type: "integer";
                        };
                        choiceTargets: {
                            type: "integer";
                        };
                        choiceSets: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        delaySeconds: {
                            type: "integer";
                        };
                        choicePrompt: {
                            type: "string";
                        };
                        successText: {
                            type: "string";
                        };
                        timeoutText: {
                            type: "string";
                        };
                        failKickText: {
                            type: "string";
                        };
                        remindText: {
                            type: "string";
                        };
                        ownerApproval: {
                            type: "boolean";
                        };
                        requestButtons: {
                            type: "boolean";
                        };
                        requestTemplate: {
                            type: "string";
                        };
                        cards: {
                            type: "boolean";
                        };
                        autoApprove: {
                            type: "boolean";
                        };
                        allow: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        chat: {
                            type: "boolean";
                        };
                        interaction: {
                            type: "boolean";
                        };
                        annualGroup: {
                            type: "boolean";
                        };
                        annualPersonal: {
                            type: "boolean";
                        };
                        interactionMenu: {
                            type: "boolean";
                        };
                        activityRanking: {
                            type: "boolean";
                        };
                        memberProfile: {
                            type: "boolean";
                        };
                        publicRanking: {
                            type: "boolean";
                        };
                        personalStats: {
                            type: "boolean";
                        };
                        groupOverview: {
                            type: "boolean";
                        };
                        interactionCards: {
                            type: "boolean";
                        };
                        interactionZone: {
                            type: "integer";
                        };
                        rankingSize: {
                            type: "integer";
                        };
                        admins: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        blacklist: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        notify: {
                            type: "boolean";
                        };
                        welcomeMention: {
                            type: "boolean";
                        };
                        welcome: {
                            type: "string";
                        };
                        leave: {
                            type: "string";
                        };
                        verify: {
                            type: "boolean";
                        };
                        timeout: {
                            type: "integer";
                        };
                        attempts: {
                            type: "integer";
                        };
                        reminder: {
                            type: "integer";
                        };
                        penalty: {
                            enum: string[];
                            type: "string";
                        };
                        guard: {
                            type: "boolean";
                        };
                        words: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                        wordMute: {
                            type: "integer";
                        };
                        floodCount: {
                            type: "integer";
                        };
                        floodSeconds: {
                            type: "integer";
                        };
                        floodMute: {
                            type: "integer";
                        };
                        exempt: {
                            type: "array";
                            items: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            maxItems: number;
                        };
                    };
                    required: string[];
                    additionalProperties: false;
                };
                ignoredRoles: {
                    type: "integer";
                };
                conflicts: {
                    type: "integer";
                };
                speakers: {
                    type: "integer";
                };
                names: {
                    type: "integer";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                trend: {
                    type: "object";
                    properties: {
                        label: {
                            type: "string";
                        };
                        counts: {
                            type: string;
                            items: {
                                type: "integer";
                            };
                        };
                    };
                    required: string[];
                    additionalProperties: false;
                };
                title: {
                    type: "string";
                };
                subtitle: {
                    type: "string";
                };
                rows: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            label: {
                                type: "string";
                            };
                            value: {
                                type: "string";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
                buttons: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            title: {
                                type: "string";
                            };
                            command: {
                                type: "string";
                            };
                            type: {
                                enum: string[];
                                type: "string";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                kind: {
                    enum: string[];
                    type: "string";
                };
                id: {
                    type: "string";
                };
                state: {
                    enum: ("pending" | "unconfirmed" | "failed" | "confirmed")[];
                    type: "string";
                };
                source: {
                    type: "string";
                };
                started: {
                    type: "integer";
                };
                finished: {
                    type: "integer";
                };
                from: {
                    type: "integer";
                };
                until: {
                    type: "integer";
                };
                zone: {
                    type: "integer";
                };
                channelId: {
                    type: "string";
                };
                revision: {
                    type: "integer";
                };
                mode: {
                    type: "string";
                };
                reason: {
                    type: "string";
                };
                parent: {
                    type: "string";
                };
                test: {
                    type: "boolean";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                year: {
                    type: "integer";
                };
                currentYear: {
                    type: "integer";
                };
                zone: {
                    type: "integer";
                };
                personal: {
                    type: "boolean";
                };
                messages: {
                    type: "integer";
                };
                activeMembers: {
                    type: "integer";
                };
                activeDays: {
                    type: "integer";
                };
                longestStreak: {
                    type: "integer";
                };
                firstDate: {
                    type: "string";
                };
                lastDate: {
                    type: "string";
                };
                peakDate: {
                    type: "string";
                };
                peakMessages: {
                    type: "integer";
                };
                peakHour: {
                    type: "integer";
                };
                monthly: {
                    type: string;
                    items: {
                        type: "integer";
                    };
                };
                hourly: {
                    type: string;
                    items: {
                        type: "integer";
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                page: {
                    type: "integer";
                };
                size: {
                    type: "integer";
                };
                total: {
                    type: "integer";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            rank: {
                                type: "integer";
                            };
                            name: {
                                type: "string";
                            };
                            activeDays: {
                                type: "integer";
                            };
                            activeHours: {
                                type: "integer";
                            };
                            messages: {
                                type: "integer";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
                period: {
                    enum: string[];
                    type: "string";
                };
                from: {
                    type: "integer";
                };
                until: {
                    type: "integer";
                };
                zone: {
                    type: "integer";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                name: {
                    type: "string";
                };
                hidden: {
                    type: "boolean";
                };
                messages: {
                    type: "integer";
                };
                rank: {
                    type: "integer";
                };
                activeDays: {
                    type: "integer";
                };
                longestStreak: {
                    type: "integer";
                };
                peakHour: {
                    type: "integer";
                };
                peakMessages: {
                    type: "integer";
                };
                hourly: {
                    type: string;
                    items: {
                        type: "integer";
                    };
                };
                days: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            date: {
                                type: "integer";
                            };
                            messages: {
                                type: "integer";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
                period: {
                    enum: string[];
                    type: "string";
                };
                from: {
                    type: "integer";
                };
                until: {
                    type: "integer";
                };
                zone: {
                    type: "integer";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                total: {
                    type: "integer";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            retryable: {
                                type: "boolean";
                            };
                            kind: {
                                enum: string[];
                                type: "string";
                            };
                            id: {
                                type: "string";
                            };
                            state: {
                                enum: ("pending" | "unconfirmed" | "failed" | "confirmed")[];
                                type: "string";
                            };
                            source: {
                                type: "string";
                            };
                            started: {
                                type: "integer";
                            };
                            finished: {
                                type: "integer";
                            };
                            from: {
                                type: "integer";
                            };
                            until: {
                                type: "integer";
                            };
                            zone: {
                                type: "integer";
                            };
                            channelId: {
                                type: "string";
                            };
                            revision: {
                                type: "integer";
                            };
                            mode: {
                                type: "string";
                            };
                            reason: {
                                type: "string";
                            };
                            parent: {
                                type: "string";
                            };
                            test: {
                                type: "boolean";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                kind: {
                    enum: string[];
                    type: "string";
                };
                from: {
                    type: "integer";
                };
                until: {
                    type: "integer";
                };
                zone: {
                    type: "integer";
                };
                revision: {
                    type: "integer";
                };
                card: {
                    type: "object";
                    properties: {
                        trend: {
                            type: "object";
                            properties: {
                                label: {
                                    type: "string";
                                };
                                counts: {
                                    type: string;
                                    items: {
                                        type: "integer";
                                    };
                                };
                            };
                            required: string[];
                            additionalProperties: false;
                        };
                        title: {
                            type: "string";
                        };
                        subtitle: {
                            type: "string";
                        };
                        rows: {
                            type: string;
                            items: {
                                type: "object";
                                properties: {
                                    label: {
                                        type: "string";
                                    };
                                    value: {
                                        type: "string";
                                    };
                                };
                                required: string[];
                                additionalProperties: false;
                            };
                        };
                        buttons: {
                            type: string;
                            items: {
                                type: "object";
                                properties: {
                                    title: {
                                        type: "string";
                                    };
                                    command: {
                                        type: "string";
                                    };
                                    type: {
                                        enum: string[];
                                        type: "string";
                                    };
                                };
                                required: string[];
                                additionalProperties: false;
                            };
                        };
                    };
                    required: string[];
                    additionalProperties: false;
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                period: {
                    enum: string[];
                    type: "string";
                };
                from: {
                    type: "integer";
                };
                until: {
                    type: "integer";
                };
                zone: {
                    type: "integer";
                };
                page: {
                    type: "integer";
                };
                size: {
                    type: "integer";
                };
                total: {
                    type: "integer";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            rank: {
                                type: "integer";
                            };
                            name: {
                                type: "string";
                            };
                            messages: {
                                type: "integer";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
                messages: {
                    type: "integer";
                };
                active: {
                    type: "integer";
                };
                mine: {
                    type: "integer";
                };
                rank: {
                    type: "integer";
                };
                hidden: {
                    type: "boolean";
                };
                days: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            date: {
                                type: "integer";
                            };
                            messages: {
                                type: "integer";
                            };
                            mine: {
                                type: "integer";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
                mineHourly: {
                    type: string;
                    items: {
                        type: "integer";
                    };
                };
                hourly: {
                    type: string;
                    items: {
                        type: "integer";
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                partial: {
                    type: "boolean";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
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
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                partial: {
                    type: "boolean";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            id: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            name: {
                                type: "string";
                            };
                            text: {
                                type: "boolean";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                partial: {
                    type: "boolean";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            id: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            name: {
                                type: "string";
                            };
                            locked: {
                                type: "boolean";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                partial: {
                    type: "boolean";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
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
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                total: {
                    type: "integer";
                };
                inserted: {
                    type: "integer";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                online: {
                    type: "boolean";
                };
                protocol: {
                    type: "string";
                };
                role: {
                    type: "string";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            key: {
                                type: "string";
                            };
                            label: {
                                type: "string";
                            };
                            source: {
                                type: "string";
                            };
                            status: {
                                type: "string";
                            };
                            reason: {
                                type: "string";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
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
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                text: {
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                groupId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                name: {
                    type: "string";
                };
                description: {
                    type: "string";
                };
                memberCount: {
                    type: "integer";
                };
                ownerId: {
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                role: {
                    type: "string";
                };
                receiveMode: {
                    type: "string";
                };
                proactive: {
                    type: "string";
                };
                permissions: {
                    type: string;
                    items: {
                        type: "string";
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                userId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                name: {
                    type: "string";
                };
                role: {
                    type: "string";
                };
                protected: {
                    type: "boolean";
                };
                master: {
                    type: "boolean";
                };
                joinedAt: {
                    type: "integer";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                queued: {
                    type: "boolean";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                items: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            groupId: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            imported: {
                                type: "boolean";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                enabled: {
                    type: "boolean";
                };
                total: {
                    type: "integer";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            userId: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            name: {
                                type: "string";
                            };
                            messages: {
                                type: "integer";
                            };
                            lastSeen: {
                                type: "integer";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                enabled: {
                    type: "boolean";
                };
                userId: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            name: {
                                type: "string";
                            };
                            at: {
                                type: "integer";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                title: {
                    type: "string";
                };
                subtitle: {
                    type: "string";
                };
                rows: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            label: {
                                type: "string";
                            };
                            value: {
                                type: "string";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
                buttons: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            title: {
                                type: "string";
                            };
                            command: {
                                type: "string";
                            };
                            type: {
                                enum: string[];
                                type: "string";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                state: {
                    type: "string";
                };
                mode: {
                    type: "string";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                mode: {
                    type: "string";
                };
                members: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            userId: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            name: {
                                type: "string";
                            };
                            expiresAt: {
                                type: "string";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                role: {
                    type: "string";
                };
                delegated: {
                    type: "boolean";
                };
                canManage: {
                    type: "boolean";
                };
                canGrant: {
                    type: "boolean";
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                next: {
                    type: "string";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            userId: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            name: {
                                type: "string";
                            };
                            bannedAt: {
                                type: "string";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                id: {
                    minLength: number;
                    maxLength: number;
                    type: "string";
                };
                expiresAt: {
                    type: "integer";
                };
                since: {
                    type: "integer";
                };
                days: {
                    type: "integer";
                };
                total: {
                    type: "integer";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            userId: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            name: {
                                type: "string";
                            };
                            joinedAt: {
                                type: "integer";
                            };
                            lastSeen: {
                                type: "integer";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                cancelled: {
                    type: "boolean";
                };
                items: {
                    type: string;
                    items: {
                        type: "object";
                        properties: {
                            userId: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                            state: {
                                type: "string";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        } | {
            type: "object";
            properties: {
                total: {
                    type: "integer";
                };
                items: {
                    type: "array";
                    items: {
                        type: "object";
                        properties: {
                            name: {
                                type: "string";
                            };
                            pending: {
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
                            groupId: {
                                minLength: number;
                                maxLength: number;
                                type: "string";
                            };
                        };
                        required: string[];
                        additionalProperties: false;
                    };
                };
            };
            required: string[];
            additionalProperties: false;
        };
        effect: "write" | "read";
        authorize: (_: unknown, { callerApp }: {
            callerApp?: string;
        }) => boolean;
        handler: (input: unknown, { callerApp }: {
            callerApp?: string;
        }) => Promise<unknown>;
    };
};
export {};
