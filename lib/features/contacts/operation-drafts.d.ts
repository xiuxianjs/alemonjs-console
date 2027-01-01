type Draft = {
    id: string;
    revision: number;
    updatedAt: number;
    value: unknown;
};
export declare function manageDrafts(actor: string, method: string, input: Draft & {
    account?: string;
    accountsOnly?: boolean;
}, authorize: () => void): Promise<string[] | Draft[]>;
export {};
