import { getConfigValue } from 'alemonjs';
import type { Account } from '../infrastructure/storage.js';
export type Options = {
  legacyRoot?: string;
  database?: string;
  chatDays?: number;
  workflowDays?: number;
  syncSeconds?: number;
  syncAccounts?: Account[];
  recent?: boolean;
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

export const historyDefaults = { chatDays: 30, workflowDays: 90 };
export function historyDays(key: keyof typeof historyDefaults) {
  const value = config()[key];
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 3650 ? value : historyDefaults[key];
}
