import { type NoticeRef } from './notifications.js';
import { type SocialDestination } from 'alemonjs';
import { type ReplyBlock } from 'alemonjs/panel';
import { type Account } from '../../infrastructure/storage.js';
import { type AudienceFilter } from './audience.js';
export type PushPlan = {
    name: string;
    days: number;
    times: number;
};
export type PushInput = Account & {
    replyKey?: string;
    plan?: PushPlan;
    requestId: string;
    targets: SocialDestination[];
    blocks: ReplyBlock[];
    scheduleAt?: number;
    maxRetries?: number;
    confirm: boolean;
};
export type PushQuery = Account & {
    requestId: string;
};
export type PushChange = PushQuery & {
    revision: number;
    index?: number;
    confirm: boolean;
    acceptDuplicateRisk?: boolean;
};
export type PushList = Partial<Account> & {
    offset?: number;
    limit?: number;
};
type State = 'waiting' | 'sending' | 'confirmed' | 'failed' | 'unconfirmed' | 'cancelled';
type Delivery = {
    target: SocialDestination;
    state: State;
    inFlight?: boolean;
    waitingForBot?: boolean;
    attempts: number;
    automatic: number;
    confirmed: number;
    total: number;
    nextAt: number;
    error: string;
    history: {
        at: number;
        state: State;
        detail: string;
    }[];
};
type Job = Account & {
    replyKey?: string;
    replyId?: string;
    source?: 'chat';
    paused?: boolean;
    controlVersion?: number;
    recoveredAt?: number;
    plan?: PushPlan & {
        root: string;
        occurrence: number;
    };
    notice?: NoticeRef;
    requestId: string;
    app?: string;
    createdAt: number;
    scheduleAt: number;
    maxRetries: number;
    types: string[];
    audience?: {
        kind: DirectoryQuery['kind'];
        labels: string[];
        excluded: number;
        tagMode: 'all' | 'any';
        batch: number;
        batches: number;
    };
    blocks?: ReplyBlock[];
    savedMessage?: ReplyBlock[];
    revision: number;
    items: Delivery[];
};
export type PushRecord = Omit<Job, 'blocks' | 'savedMessage'> & {
    state: string;
};
type Method = 'listContactTemplates' | 'changeContactTemplate' | 'listContactImports' | 'pauseContactImportJob' | 'resumeContactImportJob' | 'previewContactJobRetry' | 'retryContactImportJob' | 'previewContactCorrections' | 'importContactCorrections' | 'createContactImportJob' | 'listContactImportJobs' | 'getContactImportJob' | 'cancelContactImportJob' | 'getContactFailures' | 'reportContactFailures' | 'undoContactImport' | 'exportContactBundle' | 'inspectContactImport' | 'previewContactImport' | 'importContactBundle' | 'previewContactIds' | 'importContactIds' | 'exportContactSyncNotificationReport' | 'getContactSyncReportRetention' | 'setContactSyncReportRetention' | 'exportContactSyncReportArchive' | 'cleanContactSyncReports' | 'getContactSyncReportSchedule' | 'setContactSyncReportSchedule' | 'listContactSyncReports' | 'getContactSyncReport' | 'retryContactSyncReport' | 'getContactSyncNotificationStats' | 'exportContactSyncNotifications' | 'retryContactSyncNotifications' | 'getContactSyncNotificationRetention' | 'setContactSyncNotificationRetention' | 'listContactSyncNotifications' | 'getContactSyncNotification' | 'testContactSyncNotification' | 'retryContactSyncNotification' | 'listContactSyncSenders' | 'getContactSyncNotifications' | 'setContactSyncNotifications' | 'getContactSyncPolicy' | 'setContactSyncPolicy' | 'getContactSyncStatus' | 'retryContactSync' | 'acknowledgeContactSyncAlert' | 'listContactSyncAlerts' | 'resolveContactConflicts' | 'listContactSyncRecords' | 'getContactSyncDetails' | 'undoContactSync' | 'listContactConflicts' | 'getContactProfile' | 'updateContactProfile' | 'listManualContacts' | 'removeManualContacts' | 'listContactLists' | 'changeContactList' | 'getPushRate' | 'setPushRate' | 'previewDirectoryPush' | 'createDirectoryPush' | 'getPushCapabilities' | 'createPush' | 'getPush' | 'deletePushHistory' | 'listPushes' | 'retryPush' | 'cancelPush';
export declare const delivery: {
    online(j: Job, refresh?: boolean, strict?: boolean): Promise<boolean>;
    interpret(j: Account & {
        replyId?: string;
    }, target: SocialDestination, receipt: {
        code: number;
    }, started: number): boolean;
    prepare(j: Job, target: SocialDestination): Promise<(() => Promise<boolean>)[]>;
};
type Options = Omit<PushInput, 'targets'>;
export type DirectoryQuery = Account & AudienceFilter & {
    kind: 'friends' | 'groups';
};
export type DirectoryInput = Options & DirectoryQuery & {
    snapshot: string;
    count: number;
    topic?: string;
};
export type DirectoryPreview = {
    filter: Required<AudienceFilter>;
    labels: string[];
    excluded: number;
    snapshot: string;
    count: number;
    partial: boolean;
    updatedAt: number;
    items: {
        id: string;
        name: string;
    }[];
};
export type DirectoryReceipt = {
    requestId: string;
    count: number;
    batchIds: string[];
    duplicate: boolean;
};
export declare function cancelSeries(input: PushChange, authorize: () => void): Promise<{
    stopped: number;
}>;
export declare function changeSeries(input: PushChange & {
    controlVersion?: number;
}, authorize: () => void, action: 'cancelSeries' | 'pausePush' | 'resumePush'): Promise<{
    stopped: number;
}>;
export type PushMail = PushRecord & {
    message?: ReplyBlock[];
    batches: PushRecord[];
    runs?: {
        id: string;
        number: number;
        state: string;
        due: number;
    }[];
};
export declare function mailPage(input: PushList & {
    after?: string;
    tasks?: boolean;
    category?: string;
    search?: string;
    selectedRun?: string;
}): Promise<{
    cursor?: string | undefined;
    reset?: boolean | undefined;
    total: number;
    items: {
        message: ReplyBlock[] | undefined;
        runs: {
            id: string;
            number: number;
            state: string;
            due: number;
        }[] | undefined;
        batches: PushRecord[];
        source?: "chat" | undefined;
        platform: string;
        botId: string;
        revision: number;
        createdAt: number;
        replyKey?: string | undefined;
        replyId?: string | undefined;
        paused?: boolean | undefined;
        controlVersion?: number | undefined;
        recoveredAt?: number | undefined;
        plan?: (PushPlan & {
            root: string;
            occurrence: number;
        }) | undefined;
        notice?: NoticeRef | undefined;
        requestId: string;
        app?: string | undefined;
        scheduleAt: number;
        maxRetries: number;
        types: string[];
        audience?: {
            kind: DirectoryQuery["kind"];
            labels: string[];
            excluded: number;
            tagMode: "all" | "any";
            batch: number;
            batches: number;
        } | undefined;
        items: Delivery[];
        state: string;
    }[];
}>;
export declare function pushPage(input: PushList, app?: string): Promise<{
    total: number;
    items: PushRecord[];
}>;
export declare function getPush(input: PushQuery, app?: string): Promise<PushRecord>;
export declare function controlChat(input: PushChange, destination: SocialDestination, retry: boolean, authorize: () => void): Promise<PushRecord>;
export declare function pushCall(method: Method, input: any, app?: string, authorize?: () => void, source?: 'chat'): Promise<PushRecord | import("./import-log.js").ContactImportRecord | import("./sheets.js").ContactIssue[] | import("./manual.js").ManualBook | import("./transfer.js").ContactBundle | import("./audience.js").ContactLists | {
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
} | import("./transfer.js").ContactInspection | {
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
} | import("./audience.js").PushRate | {
    revision: number;
    defaults: import("./policy.js").SyncPolicy;
    overrides: {
        layer: "platform" | "kind" | "bot" | "global" | "platformKind" | "botKind";
        values: Partial<import("./policy.js").SyncPolicy>;
    }[];
    effective: {
        channelMode?: "auto" | "always" | "off";
        enabled: boolean;
        intervalSeconds: number;
        name: import("./policy.js").ConflictPolicy;
        note: import("./policy.js").ConflictPolicy;
        retentionDays: number;
        retries: number;
        retrySeconds: number;
        alertAfter: number;
    };
} | {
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
} | import("./sync-log.js").SyncRecord | {
    total: number;
    items: import("./sync-log.js").SyncRecord[];
} | {
    record: import("./sync-log.js").SyncRecord;
    items: import("./sync-log.js").SyncDetail[];
} | import("./migrations.js").ContactTemplates | {
    total: number;
    items: import("./import-log.js").ContactImportRecord[];
} | import("./import-jobs.js").ContactJob | {
    total: number;
    items: import("./import-jobs.js").ContactJob[];
} | {
    days: number;
    revision: number;
} | import("./report-schedule.js").ReportArchive | {
    deleted: number;
} | import("./report-schedule.js").ReportSchedule | import("./report-schedule.js").ReportRun | {
    total: number;
    items: import("./report-schedule.js").ReportRun[];
} | import("./notifications.js").NotificationRecord | {
    period: import("./notification-statistics.js").NotificationPeriod;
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
        from: ReturnType<(a: import("./notifications.js").NotificationAttempt) => {
            platform: string;
            botId: string;
            role: number;
        }>;
        to: ReturnType<(a: import("./notifications.js").NotificationAttempt) => {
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
} | {
    total: number;
    items: import("./notifications.js").NotificationRecord[];
    statistics: {
        period: import("./notification-statistics.js").NotificationPeriod;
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
            from: ReturnType<(a: import("./notifications.js").NotificationAttempt) => {
                platform: string;
                botId: string;
                role: number;
            }>;
            to: ReturnType<(a: import("./notifications.js").NotificationAttempt) => {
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
} | {
    tables: import("./sheets.js").ReportTable[];
    total: number;
} | {
    content: string;
    count: number;
    next: {
        createdAt: number;
        id: string;
    } | undefined;
} | {
    id: string;
    retryId?: string;
    reason?: string;
}[] | {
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
}[] | {
    settings: import("./notifications.js").SyncNotifications;
    capabilities: {
        user: boolean;
        direct: boolean;
        group: boolean;
        channel: boolean;
    };
} | {
    revision: number;
    enabled: boolean;
    targets: import("./notifications.js").AlertTarget[];
    intervalSeconds: number;
    suppressDuplicates: boolean;
    notifyRecovery: boolean;
} | {
    items: {
        id: string;
        name: string;
        note: string;
        synced: import("../../infrastructure/storage.js").Contact;
        fields: ReturnType<typeof import("./manual.js").owners>;
        conflicts: ReturnType<typeof import("./decisions.js").differences>;
    }[];
    total: number;
    names: number;
    notes: number;
    offset: number;
    limit: number;
    updatedAt: number;
    digest: string;
} | {
    kind: "friends" | "groups";
    id: string;
    name: string;
    note: string;
    synced: {
        id: string;
        name: string;
        note: string;
    } | undefined;
    fields: Partial<Record<import("./manual.js").ContactField, "manual" | "import">>;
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
} | DirectoryPreview | DirectoryReceipt | {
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
} | {
    platform: string;
    botId: string;
}[] | {
    total: number;
    items: PushRecord[];
}>;
export declare function tickPushes(): Promise<void> | undefined;
export declare function tickNotifications(now?: number): Promise<void> | undefined;
export declare function tickReports(now?: number): Promise<void> | undefined;
export declare function startPushes(): Promise<void>;
export declare function stopPushes(): Promise<void>;
export declare const pushActions: {
    [k: string]: {
        description: string;
        effect: "read" | "write";
        inputSchema: {
            type: "object";
            properties: {
                json: {
                    type: "string";
                    maxLength: number;
                };
            };
            additionalProperties: false;
            required: string[];
        };
        outputSchema: {
            type: "string";
        };
        authorize: (_: unknown, c: {
            callerApp?: string;
        }) => boolean;
        handler: (input: unknown, c: {
            callerApp?: string;
        }) => Promise<string>;
    };
};
export {};
