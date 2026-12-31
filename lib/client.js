import { applyMappingPreset, contactCorrectionDraft, contactIssueCode, createMappingPreset, inspectContactTable, mapContactTable, readContactTable, writeContactFailures, writeContactTable, writeReportTables } from "./features/contacts/sheets.js";
import { Expose } from "alemonjs";

// src/client.ts
const actions = {
	members: "listMembers",
	friends: "listFriends",
	groups: "listGroups",
	recent: "listRecent"
};
async function getContacts(kind, query) {
	const response = await Expose.create().call("alemonjs-console", "alemonjs-console", actions[kind], query, { timeoutMs: 5e3 });
	if (!response.ok) throw new Error(response.error.message);
	const page = response.data;
	if (!page || page.platform !== query.platform || page.botId !== query.botId || page.kind !== kind || kind === "members" && page.groupId !== query.groupId || !Array.isArray(page.items) || !page.items.every((row) => typeof row?.id === "string" && typeof row.name === "string" && typeof row.note === "string") || ![
		page.total,
		page.updatedAt,
		page.offset,
		page.limit
	].every(Number.isSafeInteger)) throw Error("通讯录返回值不匹配");
	return page;
}
const listFriends = (query) => getContacts("friends", query);
const listGroups = (query) => getContacts("groups", query);
const listRecent = (query) => getContacts("recent", query);
const listMembers = (query) => getContacts("members", query);
async function moderateMember(command) {
	const r = await Expose.create().call("alemonjs-console", "alemonjs-console", "moderateMember", command, { timeoutMs: 3e4 });
	if (!r.ok) throw Error(r.error.message);
	const receipt = r.data;
	if (receipt?.requestId !== command.requestId || ![
		"pending",
		"confirmed",
		"unconfirmed",
		"skipped"
	].includes(receipt.state)) throw Error("群管回执无效");
	return receipt;
}
function groupMethod(method) {
	return async (input) => {
		const result = await Expose.create().call("alemonjs-console", "alemonjs-console", method, input, { timeoutMs: 3e4 });
		if (!result.ok) throw Error(result.error.message);
		return result.data;
	};
}
const getGroupRules = groupMethod("getGroupRules");
const updateGroupRules = groupMethod("updateGroupRules");
const listJoinRequests = groupMethod("listJoinRequests");
const decideJoinRequest = groupMethod("decideJoinRequest");
const listVerifications = groupMethod("listVerifications");
const reviewVerification = groupMethod("reviewVerification");
const listGuardLogs = groupMethod("listGuardLogs");
const listManagedGroups = groupMethod("listManagedGroups");
const getGroupAccess = groupMethod("getGroupAccess");
const setGroupAccess = groupMethod("setGroupAccess");
const listPlatformBlacklist = groupMethod("listPlatformBlacklist");
const listGroupChannels = groupMethod("listGroupChannels");
const listGroupRoles = groupMethod("listGroupRoles");
const searchGroupMembers = groupMethod("searchGroupMembers");
const listCommunityMembers = groupMethod("listCommunityMembers");
const communityAction = groupMethod("communityAction");
const getGroupCapabilities = groupMethod("getGroupCapabilities");
const platformAction = groupMethod("platformAction");
const previewCleanup = groupMethod("previewCleanup");
const resolveCleanup = groupMethod("resolveCleanup");
const checkGroupPermission = groupMethod("checkGroupPermission");
const getGroupMuteState = groupMethod("getGroupMuteState");
const listSpeakers = groupMethod("listSpeakers");
const getNicknameHistory = groupMethod("getNicknameHistory");
const getGroupCard = groupMethod("getGroupCard");
const sendGroupCard = groupMethod("sendGroupCard");
const getJoinPolicy = groupMethod("getJoinPolicy");
const setJoinPolicy = groupMethod("setJoinPolicy");
async function renderGroupCard(input) {
	const card = await getGroupCard(input);
	const { renderCard } = await import("./features/groups/render.js");
	return renderCard(card, "群聊管理", "png", input.platform);
}
const getGroupHelp = groupMethod("getGroupHelp");
const getGroupInfo = groupMethod("getGroupInfo");
const getGroupBotInfo = groupMethod("getGroupBotInfo");
const getGroupMember = groupMethod("getGroupMember");
const groupStats = groupMethod("groupStats");
const refreshGroupMembers = groupMethod("refreshGroupMembers");
const recallGroupReply = groupMethod("recallGroupReply");
const restartVerification = groupMethod("restartVerification");
const bypassVerification = groupMethod("bypassVerification");
const listLegacyGroups = groupMethod("listLegacyGroups");
const previewLegacyGroup = groupMethod("previewLegacyGroup");
const importLegacyGroup = groupMethod("importLegacyGroup");
const syncJoinRequests = groupMethod("syncJoinRequests");
function socialMethod(method) {
	return async (input) => {
		const r = await Expose.create().call("alemonjs-console", "alemonjs-console", method, input, { timeoutMs: 6e4 });
		if (!r.ok) throw Error(r.error.message);
		return r.data;
	};
}
const listSocialRequests = socialMethod("listSocialRequests");
const decideSocialRequest = socialMethod("decideSocialRequest");
const getSocialCapabilities = socialMethod("getSocialCapabilities");
const syncContacts = socialMethod("syncContacts");
const listPushChannels = socialMethod("listPushChannels");
const pushMessage = socialMethod("pushMessage");
const getPushReceipt = socialMethod("getPushReceipt");
async function pushRequest(method, input) {
	const result = await Expose.create().call("alemonjs-console", "alemonjs-console", method, { json: JSON.stringify(input) }, { timeoutMs: 6e4 });
	if (!result.ok) throw Error(result.error.message);
	return JSON.parse(result.data);
}
const getPushCapabilities = (input) => pushRequest("getPushCapabilities", input);
const previewDirectoryPush = (input) => pushRequest("previewDirectoryPush", input);
const createDirectoryPush = (input) => pushRequest("createDirectoryPush", input);
const createPush = (input) => pushRequest("createPush", input);
const getPush = (input) => pushRequest("getPush", input);
const listPushes = (input = {}) => pushRequest("listPushes", input);
const retryPush = (input) => pushRequest("retryPush", input);
const cancelPush = (input) => pushRequest("cancelPush", input);
const getContactSyncReportRetention = (q) => pushRequest("getContactSyncReportRetention", q);
const setContactSyncReportRetention = (q) => pushRequest("setContactSyncReportRetention", q);
const exportContactSyncReportArchive = (q) => pushRequest("exportContactSyncReportArchive", q);
const cleanContactSyncReports = (q) => pushRequest("cleanContactSyncReports", q);
const getContactSyncReportSchedule = (q) => pushRequest("getContactSyncReportSchedule", q);
const setContactSyncReportSchedule = (q) => pushRequest("setContactSyncReportSchedule", q);
const listContactSyncReports = (q) => pushRequest("listContactSyncReports", q);
const getContactSyncReport = (q) => pushRequest("getContactSyncReport", q);
const retryContactSyncReport = (q) => pushRequest("retryContactSyncReport", q);
const exportContactSyncNotificationReport = async (q) => writeReportTables((await pushRequest("exportContactSyncNotificationReport", q)).tables, q.format);
const getContactSyncNotificationStats = (q) => pushRequest("getContactSyncNotificationStats", q);
const exportContactSyncNotifications = (q) => pushRequest("exportContactSyncNotifications", q);
const retryContactSyncNotifications = (q) => pushRequest("retryContactSyncNotifications", q);
const getContactSyncNotificationRetention = (q) => pushRequest("getContactSyncNotificationRetention", q);
const setContactSyncNotificationRetention = (q) => pushRequest("setContactSyncNotificationRetention", q);
const listContactSyncNotifications = (q) => pushRequest("listContactSyncNotifications", q);
const getContactSyncNotification = (q) => pushRequest("getContactSyncNotification", q);
const testContactSyncNotification = (q) => pushRequest("testContactSyncNotification", q);
const retryContactSyncNotification = (q) => pushRequest("retryContactSyncNotification", q);
const listContactSyncSenders = (q) => pushRequest("listContactSyncSenders", q);
const getContactSyncNotifications = (q) => pushRequest("getContactSyncNotifications", q);
const setContactSyncNotifications = (q) => pushRequest("setContactSyncNotifications", q);
const getContactSyncPolicy = (q) => pushRequest("getContactSyncPolicy", q);
const setContactSyncPolicy = (q) => pushRequest("setContactSyncPolicy", q);
const getContactSyncStatus = (q) => pushRequest("getContactSyncStatus", q);
const retryContactSync = (q) => pushRequest("retryContactSync", q);
const acknowledgeContactSyncAlert = (q) => pushRequest("acknowledgeContactSyncAlert", q);
const listContactSyncAlerts = () => pushRequest("listContactSyncAlerts", {});
const listContactLists = (input) => pushRequest("listContactLists", input);
const changeContactList = (input) => pushRequest("changeContactList", input);
const getPushRate = (input) => pushRequest("getPushRate", input);
const setPushRate = (input) => pushRequest("setPushRate", input);
const previewContactIds = (input) => pushRequest("previewContactIds", input);
const importContactIds = (input) => pushRequest("importContactIds", input);
const resolveContactConflicts = (input) => pushRequest("resolveContactConflicts", input);
const listContactSyncRecords = (input) => pushRequest("listContactSyncRecords", input);
const getContactSyncDetails = (input) => pushRequest("getContactSyncDetails", input);
const undoContactSync = (input) => pushRequest("undoContactSync", input);
const listContactConflicts = (input) => pushRequest("listContactConflicts", input);
const getContactProfile = (input) => pushRequest("getContactProfile", input);
const updateContactProfile = (input) => pushRequest("updateContactProfile", input);
const listManualContacts = (input) => pushRequest("listManualContacts", input);
const removeManualContacts = (input) => pushRequest("removeManualContacts", input);
const exportContactBundle = (input) => pushRequest("exportContactBundle", input);
const previewContactImport = (input) => pushRequest("previewContactImport", input);
const importContactBundle = (input) => pushRequest("importContactBundle", input);
const exportContactTable = async (input, options) => writeContactTable(await exportContactBundle(input), options);
const listContactTemplates = (input) => pushRequest("listContactTemplates", input);
const changeContactTemplate = (input) => pushRequest("changeContactTemplate", input);
const listContactImports = (input) => pushRequest("listContactImports", input);
const getContactFailures = (input) => pushRequest("getContactFailures", input);
const reportContactFailures = (input) => pushRequest("reportContactFailures", input);
const exportContactFailures = async (input, format = "csv", mode = "pending") => writeContactFailures(await getContactFailures(input), format, mode);
const undoContactImport = (input) => pushRequest("undoContactImport", input);
const inspectContactImport = (input) => pushRequest("inspectContactImport", input);
const createContactImportJob = (input) => pushRequest("createContactImportJob", input);
const listContactImportJobs = (input) => pushRequest("listContactImportJobs", input);
const getContactImportJob = (input) => pushRequest("getContactImportJob", input);
const cancelContactImportJob = (input) => pushRequest("cancelContactImportJob", input);
const pauseContactImportJob = (input) => pushRequest("pauseContactImportJob", input);
const resumeContactImportJob = (input) => pushRequest("resumeContactImportJob", input);
const previewContactJobRetry = (input) => pushRequest("previewContactJobRetry", input);
const retryContactImportJob = (input) => pushRequest("retryContactImportJob", input);
const previewContactCorrections = (input) => pushRequest("previewContactCorrections", input);
const importContactCorrections = (input) => pushRequest("importContactCorrections", input);
async function listStatisticsAccounts() {
	const result = await Expose.create().call("alemonjs-console", "alemonjs-console", "listStatisticsAccounts", {}, { timeoutMs: 6e4 });
	if (!result.ok) throw Error(result.error.message);
	return JSON.parse(result.data);
}
async function getMessageStatistics(input) {
	const result = await Expose.create().call("alemonjs-console", "alemonjs-console", "getMessageStatistics", input, { timeoutMs: 6e4 });
	if (!result.ok) throw Error(result.error.message);
	return JSON.parse(result.data);
}
async function getWorkflowHistory(input) {
	const result = await Expose.create().call("alemonjs-console", "alemonjs-console", "getWorkflowHistory", input, { timeoutMs: 6e4 });
	if (!result.ok) throw Error(result.error.message);
	return JSON.parse(result.data);
}
async function listConsoleCatalog(input) {
	const result = await Expose.create().call("alemonjs-console", "alemonjs-console", "listConsoleCatalog", input, { timeoutMs: 6e4 });
	if (!result.ok) throw Error(result.error.message);
	return JSON.parse(result.data);
}
async function getRobotStatus() {
	const result = await Expose.create().call("alemonjs-console", "alemonjs-console", "getRobotStatus", {}, { timeoutMs: 1e4 });
	if (!result.ok) throw Error(result.error.message);
	return JSON.parse(result.data);
}
const getGroupInteraction = groupMethod("getGroupInteraction");
const getInteractionCard = groupMethod("getInteractionCard");
async function renderInteractionCard(input) {
	const card = await getInteractionCard(input);
	const { renderCard } = await import("./features/groups/render.js");
	return renderCard(card, "群聊互动", "png", input.platform);
}
const getGroupReport = groupMethod("getGroupReport");
const sendGroupReport = groupMethod("sendGroupReport");
async function renderGroupReport(input) {
	const { card } = await getGroupReport(input);
	const { renderCard } = await import("./features/groups/render.js");
	return renderCard(card, "群聊互动", "png", input.platform);
}
const listGroupReportRuns = groupMethod("listGroupReportRuns");
const testGroupReport = groupMethod("testGroupReport");
const retryGroupReport = groupMethod("retryGroupReport");
const resendGroupReport = groupMethod("resendGroupReport");
const getGroupInteractionMenu = groupMethod("getGroupInteractionMenu");
const getGroupActivityRanking = groupMethod("getGroupActivityRanking");
const getGroupMemberProfile = groupMethod("getGroupMemberProfile");
const getGroupAnnualReport = groupMethod("getGroupAnnualReport");
const getGroupAnnualCard = groupMethod("getGroupAnnualCard");
async function renderGroupAnnualCard(input) {
	const card = await getGroupAnnualCard(input);
	const { renderCard } = await import("./features/groups/render.js");
	return renderCard(card, "群聊互动", "png", input.platform);
}

