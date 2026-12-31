import { type Group } from './rules.js';
export type GroupCapability = {
    key: 'directory' | 'botInfo' | 'rules' | 'stats' | 'chat' | 'recall' | 'welcomeMention' | 'verification' | 'buttons' | 'approval' | 'mute' | 'muteAll' | 'muteState' | 'kick' | 'blacklist' | 'syncRequests' | 'policy' | 'rename' | 'card' | 'title' | 'admin' | 'roomMembers' | 'roomInfo' | 'roomMember' | 'roomDelete' | 'roomPins' | 'roomMuteAll' | 'tgAdmin' | 'messageAdmin' | 'channels' | 'roles' | 'voiceMute' | 'timeout' | 'serverBan' | 'serverKick' | 'serverCard' | 'serverRename' | 'memberSearch' | 'legacy';
    label: string;
    source: 'native' | 'derived' | 'local';
    status: 'available' | 'offline' | 'denied' | 'unknown';
    reason: string;
};
export type GroupCapabilities = Group & {
    online: boolean;
    protocol: string;
    role: string;
    items: GroupCapability[];
};
export declare function getGroupCapabilities(input: Group): Promise<GroupCapabilities>;
