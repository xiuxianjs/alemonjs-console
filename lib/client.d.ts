import type { Query } from './features/contacts/index.js';
import type { Snapshot, Kind } from './infrastructure/storage.js';
export type { Query };
export type ContactPage = Snapshot & {
    total: number;
    offset: number;
    limit: number;
};
export declare function getContacts(kind: Kind, query: Query): Promise<ContactPage>;
export declare const listFriends: (query: Query) => Promise<ContactPage>;
export declare const listGroups: (query: Query) => Promise<ContactPage>;
export declare const listRecent: (query: Query) => Promise<ContactPage>;
export declare const listMembers: (query: Query & {
    groupId: string;
}) => Promise<ContactPage>;
import type { Command, Receipt } from './features/moderation/index.js';
export declare function moderateMember(command: Command): Promise<Receipt>;
export type { Rules, Group, Change } from './features/groups/rules.js';
export type { Filter, Decision } from './features/groups/records.js';
export declare const getGroupRules: (input: import("./features/groups/rules.js").Group) => Promise<{
    revision: number;
    rules: import("./features/groups/rules.js").Rules;
}>;
export declare const updateGroupRules: (input: import("./features/groups/rules.js").Change) => Promise<{
    revision: number;
    rules: {
        allow: string[];
        admins: string[];
        blacklist: string[];
        words: string[];
        exempt: string[];
        channelId: string;
        muteDuring: boolean;
        choiceCount: number;
        choiceTargets: number;
        choiceSets: string[];
        delaySeconds: number;
        choicePrompt: string;
        successText: string;
        timeoutText: string;
        failKickText: string;
        remindText: string;
        ownerApproval: boolean;
        requestButtons: boolean;
        requestTemplate: string;
        cards: boolean;
        autoApprove: boolean;
        chat: boolean;
        daily: {
            enabled: boolean;
            automatic: boolean;
            time: string;
            day: number;
            summary: boolean;
            peak: boolean;
            trend: boolean;
            ranking: boolean;
        };
        weekly: {
            enabled: boolean;
            automatic: boolean;
            time: string;
            day: number;
            summary: boolean;
            peak: boolean;
            trend: boolean;
            ranking: boolean;
        };
        monthly: {
            enabled: boolean;
            automatic: boolean;
            time: string;
            day: number;
            summary: boolean;
            peak: boolean;
            trend: boolean;
            ranking: boolean;
        };
        interaction: boolean;
        annualGroup: boolean;
        annualPersonal: boolean;
        interactionMenu: boolean;
        activityRanking: boolean;
        memberProfile: boolean;
        publicRanking: boolean;
        personalStats: boolean;
        groupOverview: boolean;
        interactionCards: boolean;
        interactionZone: number;
        rankingSize: number;
        notify: boolean;
        welcomeMention: boolean;
        welcome: string;
        leave: string;
        verify: boolean;
        timeout: number;
        attempts: number;
        reminder: number;
        penalty: string;
        guard: boolean;
        wordMute: number;
        floodCount: number;
        floodSeconds: number;
        floodMute: number;
    };
}>;
export declare const listJoinRequests: (input: import("./features/groups/records.js").Filter) => Promise<{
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
export declare const decideJoinRequest: (input: import("./features/groups/records.js").Decision) => Promise<{
    id: string;
    state: string;
}>;
export declare const listVerifications: (input: import("./features/groups/records.js").Filter) => Promise<{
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
export declare const reviewVerification: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    id: string;
    accept: boolean;
    confirm: boolean;
}) => Promise<{
    id: string;
    state: string;
}>;
export declare const listGuardLogs: (input: import("./features/groups/records.js").Filter) => Promise<{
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
export declare const listManagedGroups: (input: {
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
export declare const getGroupAccess: (input: import("./features/groups/rules.js").Group) => Promise<{
    revision: number;
    admins: string[];
    blacklist: string[];
    chat: boolean;
}>;
export declare const setGroupAccess: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    list: "admins" | "blacklist";
    userId: string;
    enabled: boolean;
    revision: number;
    confirm: boolean;
}) => Promise<{
    revision: number;
    admins: string[];
    blacklist: string[];
    chat: boolean;
}>;
export declare const listPlatformBlacklist: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    after?: string;
}) => Promise<{
    items: {
        userId: string;
        name: string;
        bannedAt: string;
    }[];
    next: string;
}>;
export type { GroupCapabilities, GroupCapability } from './features/groups/capabilities.js';
export type { CommunityCommand } from './features/groups/community.js';
export declare const listGroupChannels: (input: import("./features/groups/rules.js").Group) => Promise<{
    partial: boolean;
    items: {
        id: string;
        name: string;
        text: boolean;
    }[];
}>;
export declare const listGroupRoles: (input: import("./features/groups/rules.js").Group) => Promise<{
    partial: boolean;
    items: {
        id: string;
        name: string;
        locked: boolean;
    }[];
}>;
export declare const searchGroupMembers: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    keyword: string;
}) => Promise<{
    partial: boolean;
    items: {
        id: string;
        name: string;
        joinedAt?: number;
        protected?: boolean;
    }[];
}>;
export declare const listCommunityMembers: (input: import("./features/groups/rules.js").Group) => Promise<{
    partial: boolean;
    items: {
        id: string;
        name: string;
        joinedAt?: number;
        protected?: boolean;
    }[];
}>;
export declare const communityAction: (input: import("./features/groups/community.js").CommunityCommand) => Promise<{
    id: string;
    state: string;
}>;
export declare const getGroupCapabilities: (input: import("./features/groups/rules.js").Group) => Promise<import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    online: boolean;
    protocol: string;
    role: string;
    items: import("./features/groups/capabilities.js").GroupCapability[];
}>;
export declare const platformAction: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    action: "ban" | "unban" | "muteAll" | "unmuteAll" | "rename" | "card" | "title" | "grantAdmin" | "revokeAdmin";
    value?: string;
    userId?: string;
    requestId: string;
    confirm: boolean;
}) => Promise<{
    id: string;
    state: string;
}>;
export declare const previewCleanup: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    days: number;
}) => Promise<{
    id: `${string}-${string}-${string}-${string}-${string}`;
    expiresAt: number;
    since: number;
    days: number;
    total: number;
    items: {
        userId: string;
        name: string;
        joinedAt: number;
        lastSeen: number;
    }[];
}>;
export declare const resolveCleanup: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    id: string;
    execute: boolean;
    confirm: boolean;
}) => Promise<{
    cancelled: boolean;
    items: {
        userId: string;
        state: string;
    }[];
}>;
export declare const checkGroupPermission: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    userId: string;
}) => Promise<{
    role: string;
    delegated: boolean;
    canManage: boolean;
    canGrant: boolean;
}>;
export declare const getGroupMuteState: (input: import("./features/groups/rules.js").Group) => Promise<{
    mode: string;
    members: {
        userId: string;
        name: string;
        expiresAt: string;
    }[];
}>;
export declare const listSpeakers: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    days?: number;
    inactive?: boolean;
    limit?: number;
    offset?: number;
}) => Promise<{
    enabled: boolean;
    total: number;
    items: {
        userId: string;
        name: string;
        messages: number;
        lastSeen: number;
    }[];
}>;
export declare const getNicknameHistory: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    userId: string;
}) => Promise<{
    enabled: boolean;
    userId: string;
    items: {
        name: string;
        at: number;
    }[];
}>;
export declare const getGroupCard: (input: import("./features/groups/cards.js").CardQuery) => Promise<import("./features/groups/cards.js").Card>;
export declare const sendGroupCard: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    view: "help" | "panel" | "ranking" | "inactive" | "requests" | "policy";
    days?: number;
    page?: number;
} & {
    confirm: boolean;
}) => Promise<{
    state: string;
    mode: string;
}>;
export declare const getJoinPolicy: (input: import("./features/groups/rules.js").Group) => Promise<{
    id: string;
    enabled: boolean;
    shared: boolean;
    remark: string;
    expiresAt: string;
    whitelistCount: number;
}>;
export declare const setJoinPolicy: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    id: string;
    enabled: boolean;
    confirm: boolean;
}) => Promise<{
    id: string;
    enabled: boolean;
    shared: boolean;
    remark: string;
    expiresAt: string;
    whitelistCount: number;
}>;
export declare function renderGroupCard(input: Parameters<typeof getGroupCard>[0]): Promise<Buffer<ArrayBufferLike>>;
export declare const getGroupHelp: (input: import("./features/groups/rules.js").Group) => Promise<{
    text: string;
}>;
export declare const getGroupInfo: (input: import("./features/groups/rules.js").Group) => Promise<{
    groupId: string;
    name: string;
    description: string;
    memberCount: number;
    ownerId: string;
}>;
export declare const getGroupBotInfo: (input: import("./features/groups/rules.js").Group) => Promise<{
    role: string;
    receiveMode: string;
    proactive: string;
    permissions: string[];
}>;
export declare const getGroupMember: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    userId: string;
}) => Promise<{
    name: string;
    role: string;
    joinedAt: number;
    master: boolean;
    protected: boolean;
    userId: string;
}>;
export declare const groupStats: (input: import("./features/groups/rules.js").Group) => Promise<{
    muted: number;
    kicked: number;
    recalled: number;
    approved: number;
    rejected: number;
    verified: number;
}>;
export declare const refreshGroupMembers: (input: import("./features/groups/rules.js").Group) => Promise<{
    queued: boolean;
}>;
export declare const recallGroupReply: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    confirm: boolean;
}) => Promise<{
    id: string;
    state: string;
}>;
export declare const restartVerification: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    userId: string;
    confirm: boolean;
}) => Promise<{
    id: string;
    state: string;
}>;
export declare const bypassVerification: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    userId: string;
    confirm: boolean;
}) => Promise<{
    id: string;
    state: string;
}>;
export declare const listLegacyGroups: (input: {
    platform: string;
    botId: string;
}) => Promise<{
    items: {
        groupId: string;
        imported: boolean;
    }[];
}>;
export declare const previewLegacyGroup: (input: import("./features/groups/rules.js").Group) => Promise<{
    actor: string;
    fingerprint: string;
    imported: boolean;
    at: number;
    preserveRules: boolean;
    stats: {
        muted: number;
        kicked: number;
        recalled: number;
        approved: number;
        rejected: number;
        verified: number;
    };
    rules: ReturnType<typeof import("./features/groups/rules.js").validate>;
    ignoredRoles: number;
    conflicts: number;
    speakers: number;
    names: number;
}>;
export declare const importLegacyGroup: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    fingerprint: string;
    confirm: boolean;
}) => Promise<{
    actor: string;
    fingerprint: string;
    imported: boolean;
    at: number;
    preserveRules: boolean;
    stats: {
        muted: number;
        kicked: number;
        recalled: number;
        approved: number;
        rejected: number;
        verified: number;
    };
    rules: ReturnType<typeof import("./features/groups/rules.js").validate>;
    ignoredRoles: number;
    conflicts: number;
    speakers: number;
    names: number;
}>;
export declare const syncJoinRequests: (input: import("./features/groups/rules.js").Group) => Promise<{
    total: number;
    inserted: number;
}>;
export type { Push } from './features/contacts/social.js';
export type { RequestQuery, RequestDecision, SocialRequest } from './features/contacts/social-requests.js';
export declare const listSocialRequests: (input: import("./features/contacts/social-requests.js").RequestQuery) => Promise<{
    total: number;
    items: import("./features/contacts/social-requests.js").SocialRequest[];
}>;
export declare const decideSocialRequest: (input: import("./features/contacts/social-requests.js").RequestDecision) => Promise<{
    id: string;
    state: "accepted" | "rejected";
}>;
export declare const getSocialCapabilities: (input: import("./infrastructure/storage.js").Account) => Promise<{
    features: string[];
    friendKind: string;
    groupKind: string;
    partial: boolean;
    online: boolean;
    routingBlocked: boolean;
    platform: string;
    botId: string;
}>;
export declare const syncContacts: (input: import("./infrastructure/storage.js").Account & {
    kind: import("./infrastructure/platform.js").Directory;
    groupId?: string;
}) => Promise<{
    total: number;
    updatedAt: number;
    partial: boolean;
}>;
export declare const listPushChannels: (input: import("./infrastructure/storage.js").Account & {
    guildId: string;
}) => Promise<{
    partial: boolean;
    items: {
        id: string;
        name: string;
    }[];
}>;
export declare const pushMessage: (input: import("./features/contacts/social.js").Push) => Promise<{
    requestId: string;
    state: string;
}>;
export declare const getPushReceipt: (input: import("./infrastructure/storage.js").Account & {
    requestId: string;
}) => Promise<{
    requestId: string;
    state: string;
}>;
import type { PushInput, PushRecord, PushChange, PushQuery, PushList } from './features/contacts/push.js';
export type { PushInput, PushRecord, PushChange, PushQuery, PushList };
export type { ReplyBlock } from 'alemonjs/panel';
export type { PushFormats } from 'alemonjs';
export declare const getPushCapabilities: (input: Pick<PushInput, "platform" | "botId"> & {
    scope: import("alemonjs").SocialDestination["scope"];
}) => Promise<{
    readonly platform: string;
    readonly botId: string;
    readonly scope: "channel" | "direct" | "group" | "user";
    readonly supported: boolean;
    readonly types: string[];
    readonly image: "https" | "link" | "native" | "none";
    readonly audio: "https" | "link" | "native" | "none";
    readonly video: "https" | "link" | "native" | "none";
    readonly attachment: "https" | "link" | "native" | "none";
    readonly buttons: "both" | "command" | "none";
    readonly placement: "inline" | "markdown" | "separate" | "text";
    readonly maxButtons: number;
    readonly maxRows: number;
    readonly maxColumns: number;
    readonly callbackBytes: number;
    readonly maxImages: number;
    readonly maxParts: number;
    readonly markdown: "converted" | "rich";
    readonly inlineButtons: boolean;
    readonly mixed: "adapter" | "separate";
}>;
import type { DirectoryInput, DirectoryQuery, DirectoryPreview, DirectoryReceipt } from './features/contacts/push.js';
export type { DirectoryInput, DirectoryQuery, DirectoryPreview, DirectoryReceipt };
export declare const previewDirectoryPush: (input: DirectoryQuery) => Promise<DirectoryPreview>;
export declare const createDirectoryPush: (input: DirectoryInput) => Promise<DirectoryReceipt>;
export declare const createPush: (input: PushInput) => Promise<PushRecord>;
export declare const getPush: (input: PushQuery) => Promise<PushRecord>;
export declare const listPushes: (input?: PushList) => Promise<{
    items: PushRecord[];
    total: number;
}>;
export declare const retryPush: (input: PushChange) => Promise<PushRecord>;
export declare const cancelPush: (input: PushChange) => Promise<PushRecord>;
import type { ListScope, ContactLists, ListChange, PushRate, RateChange } from './features/contacts/audience.js';
export type { ListScope, ContactList, ContactLists, ListChange, AudienceFilter, PushRate, RateChange } from './features/contacts/audience.js';
import type { PolicyChange, SyncControl, SyncAlert } from './features/contacts/policy.js';
export type { ContactSyncPolicy, PolicyChange, SyncControl, SyncStatus, SyncAlert, PolicyLayer, SyncPolicy, ConflictPolicy } from './features/contacts/policy.js';
import type { SyncNotifications, NotificationChange, NotificationRecord, NotificationQuery, TestNotification, RetryNotification } from './features/contacts/notifications.js';
export type { SyncNotifications, NotificationChange, AlertTarget, NotificationRecord, NotificationAttempt, NotificationQuery, TestNotification, RetryNotification, AlertBackup, NotificationEndpoint } from './features/contacts/notifications.js';
import type { NotificationFilter, NotificationPage, NotificationBatch, NotificationRetention, NotificationExport } from './features/contacts/notification-history.js';
export type { NotificationFilter, NotificationPage, NotificationResults, NotificationBatch, NotificationRetention, NotificationExport } from './features/contacts/notification-history.js';
import { type ReportTable } from './features/contacts/sheets.js';
import type { NotificationReportQuery } from './features/contacts/notification-report.js';
export type { NotificationReportQuery, NotificationStatistics } from './features/contacts/notification-report.js';
export type { NotificationPeriod } from './features/contacts/notification-statistics.js';
import type { ReportSchedule, ScheduleQuery, ScheduleChange, ReportList, ReportRun, ReportRetention, ReportRetentionChange, ReportArchiveQuery, ReportArchive, ReportQuery, ReportRetry } from './features/contacts/report-schedule.js';
export type { ReportSchedule, ScheduleQuery, ScheduleChange, ReportList, ReportRun, ReportRetention, ReportRetentionChange, ReportArchiveQuery, ReportArchive, ReportQuery, ReportRetry, ReportSection } from './features/contacts/report-schedule.js';
export declare const getContactSyncReportRetention: (q: ScheduleQuery) => Promise<ReportRetention>;
export declare const setContactSyncReportRetention: (q: ReportRetentionChange) => Promise<ReportRetention>;
export declare const exportContactSyncReportArchive: (q: ReportArchiveQuery) => Promise<ReportArchive>;
export declare const cleanContactSyncReports: (q: ScheduleQuery & {
    revision: number;
    confirm: boolean;
}) => Promise<{
    deleted: number;
}>;
export declare const getContactSyncReportSchedule: (q: ScheduleQuery) => Promise<ReportSchedule>;
export declare const setContactSyncReportSchedule: (q: ScheduleChange) => Promise<ReportSchedule>;
export declare const listContactSyncReports: (q: ReportList) => Promise<{
    items: ReportRun[];
    total: number;
}>;
export declare const getContactSyncReport: (q: ReportQuery) => Promise<ReportRun & {
    tables: ReportTable[];
}>;
export declare const retryContactSyncReport: (q: ReportRetry) => Promise<ReportRun>;
export declare const exportContactSyncNotificationReport: (q: NotificationReportQuery) => Promise<Uint8Array<any>>;
export declare const getContactSyncNotificationStats: (q: NotificationFilter) => Promise<{
    period: import("./features/contacts/notification-statistics.js").NotificationPeriod;
    timeZone: string;
    sparse: boolean;
    trend: {
        successRate: number | null;
        notifications: number;
        switches: number;
        retries: number;
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
        start: string;
    }[];
    failureReasons: {
        reason: string;
        count: number;
        share: number;
    }[];
    platforms: ({
        primary: number;
        backup: number;
        switches: number;
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
    } & {
        platform: string;
    } & {
        successRate: number | null;
    })[];
    senders: ({
        primary: number;
        backup: number;
        switches: number;
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
    } & {
        platform: string;
        botId: string;
    } & {
        successRate: number | null;
    })[];
    routes: ({
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
    } & {
        from: ReturnType<(a: import("./features/contacts/notifications.js").NotificationAttempt) => {
            platform: string;
            botId: string;
            role: number;
        }>;
        to: ReturnType<(a: import("./features/contacts/notifications.js").NotificationAttempt) => {
            platform: string;
            botId: string;
            role: number;
        }>;
    } & {
        successRate: number | null;
    })[];
    switchedNotifications: number;
    rescued: number;
    primary: {
        successRate: number | null;
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
    };
    backup: {
        successRate: number | null;
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
    };
    delivery: {
        successRate: number | null;
        notifications: number;
        switches: number;
        retries: number;
        attempts: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        cancelled: number;
        pending: number;
    };
    successRate: number | null;
    total: number;
    confirmed: number;
    failed: number;
    unconfirmed: number;
    pending: number;
    cancelled: number;
    switches: number;
    retries: number;
    attempts: number;
}>;
export declare const exportContactSyncNotifications: (q: NotificationExport) => Promise<{
    content: string;
    count: number;
    next?: NotificationExport["cursor"];
}>;
export declare const retryContactSyncNotifications: (q: NotificationBatch) => Promise<{
    id: string;
    retryId?: string;
    reason?: string;
}[]>;
export declare const getContactSyncNotificationRetention: (q: ListScope) => Promise<{
    days: number;
    revision: number;
}>;
export declare const setContactSyncNotificationRetention: (q: NotificationRetention) => Promise<{
    days: number;
    revision: number;
}>;
export declare const listContactSyncNotifications: (q: NotificationPage) => Promise<{
    total: number;
    items: NotificationRecord[];
    statistics: {
        period: import("./features/contacts/notification-statistics.js").NotificationPeriod;
        timeZone: string;
        sparse: boolean;
        trend: {
            successRate: number | null;
            notifications: number;
            switches: number;
            retries: number;
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
            start: string;
        }[];
        failureReasons: {
            reason: string;
            count: number;
            share: number;
        }[];
        platforms: ({
            primary: number;
            backup: number;
            switches: number;
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
        } & {
            platform: string;
        } & {
            successRate: number | null;
        })[];
        senders: ({
            primary: number;
            backup: number;
            switches: number;
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
        } & {
            platform: string;
            botId: string;
        } & {
            successRate: number | null;
        })[];
        routes: ({
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
        } & {
            from: ReturnType<(a: import("./features/contacts/notifications.js").NotificationAttempt) => {
                platform: string;
                botId: string;
                role: number;
            }>;
            to: ReturnType<(a: import("./features/contacts/notifications.js").NotificationAttempt) => {
                platform: string;
                botId: string;
                role: number;
            }>;
        } & {
            successRate: number | null;
        })[];
        switchedNotifications: number;
        rescued: number;
        primary: {
            successRate: number | null;
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
        };
        backup: {
            successRate: number | null;
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
        };
        delivery: {
            successRate: number | null;
            notifications: number;
            switches: number;
            retries: number;
            attempts: number;
            confirmed: number;
            failed: number;
            unconfirmed: number;
            cancelled: number;
            pending: number;
        };
        successRate: number | null;
        total: number;
        confirmed: number;
        failed: number;
        unconfirmed: number;
        pending: number;
        cancelled: number;
        switches: number;
        retries: number;
        attempts: number;
    };
}>;
export declare const getContactSyncNotification: (q: NotificationQuery) => Promise<NotificationRecord>;
export declare const testContactSyncNotification: (q: TestNotification) => Promise<NotificationRecord>;
export declare const retryContactSyncNotification: (q: RetryNotification) => Promise<NotificationRecord>;
export declare const listContactSyncSenders: (q: ListScope) => Promise<{
    platform: string;
    capabilities: {
        user: boolean;
        direct: boolean;
        group: boolean;
        channel: boolean;
    };
    bots: {
        botId: string;
        state: string;
    }[];
}[]>;
export declare const getContactSyncNotifications: (q: ListScope) => Promise<{
    settings: SyncNotifications;
    capabilities: {
        user: boolean;
        direct: boolean;
        group: boolean;
        channel: boolean;
    };
}>;
export declare const setContactSyncNotifications: (q: NotificationChange) => Promise<SyncNotifications>;
export declare const getContactSyncPolicy: (q: ListScope) => Promise<{
    revision: number;
    defaults: import("./features/contacts/policy.js").SyncPolicy;
    overrides: {
        layer: "platform" | "kind" | "bot" | "global" | "platformKind" | "botKind";
        values: Partial<import("./features/contacts/policy.js").SyncPolicy>;
    }[];
    effective: {
        channelMode?: "auto" | "always" | "off";
        enabled: boolean;
        intervalSeconds: number;
        name: import("./features/contacts/policy.js").ConflictPolicy;
        note: import("./features/contacts/policy.js").ConflictPolicy;
        retentionDays: number;
        retries: number;
        retrySeconds: number;
        alertAfter: number;
    };
}>;
export declare const setContactSyncPolicy: (q: PolicyChange) => Promise<{
    revision: number;
    defaults: import("./features/contacts/policy.js").SyncPolicy;
    overrides: {
        layer: "platform" | "kind" | "bot" | "global" | "platformKind" | "botKind";
        values: Partial<import("./features/contacts/policy.js").SyncPolicy>;
    }[];
    effective: {
        channelMode?: "auto" | "always" | "off";
        enabled: boolean;
        intervalSeconds: number;
        name: import("./features/contacts/policy.js").ConflictPolicy;
        note: import("./features/contacts/policy.js").ConflictPolicy;
        retentionDays: number;
        retries: number;
        retrySeconds: number;
        alertAfter: number;
    };
}>;
export declare const getContactSyncStatus: (q: ListScope) => Promise<{
    enabled: boolean;
    channelWaiting: boolean;
    cooling: boolean;
    retrying: boolean;
    nextAt: number | undefined;
    alert: boolean;
    lastAttemptAt?: number;
    lastSuccessAt?: number;
    lastFailureAt?: number;
    lastError?: string;
    failures: number;
    attempt: number;
    acknowledgedAt?: number;
    recoveredAt?: number;
    requestedAt?: number;
    alertedAt?: number;
    incidentAt?: number;
} & {
    supported: boolean;
}>;
export declare const retryContactSync: (q: SyncControl) => Promise<{
    enabled: boolean;
    channelWaiting: boolean;
    cooling: boolean;
    retrying: boolean;
    nextAt: number | undefined;
    alert: boolean;
    lastAttemptAt?: number;
    lastSuccessAt?: number;
    lastFailureAt?: number;
    lastError?: string;
    failures: number;
    attempt: number;
    acknowledgedAt?: number;
    recoveredAt?: number;
    requestedAt?: number;
    alertedAt?: number;
    incidentAt?: number;
}>;
export declare const acknowledgeContactSyncAlert: (q: SyncControl) => Promise<{
    enabled: boolean;
    channelWaiting: boolean;
    cooling: boolean;
    retrying: boolean;
    nextAt: number | undefined;
    alert: boolean;
    lastAttemptAt?: number;
    lastSuccessAt?: number;
    lastFailureAt?: number;
    lastError?: string;
    failures: number;
    attempt: number;
    acknowledgedAt?: number;
    recoveredAt?: number;
    requestedAt?: number;
    alertedAt?: number;
    incidentAt?: number;
}>;
export declare const listContactSyncAlerts: () => Promise<SyncAlert[]>;
export declare const listContactLists: (input: ListScope) => Promise<ContactLists>;
export declare const changeContactList: (input: ListChange) => Promise<ContactLists>;
export declare const getPushRate: (input: Pick<ListScope, "platform" | "botId">) => Promise<PushRate>;
export declare const setPushRate: (input: RateChange) => Promise<PushRate>;
import type { ContactBatch, ContactImport, ManualBook, ManualRemoval } from './features/contacts/manual.js';
export type { ContactBatch, ContactPreview, ContactChoice, ContactImport, ManualBook, ManualRemoval } from './features/contacts/manual.js';
export declare const previewContactIds: (input: ContactBatch) => Promise<{
    rows: {
        id: string;
        allowed: ("friends" | "groups")[];
        source: string;
        matched: ("friends" | "groups") | undefined;
        kind: ("friends" | "groups") | undefined;
        name: string | undefined;
    }[];
    duplicates: number;
    digest: string;
}>;
export declare const importContactIds: (input: ContactImport) => Promise<ManualBook>;
import type { ContactConflictQuery, ContactProfileQuery, ContactProfileChange } from './features/contacts/profile.js';
export type { ContactConflictQuery, ContactConflicts, ContactProfile, ContactProfileQuery, ContactProfileChange } from './features/contacts/profile.js';
export type { ContactField, FieldOwners, SavedContact } from './features/contacts/manual.js';
import type { ContactResolution } from './features/contacts/profile.js';
import type { SyncRecord, SyncDetail, SyncHistoryQuery, SyncRecordQuery, SyncUndo } from './features/contacts/sync-log.js';
export type { ContactResolution } from './features/contacts/profile.js';
export type { SyncRecord, SyncDetail, SyncHistoryQuery, SyncRecordQuery, SyncUndo, SyncSource, FieldDecisions } from './features/contacts/sync-log.js';
export declare const resolveContactConflicts: (input: ContactResolution) => Promise<SyncRecord>;
export declare const listContactSyncRecords: (input: SyncHistoryQuery) => Promise<{
    items: SyncRecord[];
    total: number;
}>;
export declare const getContactSyncDetails: (input: SyncRecordQuery) => Promise<{
    record: SyncRecord;
    items: SyncDetail[];
}>;
export declare const undoContactSync: (input: SyncUndo) => Promise<SyncRecord>;
export declare const listContactConflicts: (input: ContactConflictQuery) => Promise<{
    items: {
        id: string;
        name: string;
        note: string;
        synced: import("./infrastructure/storage.js").Contact;
        fields: ReturnType<typeof import("./features/contacts/manual.js").owners>;
        conflicts: ReturnType<typeof import("./features/contacts/decisions.js").differences>;
    }[];
    total: number;
    names: number;
    notes: number;
    offset: number;
    limit: number;
    updatedAt: number;
    digest: string;
}>;
export declare const getContactProfile: (input: ContactProfileQuery) => Promise<{
    kind: "friends" | "groups";
    id: string;
    name: string;
    note: string;
    synced: {
        id: string;
        name: string;
        note: string;
    } | undefined;
    fields: Partial<Record<import("./features/contacts/manual.js").ContactField, "manual" | "import">>;
    conflicts: ("name" | "note")[];
    origin: "manual" | "import" | "platform" | "profile";
    lists: {
        id: string;
        type: "group" | "tag";
        name: string;
        selected: boolean;
    }[];
    digest: string;
    platform: string;
    botId: string;
}>;
export declare const updateContactProfile: (input: ContactProfileChange) => Promise<{
    kind: "friends" | "groups";
    id: string;
    name: string;
    note: string;
    synced: {
        id: string;
        name: string;
        note: string;
    } | undefined;
    fields: Partial<Record<import("./features/contacts/manual.js").ContactField, "manual" | "import">>;
    conflicts: ("name" | "note")[];
    origin: "manual" | "import" | "platform" | "profile";
    lists: {
        id: string;
        type: "group" | "tag";
        name: string;
        selected: boolean;
    }[];
    digest: string;
    platform: string;
    botId: string;
}>;
export declare const listManualContacts: (input: Pick<ContactBatch, "platform" | "botId">) => Promise<ManualBook>;
export declare const removeManualContacts: (input: ManualRemoval) => Promise<ManualBook>;
import type { ContactBundle, ContactTransfer, ContactCommit } from './features/contacts/transfer.js';
export type { ContactBundle, ContactTransfer, ContactCommit, ContactTransferPreview } from './features/contacts/transfer.js';
export declare const exportContactBundle: (input: ListScope) => Promise<ContactBundle>;
export declare const previewContactImport: (input: ContactTransfer) => Promise<{
    digest: string;
    skippedIndexes: number[];
    failed: number;
    added: number;
    existing: number;
    conflicts: number;
    protectedFields: number;
    conflictSamples: {
        id: string;
        field: "name" | "note";
        current: string;
        incoming: string;
        decision: "manual" | "keep" | "file";
    }[];
    created: number;
    links: number;
    dormant: number;
}>;
export declare const importContactBundle: (input: ContactCommit) => Promise<{
    digest: string;
    skippedIndexes: number[];
    failed: number;
    added: number;
    existing: number;
    conflicts: number;
    protectedFields: number;
    conflictSamples: {
        id: string;
        field: "name" | "note";
        current: string;
        incoming: string;
        decision: "manual" | "keep" | "file";
    }[];
    created: number;
    links: number;
    dormant: number;
} & {
    importId: string;
}>;
export { readContactTable, mapContactTable, writeContactTable } from './features/contacts/sheets.js';
export type { ContactTable, ContactMapping, TableReadOptions, TableMapOptions, TableWriteOptions } from './features/contacts/sheets.js';
import { type TableWriteOptions } from './features/contacts/sheets.js';
export declare const exportContactTable: (input: ListScope, options: TableWriteOptions) => Promise<Uint8Array<ArrayBufferLike>>;
import type { ContactTemplates, TemplateChange } from './features/contacts/migrations.js';
import type { ContactImportRecord, ImportQuery, ImportHistory, FailureReport, UndoImport } from './features/contacts/import-log.js';
import { type FailureExportMode, type ContactIssue } from './features/contacts/sheets.js';
export type { ContactTemplates, ContactTemplate, TemplateChange } from './features/contacts/migrations.js';
export type { ContactImportRecord, ImportQuery, ImportHistory, FailureReport, UndoImport, ImportInfo } from './features/contacts/import-log.js';
export type { MappingPreset, ContactIssue, FailureExportMode } from './features/contacts/sheets.js';
export { createMappingPreset, applyMappingPreset, inspectContactTable, writeContactFailures, contactIssueCode, contactCorrectionDraft } from './features/contacts/sheets.js';
export declare const listContactTemplates: (input: ListScope) => Promise<ContactTemplates>;
export declare const changeContactTemplate: (input: TemplateChange) => Promise<ContactTemplates>;
export declare const listContactImports: (input: ImportHistory) => Promise<{
    items: ContactImportRecord[];
    total: number;
}>;
export declare const getContactFailures: (input: ImportQuery) => Promise<ContactIssue[]>;
export declare const reportContactFailures: (input: FailureReport) => Promise<ContactImportRecord>;
export declare const exportContactFailures: (input: ImportQuery, format?: TableWriteOptions["format"], mode?: FailureExportMode) => Promise<Uint8Array<ArrayBufferLike>>;
export declare const undoContactImport: (input: UndoImport) => Promise<ContactImportRecord>;
export type { ContactInspection } from './features/contacts/transfer.js';
export declare const inspectContactImport: (input: ContactTransfer) => Promise<import("./features/contacts/transfer.js").ContactInspection>;
import type { ContactJob, ContactJobInput, ContactJobCancel } from './features/contacts/import-jobs.js';
export type { ContactJob, ContactJobInput, ContactJobCancel } from './features/contacts/import-jobs.js';
export declare const createContactImportJob: (input: ContactJobInput) => Promise<ContactJob>;
export declare const listContactImportJobs: (input: ImportHistory) => Promise<{
    total: number;
    items: ContactJob[];
}>;
export declare const getContactImportJob: (input: ImportQuery) => Promise<ContactJob>;
export declare const cancelContactImportJob: (input: ContactJobCancel) => Promise<ContactJob>;
import type { ContactJobRetry } from './features/contacts/import-jobs.js';
import type { CorrectionQuery, CorrectionCommit } from './features/contacts/migrations.js';
export type { ContactJobRetry } from './features/contacts/import-jobs.js';
export type { ContactCorrection, CorrectionQuery, CorrectionCommit } from './features/contacts/migrations.js';
export declare const pauseContactImportJob: (input: ImportQuery) => Promise<ContactJob>;
export declare const resumeContactImportJob: (input: ImportQuery) => Promise<ContactJob>;
export declare const previewContactJobRetry: (input: ImportQuery) => Promise<{
    digest: string;
    skippedIndexes: number[];
    failed: number;
    added: number;
    existing: number;
    conflicts: number;
    protectedFields: number;
    conflictSamples: {
        id: string;
        field: "name" | "note";
        current: string;
        incoming: string;
        decision: "manual" | "keep" | "file";
    }[];
    created: number;
    links: number;
    dormant: number;
} & {
    overwrite: boolean;
}>;
export declare const retryContactImportJob: (input: ContactJobRetry) => Promise<ContactJob>;
export declare const previewContactCorrections: (input: CorrectionQuery) => Promise<{
    digest: string;
    skippedIndexes: number[];
    failed: number;
    added: number;
    existing: number;
    conflicts: number;
    protectedFields: number;
    conflictSamples: {
        id: string;
        field: "name" | "note";
        current: string;
        incoming: string;
        decision: "manual" | "keep" | "file";
    }[];
    created: number;
    links: number;
    dormant: number;
}>;
export declare const importContactCorrections: (input: CorrectionCommit) => Promise<{
    digest: string;
    skippedIndexes: number[];
    failed: number;
    added: number;
    existing: number;
    conflicts: number;
    protectedFields: number;
    conflictSamples: {
        id: string;
        field: "name" | "note";
        current: string;
        incoming: string;
        decision: "manual" | "keep" | "file";
    }[];
    created: number;
    links: number;
    dormant: number;
} & {
    importId: string;
}>;
import type { MessageQuery, messageStats } from './features/statistics/messages.js';
export type { MessageQuery };
export type MessageStatistics = Awaited<ReturnType<typeof messageStats>>;
export declare function listStatisticsAccounts(): Promise<Array<{
    platform: string;
    botId: string;
}>>;
export declare function getMessageStatistics(input: MessageQuery): Promise<MessageStatistics>;
import type { HistoryQuery, workflowHistory } from './features/workflows/history.js';
export type { HistoryQuery };
export type WorkflowHistory = Awaited<ReturnType<typeof workflowHistory>>;
export declare function getWorkflowHistory(input: HistoryQuery): Promise<WorkflowHistory>;
import type { CatalogQuery, consoleCatalog } from './features/catalog.js';
export type { CatalogItem, CatalogQuery } from './features/catalog.js';
export type ConsoleCatalog = ReturnType<typeof consoleCatalog>;
export declare function listConsoleCatalog(input: CatalogQuery): Promise<ConsoleCatalog>;
export type { RobotStatus } from './features/runtime-status.js';
export declare function getRobotStatus(): Promise<import('./features/runtime-status.js').RobotStatus>;
export type { InteractionQuery, Period as InteractionPeriod } from './features/groups/interaction.js';
export type { InteractionCardQuery } from './features/groups/interaction-chat.js';
export declare const getGroupInteraction: (input: import("./features/groups/interaction.js").InteractionQuery) => Promise<{
    period: import("./features/groups/interaction.js").Period;
    from: number;
    until: number;
    zone: number;
    page: number;
    size: number;
    total: number;
    items: {
        rank: number;
        name: string;
        messages: number;
    }[];
    messages: number;
    active: number;
    days: {
        date: number;
        messages: number;
        mine: number;
    }[];
    hourly: number[];
    mineHourly: number[];
    mine: number;
    rank: number;
    hidden: boolean;
}>;
export declare const getInteractionCard: (input: import("./features/groups/interaction-chat.js").InteractionCardQuery) => Promise<import("./features/groups/cards.js").Card>;
export declare function renderInteractionCard(input: Parameters<typeof getInteractionCard>[0]): Promise<Buffer<ArrayBufferLike>>;
export type { ReportQuery as GroupReportQuery } from './features/groups/reports.js';
export type { ReportKind as GroupReportKind, ReportPlan as GroupReportPlan } from './features/groups/report-settings.js';
export declare const getGroupReport: (input: import("./features/groups/reports.js").ReportQuery) => Promise<{
    zone: number;
    revision: number;
    card: import("./features/groups/cards.js").Card;
    from: number;
    until: number;
    kind: "daily" | "weekly" | "monthly";
}>;
export declare const sendGroupReport: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    kind: import("./features/groups/report-settings.js").ReportKind;
} & {
    revision: number;
    confirm: boolean;
}) => Promise<import("./features/groups/report-history.js").ReportRun>;
export declare function renderGroupReport(input: Parameters<typeof getGroupReport>[0]): Promise<Buffer<ArrayBufferLike>>;
export type { ReportRun as GroupReportRun, ReportHistoryQuery as GroupReportHistoryQuery } from './features/groups/report-history.js';
export declare const listGroupReportRuns: (input: import("./features/groups/report-history.js").ReportHistoryQuery) => Promise<{
    total: number;
    items: {
        retryable: boolean;
        id: string;
        kind: import("./features/groups/report-settings.js").ReportKind;
        started: number;
        state: typeof import("./features/groups/report-history.js").states[number];
        source: "scheduled" | "manual" | "test" | "retry" | "resend" | "legacy";
        from: number;
        until: number;
        zone: number;
        channelId: string;
        revision: number;
        mode: string;
        reason: string;
        parent: string;
        test: boolean;
        finished: number;
    }[];
}>;
export declare const testGroupReport: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    kind: import("./features/groups/report-settings.js").ReportKind;
} & {
    revision: number;
    confirm: boolean;
}) => Promise<import("./features/groups/report-history.js").ReportRun>;
export declare const retryGroupReport: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    revision: number;
    confirm: boolean;
} & {
    id: string;
}) => Promise<import("./features/groups/report-history.js").ReportRun>;
export declare const resendGroupReport: (input: import("./infrastructure/storage.js").Account & {
    groupId: string;
} & {
    kind: import("./features/groups/report-settings.js").ReportKind;
} & {
    revision: number;
    confirm: boolean;
} & {
    date: string;
}) => Promise<import("./features/groups/report-history.js").ReportRun>;
export type { ActivityQuery as GroupActivityQuery, ProfileQuery as GroupMemberProfileQuery } from './features/groups/activity.js';
export declare const getGroupInteractionMenu: (input: import("./features/groups/rules.js").Group) => Promise<import("./features/groups/cards.js").Card>;
export declare const getGroupActivityRanking: (input: import("./features/groups/activity.js").ActivityQuery) => Promise<{
    period: import("./features/groups/interaction.js").Period;
    zone: number;
    from: number;
    until: number;
    page: number;
    size: number;
    total: number;
    items: {
        rank: number;
        name: string;
        activeDays: number;
        activeHours: number;
        messages: number;
    }[];
}>;
export declare const getGroupMemberProfile: (input: import("./features/groups/activity.js").ProfileQuery) => Promise<{
    period: import("./features/groups/interaction.js").Period;
    from: number;
    until: number;
    zone: number;
    name: string;
    hidden: boolean;
    messages: number;
    rank: number;
    activeDays: number;
    longestStreak: number;
    peakHour: number;
    peakMessages: number;
    hourly: number[];
    days: {
        date: number;
        messages: number;
    }[];
}>;
export type { AnnualQuery as GroupAnnualQuery } from './features/groups/annual.js';
export declare const getGroupAnnualReport: (input: import("./features/groups/annual.js").AnnualQuery) => Promise<{
    year: number;
    currentYear: number;
    zone: number;
    personal: boolean;
    messages: number;
    activeMembers: number;
    activeDays: number;
    longestStreak: number;
    firstDate: string;
    lastDate: string;
    peakDate: string;
    peakMessages: number;
    peakHour: number;
    monthly: number[];
    hourly: number[];
}>;
export declare const getGroupAnnualCard: (input: import("./features/groups/annual.js").AnnualQuery) => Promise<import("./features/groups/cards.js").Card>;
export declare function renderGroupAnnualCard(input: Parameters<typeof getGroupAnnualCard>[0]): Promise<Buffer<ArrayBufferLike>>;
