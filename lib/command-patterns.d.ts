export declare const helpCommand: RegExp;
export declare const managementCommands: RegExp[];
export declare const cleanupCommand: RegExp;
export declare function groupCommand(text: string): {
    raw: string;
    match: RegExpExecArray;
} | undefined;
export declare const statusCommand: RegExp;
