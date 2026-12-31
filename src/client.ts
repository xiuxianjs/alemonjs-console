// This entrypoint never registers the console plugin or opens storage.
import { Expose } from 'alemonjs';
import type { Query } from './features/contacts/index.js';
import type { Snapshot, Kind } from './infrastructure/storage.js';
export type { Query };
export type ContactPage = Snapshot & { total: number; offset: number; limit: number };
const actions = { members: 'listMembers', friends: 'listFriends', groups: 'listGroups', recent: 'listRecent' };
export async function getContacts(kind: Kind, query: Query): Promise<ContactPage> {
  const response = await Expose.create().call('alemonjs-console', 'alemonjs-console', actions[kind], query, { timeoutMs: 5000 });
  if (!response.ok) throw new Error(response.error.message);
  const page = response.data as ContactPage;
  if (
    !page ||
    page.platform !== query.platform ||
    page.botId !== query.botId ||
    page.kind !== kind ||
    (kind === 'members' && page.groupId !== query.groupId) ||
    !Array.isArray(page.items) ||
    !page.items.every((row) => typeof row?.id === 'string' && typeof row.name === 'string' && typeof row.note === 'string') ||
    ![page.total, page.updatedAt, page.offset, page.limit].every(Number.isSafeInteger)
  )
    throw Error('通讯录返回值不匹配');
  return page;
}
export const listFriends = (query: Query) => getContacts('friends', query);
export const listGroups = (query: Query) => getContacts('groups', query);
export const listRecent = (query: Query) => getContacts('recent', query);

export const listMembers = (query: Query & { groupId: string }) => getContacts('members', query);
import type { Command, Receipt } from './features/moderation/index.js';
export async function moderateMember(command: Command): Promise<Receipt> {
  const r = await Expose.create().call('alemonjs-console', 'alemonjs-console', 'moderateMember', command, { timeoutMs: 30000 });
  if (!r.ok) throw Error(r.error.message);
  const receipt = r.data as Receipt;
  if (receipt?.requestId !== command.requestId || !['pending', 'confirmed', 'unconfirmed'].includes(receipt.state))
    throw Error('群管回执无效');
  return receipt;
}

import type { operations } from './features/groups/api.js';
export type { Rules, Group, Change } from './features/groups/rules.js';
export type { Filter, Decision } from './features/groups/records.js';
function groupMethod<K extends keyof typeof operations>(method: K) {
  return async (input: Parameters<(typeof operations)[K]>[0]): Promise<Awaited<ReturnType<(typeof operations)[K]>>> => {
    const result = await Expose.create().call('alemonjs-console', 'alemonjs-console', method, input, { timeoutMs: 30000 });
    if (!result.ok) throw Error(result.error.message);
    return result.data as Awaited<ReturnType<(typeof operations)[K]>>;
  };
}
export const getGroupRules = groupMethod('getGroupRules');
export const updateGroupRules = groupMethod('updateGroupRules');
export const listJoinRequests = groupMethod('listJoinRequests');
export const decideJoinRequest = groupMethod('decideJoinRequest');
export const listVerifications = groupMethod('listVerifications');
export const reviewVerification = groupMethod('reviewVerification');
export const listGuardLogs = groupMethod('listGuardLogs');

export const listManagedGroups = groupMethod('listManagedGroups');
export const getGroupAccess = groupMethod('getGroupAccess');
export const setGroupAccess = groupMethod('setGroupAccess');
export const listPlatformBlacklist = groupMethod('listPlatformBlacklist');
export type { GroupCapabilities, GroupCapability } from './features/groups/capabilities.js';
export type { CommunityCommand } from './features/groups/community.js';
export const listGroupChannels = groupMethod('listGroupChannels');
export const listGroupRoles = groupMethod('listGroupRoles');
export const searchGroupMembers = groupMethod('searchGroupMembers');
export const listCommunityMembers = groupMethod('listCommunityMembers');
export const communityAction = groupMethod('communityAction');
export const getGroupCapabilities = groupMethod('getGroupCapabilities');
export const platformAction = groupMethod('platformAction');
export const previewCleanup = groupMethod('previewCleanup');
export const resolveCleanup = groupMethod('resolveCleanup');
export const checkGroupPermission = groupMethod('checkGroupPermission');
export const getGroupMuteState = groupMethod('getGroupMuteState');
export const listSpeakers = groupMethod('listSpeakers');
export const getNicknameHistory = groupMethod('getNicknameHistory');
export const getGroupCard = groupMethod('getGroupCard');
export const sendGroupCard = groupMethod('sendGroupCard');
export const getJoinPolicy = groupMethod('getJoinPolicy');
export const setJoinPolicy = groupMethod('setJoinPolicy');
export async function renderGroupCard(input: Parameters<typeof getGroupCard>[0]) {
  const card = await getGroupCard(input);
  const { renderCard } = await import('./features/groups/render.js');
  return renderCard(card);
}
export const getGroupHelp = groupMethod('getGroupHelp');
export const getGroupInfo = groupMethod('getGroupInfo');
export const getGroupBotInfo = groupMethod('getGroupBotInfo');
export const getGroupMember = groupMethod('getGroupMember');
export const groupStats = groupMethod('groupStats');
export const refreshGroupMembers = groupMethod('refreshGroupMembers');
export const recallGroupReply = groupMethod('recallGroupReply');
export const restartVerification = groupMethod('restartVerification');
export const bypassVerification = groupMethod('bypassVerification');
export const listLegacyGroups = groupMethod('listLegacyGroups');
export const previewLegacyGroup = groupMethod('previewLegacyGroup');
export const importLegacyGroup = groupMethod('importLegacyGroup');
export const syncJoinRequests = groupMethod('syncJoinRequests');

