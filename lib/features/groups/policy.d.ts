import { type Group } from './rules.js';
export declare function getJoinPolicy(input: Group): Promise<{
    id: string;
    enabled: boolean;
    shared: boolean;
    remark: string;
    expiresAt: string;
    whitelistCount: number;
}>;
export declare function setJoinPolicy(input: Group & {
    id: string;
    enabled: boolean;
    confirm: boolean;
}, _caller?: string, authorize?: () => void): Promise<{
    id: string;
    enabled: boolean;
    shared: boolean;
    remark: string;
    expiresAt: string;
    whitelistCount: number;
}>;
