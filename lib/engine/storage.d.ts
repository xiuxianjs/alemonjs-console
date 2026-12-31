import { validatePermission, type ReplyBlock } from 'alemonjs/panel';
type CommandPermission = ReturnType<typeof validatePermission>;
export type Rule = {
    permission?: CommandPermission;
    blocks?: ReplyBlock[];
    trigger: string;
    aliases: string[];
    enabled: boolean;
    text: string;
    image: string;
    help: boolean;
    automatic: boolean;
};
export declare function validateRules(input: unknown, hasAsset?: (id: string) => boolean): Rule[];
export declare function content(refresh?: boolean): {
    file: string;
    rules: Rule[];
    lookup: Map<string, Rule>;
};
export declare function saveRules(input: unknown): void;
export {};
