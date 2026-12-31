import { isChannel, support } from "../groups/support.js";
import { groupPlatform } from "../groups/platform.js";
import { markMute } from "../groups/mutes.js";
import { exempt, ordinaryMember } from "../groups/guard.js";
import { collecting, config } from "../../app/config.js";
import { account, getMember, hash, key, owner, validId } from "../../infrastructure/storage.js";
import { sql, write } from "../../infrastructure/sql.js";
import { available, refreshGroup } from "../contacts/worker.js";
import { ResultCode, useMember } from "alemonjs";

// src/features/moderation/index.ts
function mayManage(caller) {
	const allowed = config().moderators;
	return !!caller && Array.isArray(allowed) && allowed.includes(caller);
}
const actions = {
	async role(c) {
		return groupPlatform.role(c, c.userId);
	},
	async execute(c) {
		const member = useMember({
			Platform: c.platform,
			BotId: c.botId,
			GuildId: c.groupId,
			SpaceId: "GROUP:" + c.groupId
		})[0];
		const who = {
			guildId: c.groupId,
			userId: c.userId
		};
		const result = c.operation === "kick" ? await member.kick(who) : await member.mute({
			...who,
			duration: c.operation === "mute" ? c.seconds : 0
		});
		return result.code === ResultCode.Ok && result.data !== false;
	}
};
const operations = /* @__PURE__ */ new Map();
async function moderate(c, caller) {
	if (!mayManage(caller)) throw Error("调用插件未授权");
	c = { ...c };
	const a = account(c);
	if (c.confirm !== true || ![
		c.requestId,
		c.groupId,
		c.userId
	].every(validId) || c.userId === c.botId || ![
		"mute",
		"unmute",
		"kick"
	].includes(c.operation) || !support(c.platform).managed) throw Error("操作无效");
	if (c.operation === "mute" && (!Number.isInteger(c.seconds) || c.seconds < 1 || c.seconds > 2592e3)) throw Error("禁言秒数无效");
	const id = hash(owner(a), caller, c.requestId);
	if (operations.get(id)) throw Error("请求处理中");
	const task = (async () => {
		const { events } = await sql();
		const previous = await events.findByPk(id);
		if (!mayManage(caller)) throw Error("调用插件未授权");
		if (previous) {
			if (previous.get("groupId") !== c.groupId || previous.get("userId") !== c.userId || previous.get("operation") !== c.operation || previous.get("seconds") !== (c.seconds ?? 0)) throw Error("请求编号冲突");
			return {
				requestId: c.requestId,
				state: String(previous.get("state"))
			};
		}
		if (!available(a)) throw Error("机器人尚未就绪或账号不唯一");
		if (await isChannel(c)) throw Error("不支持 QQ 频道");
		const snapshot = await getMember(a, c.groupId, c.userId);
		const target = snapshot.target;
		if (!target || Date.now() - snapshot.updatedAt > 36e5 || snapshot.partial) throw Error("缺少近期完整的群成员列表");
		if (target.protected == null) throw Error("缺少成员保护信息，请重新同步群成员");
		const protectedMember = () => target.protected || exempt(c, c.userId) || /owner|admin|群主|管理员/i.test(target.role ?? "");
		if (protectedMember()) throw Error("受保护的群成员");
		await write(() => events.create({
			id,
			owner: owner(a),
			caller,
			userId: c.userId,
			groupId: c.groupId,
			operation: c.operation,
			seconds: c.seconds ?? 0,
			createdAt: Date.now(),
			state: "pending"
		}));
		let state = "skipped";
		const authorized = () => available(a) && mayManage(caller) && !protectedMember();
		try {
			const role = authorized() ? await actions.role(c).catch(() => "unknown") : "unknown";
			if (ordinaryMember(role) && authorized()) {
				markMute(c, c.userId);
				state = "unconfirmed";
				if (await actions.execute(c)) state = "confirmed";
			}
		} finally {
			await write(() => events.update({ state }, { where: { id } }));
			refreshGroup(a, c.groupId);
		}
		if (!mayManage(caller)) throw Error("调用插件未授权");
		return {
			requestId: c.requestId,
			state
		};
	})().finally(() => operations.delete(id));
	operations.set(id, task);
	return task;
}
async function settleOperations() {
	await Promise.allSettled(operations.values());
}
const versions = /* @__PURE__ */ new Map();
function activityVersion(a, g, u) {
	return versions.get(hash(key(a, "members", g), u)) ?? 0;
}
function clearVersions() {
	versions.clear();
}
const active = /* @__PURE__ */ new Map();
function recordActivity(a, g, u, name) {
	if (!collecting("activity") || !validId(g) || !validId(u)) return;
	const groupKey = key(a, "members", g), id = hash(groupKey, u);
	versions.set(id, (versions.get(id) ?? 0) + 1);
	active.set(id, {
		id,
		owner: owner(a),
		groupKey,
		userId: u,
		name,
		lastSeen: Date.now()
	});
}
async function flushActivity() {
	const rows = [...active.values()];
	if (!rows.length) return;
	const { activity } = await sql();
	await write(async () => {
		for (let i = 0; i < rows.length; i += 200) await activity.bulkCreate(rows.slice(i, i + 200), { updateOnDuplicate: ["name", "lastSeen"] });
		for (const row of rows) if (active.get(row.id) === row) active.delete(row.id);
	});
}

export { actions, activityVersion, clearVersions, flushActivity, mayManage, moderate, recordActivity, settleOperations };