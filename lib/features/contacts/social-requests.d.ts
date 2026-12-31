import { socialRequestDetails } from 'alemonjs';
import { type Account } from '../../infrastructure/storage.js';
type Details = NonNullable<ReturnType<typeof socialRequestDetails>>;
type State = 'pending' | 'processing' | 'accepted' | 'rejected' | 'unconfirmed';
export type SocialRequest = Pick<Details, 'kind' | 'userId' | 'groupId'> & {
    id: string;
    time: number;
    state: State;
};
export type RequestQuery = Account & {
    history?: boolean;
    offset?: number;
    limit?: number;
};
export type RequestDecision = Account & {
    id: string;
    approve: boolean;
    confirm: boolean;
};
export declare function observeRequest(event: Record<string, unknown>): Promise<void>;
export declare function pruneRequests(): Promise<void>;
export declare function recoverRequests(): Promise<void>;
export declare function requestAccounts(): Promise<Account[]>;
export declare function listSocialRequests(q: RequestQuery): Promise<{
    total: number;
    items: SocialRequest[];
}>;
export declare function decideRequest(q: RequestDecision, authorize: () => void, actor: string): Promise<{
    id: string;
    state: "accepted" | "rejected";
}>;
export {};