export { acknowledgeContactSyncAlert, applyMappingPreset, bypassVerification, cancelContactImportJob, cancelPush, changeContactList, changeContactTemplate, checkGroupPermission, cleanContactSyncReports, communityAction, contactCorrectionDraft, contactIssueCode, createContactImportJob, createDirectoryPush, createMappingPreset, createPush, decideJoinRequest, decideSocialRequest, exportContactBundle, exportContactFailures, exportContactSyncNotificationReport, exportContactSyncNotifications, exportContactSyncReportArchive, exportContactTable, getContactFailures, getContactImportJob, getContactProfile, getContactSyncDetails, getContactSyncNotification, getContactSyncNotificationRetention, getContactSyncNotificationStats, getContactSyncNotifications, getContactSyncPolicy, getContactSyncReport, getContactSyncReportRetention, getContactSyncReportSchedule, getContactSyncStatus, getContacts, getGroupAccess, getGroupActivityRanking, getGroupAnnualCard, getGroupAnnualReport, getGroupBotInfo, getGroupCapabilities, getGroupCard, getGroupHelp, getGroupInfo, getGroupInteraction, getGroupInteractionMenu, getGroupMember, getGroupMemberProfile, getGroupMuteState, getGroupReport, getGroupRules, getInteractionCard, getJoinPolicy, getMessageStatistics, getNicknameHistory, getPush, getPushCapabilities, getPushRate, getPushReceipt, getRobotStatus, getSocialCapabilities, getWorkflowHistory, groupStats, importContactBundle, importContactCorrections, importContactIds, importLegacyGroup, inspectContactImport, inspectContactTable, listCommunityMembers, listConsoleCatalog, listContactConflicts, listContactImportJobs, listContactImports, listContactLists, listContactSyncAlerts, listContactSyncNotifications, listContactSyncRecords, listContactSyncReports, listContactSyncSenders, listContactTemplates, listFriends, listGroupChannels, listGroupReportRuns, listGroupRoles, listGroups, listGuardLogs, listJoinRequests, listLegacyGroups, listManagedGroups, listManualContacts, listMembers, listPlatformBlacklist, listPushChannels, listPushes, listRecent, listSocialRequests, listSpeakers, listStatisticsAccounts, listVerifications, mapContactTable, moderateMember, pauseContactImportJob, platformAction, previewCleanup, previewContactCorrections, previewContactIds, previewContactImport, previewContactJobRetry, previewDirectoryPush, previewLegacyGroup, pushMessage, readContactTable, recallGroupReply, refreshGroupMembers, removeManualContacts, renderGroupAnnualCard, renderGroupCard, renderGroupReport, renderInteractionCard, reportContactFailures, resendGroupReport, resolveCleanup, resolveContactConflicts, restartVerification, resumeContactImportJob, retryContactImportJob, retryContactSync, retryContactSyncNotification, retryContactSyncNotifications, retryContactSyncReport, retryGroupReport, retryPush, reviewVerification, searchGroupMembers, sendGroupCard, sendGroupReport, setContactSyncNotificationRetention, setContactSyncNotifications, setContactSyncPolicy, setContactSyncReportRetention, setContactSyncReportSchedule, setGroupAccess, setJoinPolicy, setPushRate, syncContacts, syncJoinRequests, testContactSyncNotification, testGroupReport, undoContactImport, undoContactSync, updateContactProfile, updateGroupRules, writeContactFailures, writeContactTable };