import type Router from 'koa-router';
type Context = Router.RouterContext;
export declare function directoryAccess(ctx: Context, accounts?: boolean): {
    id: string;
    administrator: boolean;
    actions: string[];
    remainingMs: number;
};
export declare const panelEndpoints: Record<string, string>;
export declare function registerOperations(router: Router): void;
export {};
