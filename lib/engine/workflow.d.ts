import type { Workflow, FlowSample, FlowReport } from './types.js';
export type FinishedFlow = FlowReport & {
    executionId: string;
};
type Observer = (record: FinishedFlow) => void | Promise<void>;
/** Observe completed real runs without payloads, rendered output or action arguments. */
export declare function onWorkflowFinished(observer: Observer): () => void;
export declare function cancelPending(): void;
export declare function recentFlows(): FlowReport[];
export declare function runHook(w: Workflow, body: unknown): void;
export declare function previewFlow(input: {
    flow: Workflow;
    sample: FlowSample;
    examples?: Record<string, string>;
}): Promise<FlowReport>;
export declare function timerPanel(input: any, write: boolean, authorize: () => string): Promise<{
    more: boolean;
    rows: {
        items: {
            step: number;
            bubble: number;
            kind: string;
            state: string;
            total: number;
            code: number | null;
            updated: number;
        }[];
        preview: {
            pending: number[];
            messages: number;
            estimated: boolean;
            skipped: number;
        } | undefined;
        eligible: boolean;
        changed: boolean;
        destination: string;
        id: string;
        job: string;
        minute: number;
        attempt: number;
        status: string;
        issued: number;
        confirmed: number;
        calls: number;
        updated: number;
        reviewed: number | null;
    }[];
} | {
    accepted: boolean;
}>;
export declare function tickFlows(date?: Date): Promise<void>;
export declare function stopFlows(): void;
export declare function startFlows(): void;
export {};
