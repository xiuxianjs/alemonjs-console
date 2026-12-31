import { sql, write } from "../../infrastructure/sql.js";
import { hash } from "../../infrastructure/storage.js";
import { available } from "../contacts/worker.js";
import { getGroupMuteState } from "./access.js";
import { context, groupPlatform } from "./platform.js";
import { group, settings } from "./rules.js";
import { base } from "./records.js";
import { exempt } from "./guard.js";
import { ResultCode, useMember } from "alemonjs";

// src/features/groups/quiz-mute.ts
const temporary = {
	async lookup(g, userId) {
		const item = (await getGroupMuteState(g)).members.find((x) => x.userId === userId);
		return item ? Date.parse(item.expiresAt) : 0;
	},
	async set(g, userId, expires) {
		return (await useMember(context(g))[0].muteMany({
			guildId: g.groupId,
			members: [{
				userId,
				operation: expires ? "add" : "remove",
				expiresAt: expires ? new Date(expires).toISOString() : ""
			}]
		})).code === ResultCode.Ok;
	}
};
async function hold(c) {
	const g = group(c), u = c.userId;
	if (g.platform !== "qq-bot" || !available(g) || !settings(g).rules.muteDuring || exempt(g, u)) return;
	const { logs, challenges } = await sql();
	const expires = Math.floor(c.expiresAt / 1e3) * 1e3;
	if (expires <= Date.now() || await temporary.lookup(g, u) !== 0 || await groupPlatform.role(g, u) !== "member") return;
	const id = hash("quiz-mute", c.id);
	await write(() => logs.create({
		...base(g, id, u, c.name, "验证期间临时禁言"),
		action: "verifyMute",
		actor: "auto",
		expiresAt: expires,
		seconds: Math.ceil((expires - Date.now()) / 1e3),
		state: "processing"
	}));
	let state = "skipped";
	try {
		if (await challenges.count({ where: {
			id: c.id,
			state: "pending"
		} }) && settings(g).rules.muteDuring && !exempt(g, u) && available(g)) {
			state = "unconfirmed";
			if (await temporary.set(g, u, expires)) state = "held";
		}
	} finally {
		await write(() => logs.update({
			state,
			updatedAt: Date.now()
		}, { where: { id } }));
	}
}
const releasing = /* @__PURE__ */ new Set();
async function releaseLog(id) {
	const { logs } = await sql();
	const row = await logs.findOne({ where: {
		id,
		state: "held"
	} });
	if (!row) return;
	const data = row.get(), g = group(data), u = String(data.userId), expires = Number(data.expiresAt);
	let state = "expired";
	if (expires > Date.now()) {
		if (!available(g)) return;
		if (await temporary.lookup(g, u) !== expires) state = "skipped";
		else state = await temporary.set(g, u, 0) ? "released" : "unconfirmed";
	}
	await write(() => logs.update({
		state,
		updatedAt: Date.now()
	}, { where: {
		id: data.id,
		state: "held"
	} }));
}
async function settle(id) {
	if (releasing.has(id)) return;
	releasing.add(id);
	try {
		await releaseLog(id);
	} catch {} finally {
		releasing.delete(id);
	}
}
function release(id) {
	return settle(hash("quiz-mute", id));
}
async function releaseFinished() {
	const { logs, challenges } = await sql();
	const rows = await logs.findAll({
		where: {
			state: "held",
			action: "verifyMute"
		},
		attributes: [
			"id",
			"expiresAt",
			"platform",
			"botId",
			"groupId"
		]
	});
	if (!rows.length) return;
	const pending = await challenges.findAll({
		where: { state: "pending" },
		attributes: ["id"]
	});
	const active = new Set(pending.map((x) => hash("quiz-mute", x.get("id"))));
	for (const row of rows) {
		const id = String(row.get("id"));
		if (!active.has(id) || Number(row.get("expiresAt")) <= Date.now() || !settings(group(row.get())).rules.muteDuring) await settle(id);
	}
}

export { hold, release, releaseFinished, temporary };