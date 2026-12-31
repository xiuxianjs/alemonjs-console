import { listSocialRequests } from "./social-requests.js";
import { social } from "./management.js";
import { config } from "../../app/config.js";
import { account, hash, owner, validId } from "../../infrastructure/storage.js";
import { pushCall } from "./push.js";
import { sql } from "../../infrastructure/sql.js";
import { platform } from "../../infrastructure/platform.js";
import { mayManage } from "../moderation/index.js";
import { sync } from "./index.js";
import { available, routingBlocked } from "./worker.js";
import { ResultCode, socialCapabilities, useGuildDirectory } from "alemonjs";

// src/features/contacts/social.ts
const jobs = /* @__PURE__ */ new Set();
let active = false;
function enableSocial() {
	active = true;
}
async function drainSocial() {
	active = false;
	await Promise.allSettled([...jobs]);
}
function allowed(caller) {
	const apps = config().pushers;
	return !!caller && Array.isArray(apps) && apps.includes(caller);
}
function online(a) {
	if (!available(a)) throw Error("机器人离线或账号不唯一");
}
const key = (a, caller, id) => hash(owner(a), caller, id);
async function push(input, caller) {
	const a = account(input);
	const { text, requestId, scope, id: target, guildId, topic } = input;
	if (!allowed(caller) || !validId(requestId) || input.confirm !== true || typeof text !== "string" || !text.trim() || text.length > 4e3) throw Error("推送未授权或参数无效");
	const to = {
		scope,
		id: target,
		guildId,
		topic
	};
	const { pushes } = await sql();
	const previous = await pushes.findByPk(key(a, caller, requestId));
	if (previous) {
		if (previous.get("fingerprint") !== hash(scope, target, guildId, topic, text)) throw Error("推送编号冲突");
		return {
			requestId,
			state: String(previous.get("state"))
		};
	}
	const result = await pushCall("createPush", {
		...a,
		targets: [to],
		blocks: [{
			type: "text",
			text
		}],
		requestId,
		confirm: true
	}, caller);
	return {
		requestId,
		state: result.state === "sending" ? "pending" : result.state
	};
}
const socialOps = {
	async listSocialRequests(input, caller) {
		if (!mayManage(caller)) throw Error("未授权");
		const page = await listSocialRequests(input);
		if (!mayManage(caller)) throw Error("未授权");
		return page;
	},
	async decideSocialRequest(input, caller) {
		const authorize = () => {
			if (!mayManage(caller)) throw Error("未授权");
		};
		authorize();
		const a = account(input);
		return await social({
			op: "decide",
			bot: JSON.stringify([a.platform, a.botId]),
			id: input.id,
			value: input.approve,
			confirm: input.confirm
		}, authorize, caller);
	},
	async getSocialCapabilities(input) {
		const a = account(input);
		const { features, friendKind, groupKind, partial } = socialCapabilities(a.platform);
		return {
			...a,
			features,
			friendKind,
			groupKind,
			partial,
			online: available(a),
			routingBlocked: routingBlocked(a)
		};
	},
	async syncContacts(input, caller) {
		const a = account(input);
		const { kind, groupId } = input;
		if (!mayManage(caller) || ![
			"friends",
			"groups",
			"members"
		].includes(kind) || !socialCapabilities(a.platform)[kind] || (kind === "members" ? !validId(groupId) : groupId !== void 0)) throw Error("不支持此同步或未授权");
		online(a);
		const check = () => {
			if (!mayManage(caller)) throw Object.assign(Error("同步授权已失效"), { name: "AbortError" });
			online(a);
		};
		const s = await sync(input, kind, () => platform.fetchList(a, kind, groupId, check), check, "plugin", caller);
		check();
		return {
			total: s.items.length,
			updatedAt: s.updatedAt,
			partial: !!s.partial
		};
	},
	async listPushChannels(input) {
		const a = account(input);
		online(a);
		if (!validId(input.guildId) || !socialCapabilities(a.platform).channels) throw Error("账号不支持查询频道");
		const r = await useGuildDirectory({
			Platform: a.platform,
			BotId: a.botId,
			GuildId: input.guildId
		})[0].channels();
		if (r.code !== ResultCode.Ok || !r.data) throw Error("无法读取文字频道");
		return {
			partial: r.data.partial,
			items: r.data.items.filter((x) => x.text).map(({ id, name }) => ({
				id,
				name
			}))
		};
	},
	pushMessage: push,
	async getPushReceipt(input, caller) {
		if (!allowed(caller) || !validId(input.requestId)) throw Error("未授权");
		const { pushes } = await sql();
		const row = await pushes.findByPk(key(account(input), caller, input.requestId));
		if (row) return {
			requestId: input.requestId,
			state: String(row.get("state"))
		};
		try {
			const record = await pushCall("getPush", input, caller);
			return {
				requestId: input.requestId,
				state: record.state === "sending" ? "pending" : record.state
			};
		} catch (err) {
			if (err.status === 404) return {
				requestId: input.requestId,
				state: "unknown"
			};
			throw err;
		}
	}
};
const text = { type: "string" };
const id = {
	...text,
	minLength: 1,
	maxLength: 256
};
const bool = { type: "boolean" };
const num = { type: "integer" };
const who = {
	platform: id,
	botId: id
};
const receipt = {
	requestId: id,
	state: text
};
function obj(properties, required = Object.keys(properties)) {
	return {
		type: "object",
		additionalProperties: false,
		properties,
		required
	};
}
const meta = {
	listSocialRequests: [
		"读取好友申请和群邀请",
		obj({
			...who,
			history: bool,
			limit: num,
			offset: num
		}, ["platform", "botId"]),
		obj({
			total: num,
			items: {
				type: "array",
				items: obj({
					id,
					time: num,
					kind: text,
					userId: text,
					groupId: text,
					state: text
				})
			}
		})
	],
	decideSocialRequest: [
		"审批好友申请或群邀请",
		obj({
			...who,
			id,
			approve: bool,
			confirm: bool
		}),
		obj({
			id,
			state: text
		})
	],
	getSocialCapabilities: [
		"查询账号的通讯录和主动推送能力",
		obj(who),
		obj({
			...who,
			features: {
				type: "array",
				items: text
			},
			online: bool,
			routingBlocked: bool,
			partial: bool,
			friendKind: text,
			groupKind: text
		})
	],
	syncContacts: [
		"刷新通讯录快照",
		obj({
			...who,
			kind: {
				...text,
				enum: [
					"friends",
					"groups",
					"members"
				]
			},
			groupId: id
		}, [
			"platform",
			"botId",
			"kind"
		]),
		obj({
			total: num,
			updatedAt: num,
			partial: bool
		})
	],
	listPushChannels: [
		"列出服务器可推送的文字频道",
		obj({
			...who,
			guildId: id
		}),
		obj({
			partial: bool,
			items: {
				type: "array",
				items: obj({
					id,
					name: text
				})
			}
		})
	],
	pushMessage: [
		"向明确目标主动推送文字，要求 pushers 授权、确认及唯一请求编号",
		obj({
			...who,
			scope: {
				...text,
				enum: [
					"user",
					"group",
					"channel",
					"direct"
				]
			},
			id,
			guildId: id,
			topic: id,
			text: {
				...text,
				minLength: 1,
				maxLength: 4e3
			},
			requestId: id,
			confirm: bool
		}, [
			"platform",
			"botId",
			"scope",
			"id",
			"text",
			"requestId",
			"confirm"
		]),
		obj(receipt)
	],
	getPushReceipt: [
		"查询本插件的推送回执",
		obj({
			...who,
			requestId: id
		}),
		obj(receipt)
	]
};
const socialActions = Object.fromEntries(Object.keys(meta).map((method) => {
	const [description, inputSchema, outputSchema] = meta[method];
	return [method, {
		description,
		inputSchema,
		outputSchema,
		effect: method === "pushMessage" || method === "decideSocialRequest" || method === "syncContacts" ? "write" : "read",
		authorize: (_, { callerApp }) => method === "getSocialCapabilities" || (method === "syncContacts" || method === "listSocialRequests" || method === "decideSocialRequest" ? mayManage(callerApp) : method === "listPushChannels" ? allowed(callerApp) || mayManage(callerApp) : allowed(callerApp)),
		handler: (input, { callerApp }) => {
			if (!active) throw Error("服务未就绪");
			const task = socialOps[method](input, callerApp ?? "").finally(() => jobs.delete(task));
			jobs.add(task);
			return task;
		}
	}];
}));

export { drainSocial, enableSocial, socialActions, socialOps };