import { type Group } from './rules.js';
export declare function serverContext(g: Group): {
    Platform: string;
    BotId: string;
    GuildId: string;
    SpaceId: string;
};
export declare function verifyServerTarget(g: Group, userId: string, authorize: () => void): Promise<void>;
