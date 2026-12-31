import { getConfigValue } from 'alemonjs';
import type { Account } from '../infrastructure/storage.js';
export type Options = {
  legacyRoot?: string;
  database?: string;
  syncSeconds?: number;
  syncAccounts?: Account[];
  recent?: boolean;
  groupReaders?: string[];
  pushers?: string[];
  moderators?: string[];
  statistics?: boolean;
  activity?: boolean;
};
export const collectionDefaults = { recent: true, statistics: true, activity: true };

export function config(): Options {
  return (getConfigValue() as Record<string, Options>)?.['alemonjs-console'] ?? {};
}

export function collecting(key: keyof typeof collectionDefaults) {
  return (config()[key] ?? collectionDefaults[key]) === true;
}
