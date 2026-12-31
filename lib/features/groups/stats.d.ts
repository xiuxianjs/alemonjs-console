import { type Group } from './rules.js';
type Nick = {
    name: string;
    at: number;
};
export declare function trackSpeaker(g: Group, u: string, name: string, message: boolean, mid: string): Promise<void>;
export declare function captureNames(g: Group, rows: {
    id: string;
    name: string;
}[]): Promise<void>;
export declare function getNicknameHistory(input: Group & {
    userId: string;
}): Promise<{
    enabled: boolean;
    userId: string;
    items: Nick[];
}>;
export declare function listSpeakers(input: Group & {
    days?: number;
    inactive?: boolean;
    limit?: number;
    offset?: number;
}): Promise<{
    enabled: boolean;
    total: number;
    items: {
        userId: string;
        name: string;
        messages: number;
        lastSeen: number;
    }[];
}>;
export {};