import type { socialOps } from './features/contacts/social.js';
export type { Push } from './features/contacts/social.js';
function socialMethod<K extends keyof typeof socialOps>(method: K) {
  return async (input: Parameters<(typeof socialOps)[K]>[0]): Promise<Awaited<ReturnType<(typeof socialOps)[K]>>> => {
    const r = await Expose.create().call('alemonjs-console', 'alemonjs-console', method, input, { timeoutMs: 60000 });
    if (!r.ok) throw Error(r.error.message);
    return r.data as Awaited<ReturnType<(typeof socialOps)[K]>>;
  };
}
export const getSocialCapabilities = socialMethod('getSocialCapabilities');
export const syncContacts = socialMethod('syncContacts');
export const listPushChannels = socialMethod('listPushChannels');
export const pushMessage = socialMethod('pushMessage');
export const getPushReceipt = socialMethod('getPushReceipt');

import type { PushInput, PushRecord, PushChange, PushQuery, PushList } from './features/contacts/push.js';
export type { PushInput, PushRecord, PushChange, PushQuery, PushList };
export type { ReplyBlock } from 'alemonjs/panel';

async function pushRequest<T>(method: string, input: unknown): Promise<T> {
  const result = await Expose.create().call(
    'alemonjs-console',
    'alemonjs-console',
    method,
    { json: JSON.stringify(input) },
    { timeoutMs: 60000 }
  );
  if (!result.ok) throw Error(result.error.message);
  return JSON.parse(result.data as string) as T;
}
export type { PushFormats } from 'alemonjs';
export const getPushCapabilities = (
  input: Pick<PushInput, 'platform' | 'botId'> & { scope: import('alemonjs').SocialDestination['scope'] }
) => pushRequest<import('alemonjs').PushFormats>('getPushCapabilities', input);
import type { DirectoryInput, DirectoryQuery, DirectoryPreview, DirectoryReceipt } from './features/contacts/push.js';
export type { DirectoryInput, DirectoryQuery, DirectoryPreview, DirectoryReceipt };
export const previewDirectoryPush = (input: DirectoryQuery) => pushRequest<DirectoryPreview>('previewDirectoryPush', input);
export const createDirectoryPush = (input: DirectoryInput) => pushRequest<DirectoryReceipt>('createDirectoryPush', input);
export const createPush = (input: PushInput) => pushRequest<PushRecord>('createPush', input);
export const getPush = (input: PushQuery) => pushRequest<PushRecord>('getPush', input);
export const listPushes = (input: PushList = {}) => pushRequest<{ items: PushRecord[]; total: number }>('listPushes', input);
export const retryPush = (input: PushChange) => pushRequest<PushRecord>('retryPush', input);
export const cancelPush = (input: PushChange) => pushRequest<PushRecord>('cancelPush', input);

import type { ListScope, ContactLists, ListChange, PushRate, RateChange } from './features/contacts/audience.js';
export type {
  ListScope,
  ContactList,
  ContactLists,
  ListChange,
  AudienceFilter,
  PushRate,
  RateChange
} from './features/contacts/audience.js';
export const listContactLists = (input: ListScope) => pushRequest<ContactLists>('listContactLists', input);
export const changeContactList = (input: ListChange) => pushRequest<ContactLists>('changeContactList', input);
export const getPushRate = (input: Pick<ListScope, 'platform' | 'botId'>) => pushRequest<PushRate>('getPushRate', input);
export const setPushRate = (input: RateChange) => pushRequest<PushRate>('setPushRate', input);
import type { ContactBatch, ContactPreview, ContactImport, ManualBook, ManualRemoval } from './features/contacts/manual.js';
export type { ContactBatch, ContactPreview, ContactChoice, ContactImport, ManualBook, ManualRemoval } from './features/contacts/manual.js';
export const previewContactIds = (input: ContactBatch) => pushRequest<ContactPreview>('previewContactIds', input);
export const importContactIds = (input: ContactImport) => pushRequest<ManualBook>('importContactIds', input);
export const listManualContacts = (input: Pick<ContactBatch, 'platform' | 'botId'>) => pushRequest<ManualBook>('listManualContacts', input);
export const removeManualContacts = (input: ManualRemoval) => pushRequest<ManualBook>('removeManualContacts', input);

