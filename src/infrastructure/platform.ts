import { social } from '../features/contacts/management.js';
import { socialCapabilities, socialPlatforms, useSocial, useConnection } from 'alemonjs';
import { type Account, type Contact } from './storage.js';
export type Directory = 'friends' | 'groups' | 'members';
export type Batch = { rows: Contact[]; partial: boolean };
const context = (a: Account) => ({ Platform: a.platform, BotId: a.botId });
export const friends = new Set(socialPlatforms.filter((p) => socialCapabilities(p).friends));
export const groups = new Set(socialPlatforms.filter((p) => socialCapabilities(p).groups));
export const ambiguous = (p: string) => p === 'onebot' || p === 'milky';
export const restricted = (p: string, k: Directory) => socialCapabilities(p).partial && (p !== 'qq-bot' || k === 'groups');
export async function discover(): Promise<Account[]> {
  const accounts = await useConnection({})[0].accounts();
  return accounts
    .filter((a) => a.ready || (ambiguous(a.platform) && accounts.some((b) => b.platform === a.platform && a.botId !== b.botId)))
    .map(({ platform, botId }) => ({ platform, botId }));
}
export async function fetchList(a: Account, kind: Directory, groupId = '', check = () => {}, ordinaryGroup = false): Promise<Batch> {
  const api = useSocial(context(a))[0];
  return kind === 'members' ? api.members(groupId, { ordinaryGroup, check }) : api.directory(kind, check);
}
export const platform = { discover, fetchList, social };
