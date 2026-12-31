import type { ReplyBlock, FlowPart, Destination, WorkflowContext } from 'alemonjs/panel';
export type { Destination, WorkflowContext, WorkflowAction } from 'alemonjs/panel';
export type Trigger = {
    kind: 'webhook';
    target: Destination;
} | {
    kind: 'timer';
    at: string;
    days: number[];
    target: Destination;
};
export type Operation = {
    kind: 'delay';
    seconds: number;
} | {
    kind: 'send';
    text?: string;
    blocks?: ReplyBlock[];
} | {
    kind: 'call';
    action: string;
    input: string;
};
export type Predicate = {
    field: Exclude<keyof WorkflowContext, 'payload'> | 'result' | `result.${string}` | `payload.${string}`;
    operator: 'eq' | 'ne' | 'contains' | 'prefix' | 'gt' | 'lt';
    value: string;
};
export type Condition = Predicate & {
    kind: 'if';
    mode?: 'all' | 'any';
    extra?: Predicate[];
    branches?: {
        mode: 'all' | 'any';
        rules: Predicate[];
        then: Operation[];
    }[];
    yes: Operation[];
    no: Operation[];
};
export type Workflow = {
    id: string;
    name: string;
    enabled: boolean;
    trigger: Trigger;
    steps: (Condition | Operation)[];
};
export type FlowReport = {
    id: string;
    name: string;
    time: number;
    status: 'waiting' | 'success' | 'skipped' | 'failed';
    steps: {
        parts?: FlowPart[];
        title: string;
        status: 'ok' | 'skip' | 'error';
        detail: string;
        ms: number;
    }[];
};
export type FlowSample = {
    body?: string;
    date: string;
};
