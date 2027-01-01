type Draft = {
    id: string;
    revision: number;
    updatedAt: number;
    value: unknown;
};
export declare function manageDrafts(actor: string, method: string, input: Draft, authorize: () => void): Promise<Draft[]>;
export {};