import type { ContactBundle, ContactTransfer, ContactCommit, ContactTransferPreview } from './features/contacts/transfer.js';
export type { ContactBundle, ContactTransfer, ContactCommit, ContactTransferPreview } from './features/contacts/transfer.js';
export const exportContactBundle = (input: ListScope) => pushRequest<ContactBundle>('exportContactBundle', input);
export const previewContactImport = (input: ContactTransfer) => pushRequest<ContactTransferPreview>('previewContactImport', input);
export const importContactBundle = (input: ContactCommit) =>
  pushRequest<ContactTransferPreview & { importId: string }>('importContactBundle', input);
export { readContactTable, mapContactTable, writeContactTable } from './features/contacts/sheets.js';
export type { ContactTable, ContactMapping, TableReadOptions, TableMapOptions, TableWriteOptions } from './features/contacts/sheets.js';
import { writeContactTable, type TableWriteOptions } from './features/contacts/sheets.js';
export const exportContactTable = async (input: ListScope, options: TableWriteOptions) =>
  writeContactTable(await exportContactBundle(input), options);

import type { ContactTemplates, TemplateChange } from './features/contacts/migrations.js';
import type { ContactImportRecord, ImportQuery, ImportHistory, FailureReport, UndoImport } from './features/contacts/import-log.js';
import { writeContactFailures, type FailureExportMode, type ContactIssue } from './features/contacts/sheets.js';
export type { ContactTemplates, ContactTemplate, TemplateChange } from './features/contacts/migrations.js';
export type {
  ContactImportRecord,
  ImportQuery,
  ImportHistory,
  FailureReport,
  UndoImport,
  ImportInfo
} from './features/contacts/import-log.js';
export type { MappingPreset, ContactIssue, FailureExportMode } from './features/contacts/sheets.js';
export { createMappingPreset, applyMappingPreset, inspectContactTable, writeContactFailures, contactIssueCode } from './features/contacts/sheets.js';
export const listContactTemplates = (input: ListScope) => pushRequest<ContactTemplates>('listContactTemplates', input);
export const changeContactTemplate = (input: TemplateChange) => pushRequest<ContactTemplates>('changeContactTemplate', input);
export const listContactImports = (input: ImportHistory) =>
  pushRequest<{ items: ContactImportRecord[]; total: number }>('listContactImports', input);
export const getContactFailures = (input: ImportQuery) => pushRequest<ContactIssue[]>('getContactFailures', input);
export const reportContactFailures = (input: FailureReport) => pushRequest<ContactImportRecord>('reportContactFailures', input);
export const exportContactFailures = async (input: ImportQuery, format: TableWriteOptions['format'] = 'csv', mode: FailureExportMode = 'pending') =>
  writeContactFailures(await getContactFailures(input), format, mode);
export const undoContactImport = (input: UndoImport) => pushRequest<ContactImportRecord>('undoContactImport', input);
export type { ContactInspection } from './features/contacts/transfer.js';
export const inspectContactImport = (input: ContactTransfer) =>
  pushRequest<import('./features/contacts/transfer.js').ContactInspection>('inspectContactImport', input);
import type { ContactJob, ContactJobInput, ContactJobCancel } from './features/contacts/import-jobs.js';
export type { ContactJob, ContactJobInput, ContactJobCancel } from './features/contacts/import-jobs.js';
export const createContactImportJob = (input: ContactJobInput) => pushRequest<ContactJob>('createContactImportJob', input);
export const listContactImportJobs = (input: ImportHistory) =>
  pushRequest<{ total: number; items: ContactJob[] }>('listContactImportJobs', input);
export const getContactImportJob = (input: ImportQuery) => pushRequest<ContactJob>('getContactImportJob', input);
export const cancelContactImportJob = (input: ContactJobCancel) => pushRequest<ContactJob>('cancelContactImportJob', input);
import type { ContactJobRetry } from './features/contacts/import-jobs.js';
import type { CorrectionQuery, CorrectionCommit } from './features/contacts/migrations.js';
export type { ContactJobRetry } from './features/contacts/import-jobs.js';
export type { ContactCorrection, CorrectionQuery, CorrectionCommit } from './features/contacts/migrations.js';
export const pauseContactImportJob = (input: ImportQuery) => pushRequest<ContactJob>('pauseContactImportJob', input);
export const resumeContactImportJob = (input: ImportQuery) => pushRequest<ContactJob>('resumeContactImportJob', input);
export const previewContactJobRetry = (input: ImportQuery) =>
  pushRequest<ContactTransferPreview & { overwrite: boolean }>('previewContactJobRetry', input);
export const retryContactImportJob = (input: ContactJobRetry) => pushRequest<ContactJob>('retryContactImportJob', input);
export const previewContactCorrections = (input: CorrectionQuery) =>
  pushRequest<ContactTransferPreview>('previewContactCorrections', input);
export const importContactCorrections = (input: CorrectionCommit) =>
  pushRequest<ContactTransferPreview & { importId: string }>('importContactCorrections', input);
