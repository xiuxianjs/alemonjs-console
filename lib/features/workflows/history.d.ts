import * as panel from '../../engine/workflow.js';
export type HistoryQuery = ({
    flowId: string;
    all?: false;
} | {
    all: true;
    flowId?: never;
}) & {
    status?: 'success' | 'failed' | 'skipped';
    page?: number;
};
export declare function archiveFlow(r: panel.FinishedFlow): Promise<void>;
export declare function stopHistory(): void;
export declare function startHistory(): Promise<void>;
export declare function workflowHistory({ flowId, all, status, page }: HistoryQuery, ids?: string[]): Promise<{
    page: number;
    more: boolean;
    retentionDays: number;
    active: boolean;
    records: panel.FinishedFlow[];
}>;
