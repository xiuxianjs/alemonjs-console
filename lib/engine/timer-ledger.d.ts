import type { Workflow } from './types.js';
type Detail = {
    step: number;
    bubble: number;
    kind: string;
    state: string;
    total: number;
    code: number | null;
    updated: number;
};
declare function tracker(path: string, id: string, prior?: Detail[]): {
    id: string;
    step(n: number, kind: string, wait?: number): boolean;
    done(): void;
    effect(kind: "send" | "call", index?: number, total?: number): boolean;
    receipt(code: number | undefined, ok: boolean): void;
    finish(status: "success" | "failed" | "interrupted", reason?: string): void;
};
export type Tracker = ReturnType<typeof tracker>;
export declare function enqueueTimers(jobs: Workflow[], minute: number, ttl: number): void;
export declare function claimTimer(job: Workflow, minute: number, queued?: boolean): {
    id: string;
    step(n: number, kind: string, wait?: number): boolean;
    done(): void;
    effect(kind: "send" | "call", index?: number, total?: number): boolean;
    receipt(code: number | undefined, ok: boolean): void;
    finish(status: "success" | "failed" | "interrupted", reason?: string): void;
} | undefined;
export declare function ledger(jobs: Workflow[], page: number, exceptions: boolean, account?: string): {
    more: boolean;
    rows: {
        items: Detail[];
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
};
export declare function decide(input: {
    id: string;
    updated: number;
    confirm: boolean;
    decision: string;
    account?: string;
}, jobs: Workflow[], actor: string): {
    tracker: {
        id: string;
        step(n: number, kind: string, wait?: number): boolean;
        done(): void;
        effect(kind: "send" | "call", index?: number, total?: number): boolean;
        receipt(code: number | undefined, ok: boolean): void;
        finish(status: "success" | "failed" | "interrupted", reason?: string): void;
    };
    job: Workflow;
    minute: number;
    id: `${string}-${string}-${string}-${string}-${string}`;
    prior: Detail[];
} | undefined;
export {};
