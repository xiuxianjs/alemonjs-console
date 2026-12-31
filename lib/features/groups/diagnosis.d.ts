import { diagnoseGroup } from '../../reply-conflicts.js';
type Args = Parameters<typeof diagnoseGroup>;
export declare function diagnoseSavedGroup(data: Args[0], events: Args[1], commands: Args[2]): {
    configured: boolean;
    channel: string;
    checked: number;
    warnings: string[];
    hits: {
        trigger: string;
        command: string | undefined;
        reasons: string[];
    }[];
};
export {};
