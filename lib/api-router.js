import { socialContacts } from "./infrastructure/social-contacts.js";
import { history, pairReader, previews, readThrough, readerIdentity } from "./features/contacts/chat.js";
import { routable } from "./infrastructure/routing.js";
import { requestAccounts } from "./features/contacts/social-requests.js";
import { knownDirectory, mergedDirectory } from "./features/contacts/manual.js";
import { cardSources } from "./panel-access.js";
import { directoryAccess, panelEndpoints, registerOperations } from "./operations.js";
import { renderCard } from "./features/groups/render.js";
import { list, sync } from "./features/contacts/index.js";
import { platform } from "./infrastructure/platform.js";
import { account, read, savedAccounts, validId, withActivity } from "./infrastructure/storage.js";
import { recentEnabled } from "./app/lifecycle.js";
import "./features/groups/cards.js";
import { call, groupActions, operations } from "./features/groups/api.js";
import { joinInbox, knownGroups } from "./features/groups/records.js";
import { socialCapabilities } from "alemonjs";
import { registerPanelRoutes, requirePanelSession } from "alemonjs/panel";
import Router$1 from "koa-router";

// src/api-router.ts
async function panelDirectory(a, kind, delivery) {
	if (!delivery) return kind === "groups" && a.platform === "qq-bot" ? knownDirectory(a, kind, void 0, void 0, true) : mergedDirectory(a, kind);
	const snapshot = await knownDirectory(a, kind, void 0, void 0, true);
	return {
		...snapshot,
		total: snapshot.items.length,
		stats: socialContacts.summarize(snapshot.items)
	};
}
const koaRouter = new Router$1();
const actionLabels = {
	ban: "拉黑",
	unban: "解除拉黑",
	muteAll: "全员禁言",
	unmuteAll: "解除全员禁言",
	rename: "修改名称",
	card: "修改名片",
	title: "设置头衔",
	grantAdmin: "授予管理员",
	revokeAdmin: "撤销管理员",
	promote: "设为管理员",
	demote: "撤销管理员",
	adminTitle: "管理员头衔",
	kick: "移出成员",
	timeout: "限时禁言",
	clearTimeout: "解除禁言",
	voiceMute: "关闭麦克风",
	voiceUnmute: "解除麦克风禁言",
	createRole: "创建身份组",
	renameRole: "修改身份组",
	deleteRole: "删除身份组",
	assignRole: "分配身份组",
	removeRole: "移除身份组",
	createChannel: "创建频道",
	renameChannel: "修改频道",
	deleteChannel: "删除频道",
	pin: "置顶消息",
	unpin: "取消置顶",
	deleteMessage: "删除消息"
};
const multiplexed = /* @__PURE__ */ new Set(["platformAction", "communityAction"]);
const groupRoutes = {
	"POST /api/groups/joinInbox": "groups.listJoinRequests",
	"POST /api/groups/knownGroups": "view.moderation",
	"POST /api/groups/previewReport": "groups.getGroupReport",
	"POST /api/groups/previewCard": "groups.getGroupCard"
};
for (const method of Object.keys(groupActions)) groupRoutes["POST /api/groups/" + method] = method === "getGroupCapabilities" || multiplexed.has(method) ? "view.moderation" : "groups." + method;
const permissions = {};
function declare(group, labels) {
	for (const [id, label] of Object.entries(labels)) permissions[id] = {
		label,
		group
	};
}
declare("页面与数据", {
	"view.push": "通讯录快捷推送入口（不含名单读取）",
	"view.commands": "自定义指令",
	"view.app-commands": "应用指令与权限",
	"view.assets": "素材与画布预览",
	"view.recent": "最近会话",
	"view.chat": "读取聊天记录正文",
	"view.workflows": "工作流",
	"view.events": "事件响应",
	"view.friends": "好友列表",
	"view.groups": "群组与成员",
	"view.requests": "申请列表",
	"view.runtime": "运行状态、账号、应用与今日汇总",
	"view.statistics": "消息、活跃用户与指令统计",
	"view.moderation": "群管中心与群列表"
});
declare("自动化", {
	"flow-history": "查看执行记录",
	"flow-preview": "试运行工作流"
});
declare("推送", {
	"push.manageLists": "管理推送分组和标签",
	"push.manageRate": "管理账号推送频率",
	"push.deletePushHistory": "删除已结束的推送记录",
	"push.history": "查看推送记录",
	"push.createDirectoryPush": "全量推送（需创建推送和对应通讯录读取权限）"
});
declare("指令与素材", {
	rules: "编辑指令",
	"rules-import": "导入指令（同时选择编辑指令，新增素材需上传权限）",
	"rules-export": "导出指令",
	permission: "设置指令权限",
	upload: "上传素材"
});
declare("自动化", {
	"event-reply": "编辑事件响应",
	"events-import": "导入事件响应（需查看和编辑事件响应，新增素材需上传权限）",
	"events-export": "导出事件响应（需查看事件响应）",
	workflows: "编辑工作流",
	"rotate-hook": "重置回调令牌"
});
declare("通讯录与申请", {
	"contacts.export": "导出通讯录、分组与标签",
	"contacts.import": "批量识别 ID、导入通讯录和管理人工名单",
	"contacts.sync": "同步通讯录",
	"social.decide": "审批申请",
	"social.deleteFriend": "删除好友"
});
declare("推送", {
	"push.createPush": "创建推送",
	"push.cancelPush": "取消推送",
	"push.retryPush": "重试推送"
});
declare("群聊操作", {
	"social.rename": "修改群名",
	"social.kick": "移出成员",
	"social.leave": "退出群聊",
	"social.mute": "禁言成员",
	"social.admin": "设置管理员",
	"social.card": "修改群名片"
});
for (const [key, spec] of Object.entries(groupActions)) if (key !== "getGroupCapabilities") permissions["groups." + key] = {
	group: spec.effect === "write" ? "群管理" : "群管数据",
	label: spec.description
};
for (const method of multiplexed) {
	const group = method === "platformAction" ? "平台群操作" : "社区操作";
	permissions["groups." + method] = {
		group,
		label: "全部" + group
	};
	const schema = groupActions[method].inputSchema;
	for (const action of schema.properties.action.enum) permissions["groups." + method + "." + action] = {
		group,
		label: actionLabels[action] ?? action
	};
}
registerPanelRoutes(koaRouter, {
	...panelEndpoints,
	...groupRoutes,
	"GET /api/assets/:id": "view.assets"
}, permissions);
registerOperations(koaRouter);
async function remote(task) {
	try {
		return await task;
	} catch (error) {
		if (error?.status) throw error;
		throw Object.assign(/* @__PURE__ */ new Error("平台通讯录查询失败"), { status: 502 });
	}
}
koaRouter.post("/api/chat-read", async (ctx) => {
	ctx.set("Cache-Control", "no-store");
	const reject = (status, message = "阅读请求无效") => {
		ctx.status = status;
		ctx.body = {
			code: status,
			message,
			data: null
		};
	};
	const authorize = () => {
		requirePanelSession(ctx, "view.recent");
		return requirePanelSession(ctx, "view.chat");
	};
	const actor = authorize();
	if (ctx.query.kind === "chat-sync") {
		if (actor.administrator) return reject(403);
		const code = ctx.get("X-Chat-Link").trim();
		if (code.length > 64) return reject(400);
		const data = await pairReader(actor, code, authorize);
		if (!data) return reject(409, "同步码无效或已过期");
		authorize();
		ctx.body = { data };
		return;
	}
	const { address, through } = ctx.query;
	if (ctx.query.kind !== "chat-read" || typeof address !== "string" || address.length > 4096 || typeof through !== "string" || !/^\d{13}-[a-f0-9]{64}$/.test(through)) return reject(400);
	let room;
	try {
		room = JSON.parse(address);
	} catch {
		return reject(400);
	}
	if (!room?.platform || !room.botId || !room.id || !["group", "user"].includes(room.scope)) return reject(400);
	const marked = await readThrough(room, await readerIdentity(actor), through, authorize);
	authorize();
	ctx.body = { data: { marked } };
});
koaRouter.all("/api/contacts", async (ctx) => {
	ctx.set("Cache-Control", "no-store");
	try {
		if (ctx.method === "GET" && ctx.query.kind === "chat") {
			const authorize = () => {
				requirePanelSession(ctx, "view.recent");
				return requirePanelSession(ctx, "view.chat");
			};
			authorize();
			const { address, before } = ctx.query;
			if (typeof address !== "string" || address.length > 4096 || before && (typeof before !== "string" || !/^\d{13}-[a-f0-9]{64}$/.test(before))) return ctx.throw(400);
			let room;
			try {
				room = JSON.parse(address);
			} catch {
				return ctx.throw(400);
			}
			if (!room?.platform || !room.botId || !room.id || !["group", "user"].includes(room.scope)) return ctx.throw(400);
			const { q = "", sender = "" } = ctx.query;
			if (typeof q !== "string" || q.length > 128 || typeof sender !== "string" || sender.length > 256) return ctx.throw(400);
			const around = ctx.query.around ?? "";
			if (typeof around !== "string" || around && !/^\d{13}-[a-f0-9]{64}$/.test(around)) return ctx.throw(400);
			const { direction = "", category = "" } = ctx.query;
			if (typeof direction !== "string" || ![
				"",
				"mine",
				"others"
			].includes(direction) || typeof category !== "string" || ![
				"",
				"图片/视频",
				"表情",
				"文件",
				"链接",
				"语音"
			].includes(category)) return ctx.throw(400);
			const after = ctx.query.after ?? "";
			if (typeof after !== "string" || after && (!/^\d{13}-[a-f0-9]{64}$/.test(after) || before || around || q || sender || direction || category)) return ctx.throw(400);
			const data = await history(room, String(before || ""), q.trim(), sender, around, direction, category, after);
			authorize();
			ctx.body = { data };
			return;
		}
		if (ctx.method === "GET" && ctx.query.kind === "accounts") {
			if (ctx.query.requests === "true") {
				requirePanelSession(ctx, "view.requests");
				const data = await requestAccounts();
				requirePanelSession(ctx, "view.requests");
				ctx.body = { data };
				return;
			}
			directoryAccess(ctx, true);
			const accounts = await savedAccounts();
			directoryAccess(ctx, true);
			ctx.body = { data: accounts.map((a) => ({
				...a,
				features: socialCapabilities(a.platform).features.filter((k) => [
					"friends",
					"groups",
					"members"
				].includes(k))
			})) };
			return;
		}
		const recentScope = ctx.query.recentScope;
		if (recentScope !== void 0 && recentScope !== "group" && recentScope !== "user") return ctx.throw(400);
		const { kind, groupId = "", platform: platform$1, botId, search = "", offset = "0", limit = "50" } = ctx.query;
		if (typeof groupId !== "string" || kind === "members" && !validId(groupId)) return ctx.throw(400);
		if (kind !== "members" && kind !== "friends" && kind !== "groups" && kind !== "recent") return ctx.throw(400);
		if (typeof search !== "string" || typeof platform$1 !== "string" || typeof botId !== "string" || !botId || !platform$1 || platform$1.length > 256 || botId.length > 256 || search.length > 256 || !/^\d+$/.test(String(offset)) || !Number.isSafeInteger(Number(offset)) || !Number.isInteger(Number(limit)) || Number(limit) < 1 || Number(limit) > 200) return ctx.throw(400);
		const authorize = () => {
			const session = requirePanelSession(ctx, kind === "members" ? "view.groups" : "view." + kind);
			if (ctx.method === "POST") requirePanelSession(ctx, "contacts.sync");
			return session;
		};
		authorize();
		const a = account({
			platform: platform$1,
			botId
		});
		if (ctx.method === "POST") {
			if (kind === "recent") return ctx.throw(405);
			const bots = await remote(platform.social({
				op: "bots",
				refresh: true
			}));
			if (!bots.find((b) => b.Platform === a.platform && String(b.BotId) === a.botId)?.features.includes(kind) || !routable(bots, a.platform, a.botId)) return ctx.throw(409);
			authorize();
			const synced = await sync({
				...a,
				groupId
			}, kind, async () => {
				const batch = await remote(platform.fetchList(a, kind, groupId, authorize));
				authorize();
				return batch;
			}, authorize, "panel");
			const snapshot = kind === "members" ? synced : await panelDirectory(a, kind, ctx.query.delivery === "1");
			ctx.body = { data: kind === "members" ? {
				...snapshot,
				items: await withActivity(a, groupId, snapshot.items)
			} : snapshot };
		} else if (ctx.method === "GET" && ctx.query.all === "1") {
			const snapshot = kind === "friends" || kind === "groups" ? await panelDirectory(a, kind, ctx.query.delivery === "1") : await read(a, kind, groupId);
			ctx.body = { data: kind === "members" ? {
				...snapshot,
				items: await withActivity(a, groupId, snapshot.items)
			} : snapshot };
		} else if (ctx.method === "GET") ctx.body = { data: {
			...await list(kind, {
				...a,
				groupId,
				search,
				recentScope,
				offset: Number(offset),
				limit: Number(limit)
			}, true),
			recentEnabled: recentEnabled()
		} };
		else ctx.throw(405);
		if (kind === "recent" && ctx.query.previews === "1") {
			requirePanelSession(ctx, "view.chat");
			const snapshot = ctx.body.data;
			snapshot.previews = await previews(a, snapshot.items.slice(0, 200), await readerIdentity(authorize()));
			requirePanelSession(ctx, "view.chat");
		}
		const session = authorize();
		if (a.platform === "qq-bot" && !session.administrator) {
			const items = ctx.body.data.items;
			for (const item of items) {
				const group = item.reach?.qqGroup;
				if (!group) continue;
				if (!session.actions.includes("groups.getGroupInfo")) {
					delete group.owner;
					delete group.tags;
					delete group.memo;
				}
				if (!session.actions.includes("groups.getGroupBotInfo")) {
					delete group.role;
					delete group.joinedAt;
				}
			}
		}
	} catch (error) {
		const status = error.status || 503;
		ctx.status = status;
		ctx.body = { message: status === 401 ? "登录已失效" : status === 409 ? "账号离线、能力不支持或无法区分多个账号" : status === 400 ? "参数无效" : "读取失败，请检查平台连接及存储配置" };
	}
});
koaRouter.post("/api/groups/:method", async (ctx) => {
	ctx.set("Cache-Control", "no-store");
	try {
		const method = ctx.params.method;
		requirePanelSession(ctx, "view.moderation");
		if (method === "knownGroups") {
			ctx.body = { data: await knownGroups() };
			return;
		}
		if (method !== "joinInbox" && method !== "previewCard" && method !== "previewReport" && !Object.hasOwn(operations, method)) return ctx.throw(404);
		if (!ctx.is("application/json")) return ctx.throw(400);
		let value = ctx.request.body;
		if (value === void 0) {
			let size = 0;
			const chunks = [];
			for await (const chunk of ctx.req) {
				size += chunk.length;
				if (size > 524288) return ctx.throw(413);
				chunks.push(Buffer.from(chunk));
			}
			value = JSON.parse(Buffer.concat(chunks).toString());
		}
		if (!value || typeof value !== "object" || Array.isArray(value)) return ctx.throw(400);
		const authorize = () => {
			const actor = requirePanelSession(ctx, groupRoutes["POST /api/groups/" + method] ?? "groups." + method);
			if ([
				"getGroupCard",
				"previewCard",
				"sendGroupCard"
			].includes(method)) {
				requirePanelSession(ctx, "groups.getGroupCard");
				const view = value.view;
				if (typeof view !== "string" || !Object.hasOwn(cardSources, view)) return ctx.throw(400);
				for (const key of cardSources[view]) requirePanelSession(ctx, "groups." + key);
			}
			if (!multiplexed.has(method) || actor.administrator || actor.actions.includes("groups." + method)) return actor;
			const action = value.action;
			if (typeof action !== "string") return ctx.throw(403);
			return requirePanelSession(ctx, "groups." + method + "." + action);
		};
		const actor = authorize();
		if (method === "joinInbox") {
			const data = await joinInbox(account(value), value.offset ?? 0);
			authorize();
			ctx.body = { data };
			return;
		}
		if (method === "previewReport") {
			const { card } = await call("getGroupReport", value, "console", authorize);
			const image = await renderCard(card, "群聊互动", "png", value.platform);
			authorize();
			ctx.type = "image/png";
			ctx.body = image;
			return;
		}
		if (method === "previewCard") {
			const card = await call("getGroupCard", value, "console", authorize);
			ctx.set("Cache-Control", "no-store");
			ctx.type = "image/png";
			const image = await renderCard(card, "群聊管理", "png", value.platform);
			authorize();
			ctx.body = image;
			return;
		}
		ctx.body = { data: await call(method, value, "console:" + actor.id.slice(0, 24), authorize) };
	} catch (error) {
		const e = error;
		ctx.status = e.status ?? 400;
		ctx.body = { message: ctx.status === 401 ? "请重新登录" : e.name === "Error" && /^[\u4e00-\u9fff]/.test(e.message) ? e.message : "操作未完成，请核对参数及服务状态" };
	}
});

export { koaRouter };