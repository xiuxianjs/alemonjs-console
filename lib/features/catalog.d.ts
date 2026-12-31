export type CatalogQuery = {
    kind: 'commands' | 'events' | 'workflows';
    enabled?: boolean;
    search?: string;
    offset?: number;
    limit?: number;
};
export type CatalogItem = {
    kind: 'commands';
    trigger: string;
    aliases: string[];
    enabled: boolean;
} | {
    kind: 'events';
    event: string;
    enabled: boolean;
    forward: boolean;
} | {
    kind: 'workflows';
    id: string;
    name: string;
    enabled: boolean;
    trigger: 'timer' | 'webhook';
    steps: number;
};
export declare function consoleCatalog({ kind, enabled, search, offset, limit }: CatalogQuery): {
    kind: "commands" | "events" | "workflows";
    offset: number;
    limit: number;
    total: number;
    items: CatalogItem[];
};
