import type { guildRequestDetails } from 'alemonjs';
type Application = NonNullable<ReturnType<typeof guildRequestDetails>>;
export declare function checkTemplate(template: string): void;
export declare function renderRequest(template: string, r: Application): string;
export {};
