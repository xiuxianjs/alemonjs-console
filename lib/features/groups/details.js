import { fallbackContacts } from "../../infrastructure/social-contacts.js";
import { support } from "./support.js";
import { directory, group } from "./rules.js";
import { context, groupPlatform } from "./platform.js";
import { hash, validId } from "../../infrastructure/storage.js";
import { available, refreshGroup } from "../contacts/worker.js";
import { sql, write } from "../../infrastructure/sql.js";
import { base } from "./records.js";
import { ResultCode, useGuild, useGuildDirectory, useMessage } from "alemonjs";

// src/features/groups/details.ts
function online(input) {
	const g = group(input);
	if (!available(g)) throw Error("机器人未就绪或账号不明确");
	return g;
}
async function getGroupInfo(input) {
	const g = online(input);
	const r = await useGuildDirectory(context(g))[0].info();
	if (r.code !== ResultCode.Ok || !r.data) throw Error("平台未返回群资料");
	return r.data;
}
async function readBot(input) {
	const g = online(input);
	if (!support(g.platform).official) {
		if (!support(g.platform).events) throw Error("平台不支持机器人角色查询");
		return {
			removal: void 0,
			role: (await groupPlatform.info(g, g.botId)).role || "unknown",
			receiveMode: "",
			proactive: "unknown",
			permissions: []
		};
	}
	const started = Date.now();
	const r = await useGuild(context(g))[0].botInfo({ guildId: g.groupId });
	if (r.code !== ResultCode.Ok || !r.data) throw Error("平台未返回机器人权限");
	const x = r.data;
	const enabled = x.allowsProactiveMessages ?? x.AllowProactiveMessages;
	if (typeof enabled === "boolean") fallbackContacts?.recordPermission(g, g.groupId, enabled, started);
	return {
		removal: x.adminPermissions?.find((p) => p.permission === "remove_member")?.authorized,
		role: String(x.role ?? x.Role ?? ""),
		receiveMode: String(x.receiveMode ?? x.ReceiveMode ?? ""),
		proactive: typeof enabled !== "boolean" ? "unknown" : enabled ? "yes" : "no",
		permissions: (x.adminPermissions ?? []).filter((p) => p.authorized === true).map((p) => String(p.permission))
	};
}
async function getGroupBotInfo(input) {
	const { removal, ...bot } = await readBot(input);
	return bot;
}
async function getGroupMember(input) {
	const g = online(input);
	if (!validId(input.userId)) throw Error("成员 ID 无效");
	return {
		userId: input.userId,
		...await groupPlatform.info(g, input.userId)
	};
}
async function refreshGroupMembers(input) {
	const g = online(input);
	refreshGroup(g, g.groupId, true);
	return { queued: true };
}
const last = /* @__PURE__ */ new Map();
function clearReplies() {
	last.clear();
}
function rememberReply(g, receipts, channelId = g.groupId) {
	const r = receipts.find((x) => x.code === ResultCode.Ok);
	if (!r) return;
	const key = directory(g), id = String(r.data?.id ?? r.data?.msg_id ?? r.data?.data?.msg_id ?? r.data?.data?.id ?? r.data?.serverMessageId ?? r.data?.MessageId ?? r.data?.message_id ?? r.data?.message_seq ?? r.data?.data?.message_id ?? r.data?.data?.message_seq ?? "");
	last.delete(key);
	if (!validId(id)) return;
	if (last.size >= 2e3) last.delete(last.keys().next().value);
	last.set(key, {
		id,
		channelId,
		at: Date.now()
	});
}
async function recallGroupReply(input, actor, authorize = () => {}) {
	const g = online(input), key = directory(g), record = last.get(key);
	if (input.confirm !== true || !record || Date.now() - record.at > 12e4) throw Error("没有两分钟内可撤回的群管回复");
	last.delete(key);
	const { logs } = await sql(), id = hash(key, "recall", record.id);
	await write(() => logs.create({
		...base(g, id, g.botId, "群管机器人", "撤回最近一条群管回复"),
		actor,
		action: "recall",
		seconds: 0,
		state: "processing"
	}));
	let state = "skipped";
	try {
		authorize();
		if (!available(g)) return {
			id,
			state
		};
		state = "unconfirmed";
		if ((await useMessage({
			...context(g),
			ChannelId: record.channelId
		})[0].delete({ messageId: record.id })).code === ResultCode.Ok) state = "confirmed";
	} finally {
		await write(() => logs.update({
			state,
			updatedAt: Date.now()
		}, { where: { id } }));
	}
	return {
		id,
		state
	};
}

export { clearReplies, getGroupBotInfo, getGroupInfo, getGroupMember, readBot, recallGroupReply, refreshGroupMembers, rememberReply };