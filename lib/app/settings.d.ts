import type { Options } from './config.js';
export declare const defaults: Required<Options>;
export declare function pluginSettings(input: Record<string, unknown>, revision: string, core?: import("alemonjs").ConfigCore<import("alemonjs").ConfigValue>): {
    values: Required<Options>;
    defaults: Required<Options>;
    revision: string;
};
