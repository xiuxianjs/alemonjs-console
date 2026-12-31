export declare const managementRoutes: {
    path: string;
    cmd: string;
    description: string;
}[];
export declare const shortGroupRoute: RegExp;
export declare const cleanupCommand: RegExp;
export declare const cleanupRoute: RegExp;
export declare const helpCommand: RegExp;
export declare const statusCommand: RegExp;
export declare function commandFromRoute(path: string, args: string[]): {
    cmd: string;
    args: string[];
    raw: string;
} | undefined;
export declare function groupCommand(text: string): {
    cmd: string;
    args: string[];
    raw: string;
} | undefined;
