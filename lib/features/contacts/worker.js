import { scheduleQQGroups, stopQQGroups } from "./qq-groups.js";
import { pruneMessages } from "../statistics/messages.js";
import { ambiguous } from "../../infrastructure/routing.js";
import { pruneRequests } from "./social-requests.js";
import { pruneReports } from "./report-schedule.js";
import { pruneNotifications } from "./notification-history.js";
import { describe, getContactSyncStatus, policyFor, pruneHistory, readPolicies, states } from "./policy.js";
import { sql } from "../../infrastructure/sql.js";
import { config } from "../../app/config.js";
import { account, key, owner, read, savedAccounts, validId } from "../../infrastructure/storage.js";
import { friends, groups, platform } from "../../infrastructure/platform.js";
import { syncBatch } from "./index.js";
import { socialCapabilities, socialPlatforms } from "alemonjs";
import { setTimeout as setTimeout$1 } from "node:timers/promises";

// src/features/contacts/worker.ts
const known = /* @__PURE__ */ new Map();
const active = /* @__PURE__ */ new Set();
const rosterPlatforms = /* @__PURE__ */ new Set();
const offline = /* @__PURE__ */ new Set();
const addressed = /* @__PURE__ */ new Set();
const forceFriend = /* @__PURE__ */ new Set();
let housekeeping;
let ticking;
let lastSweep = 0;
const pending = /* @__PURE__ */ new Map();
let controller;
let next;
let polling;
let retry;
let running;
function add(input, live) {
	const a = account(input);
	if (!socialPlatforms.includes(a.platform)) return;
	const id = owner(a);
	known.set(id, a);
	if (live && !offline.has(id)) active.add(id);
	return id;
}
function available(a) {
	if (!active.has(owner(a))) return false;
	if (!ambiguous(a.platform)) return true;
	const live = [...known].filter(([id, bot]) => bot.platform === a.platform && active.has(id));
	return live.length === 1 || a.platform === "onebot" && live.every(([id]) => addressed.has(id));
}
function routingBlocked(a) {
	return active.has(owner(a)) && !available(a);
}
function schedule() {
	if (!controller || next || running || !pending.size) return;
	next = setTimeout(() => {
		next = void 0;
		running = processQueue(controller.signal).catch(() => console.warn("[alemonjs-console] 同步队列异常")).finally(() => {
			running = void 0;
			schedule();
		});
	}, 300).unref();
}
function enqueue(id, groupId) {
	const targets = pending.get(id) ?? /* @__PURE__ */ new Set();
	if (!groupId) {
		targets.clear();
		targets.add("*");
	} else if (!targets.has("*")) targets.add(groupId);
	pending.set(id, targets);
	schedule();
}
function observe(a, event, groupId) {
	if (!controller) return;
	const first = !active.has(owner(a));
	const id = add(a, true);
	if (!id) return;
	if (first || event === "connection.ready") enqueue(id);
	else if (event === "private.friend.add") {
		forceFriend.add(id);
		if (!pending.has(id)) pending.set(id, /* @__PURE__ */ new Set());
		schedule();
	} else if ([
		"member.add",
		"member.remove",
		"member.update"
	].includes(event)) enqueue(id, validId(groupId) ? groupId : void 0);
}
function refreshGroup(a, groupId) {
	if (controller && available(a)) enqueue(owner(a), groupId);
}
async function scan(signal, probe = false) {
	const seen = new Set(active);
	const found = await platform.discover().catch(() => []);
	if (signal.aborted) return;
	reconcileAccounts(found);
	for (const [id, a] of known) {
		if (probe && (!active.has(id) || seen.has(id))) continue;
		if (probe && !blocked(a)) enqueue(id);
	}
}
function blocked(a) {
	return offline.has(owner(a)) || ambiguous(a.platform) && !available(a);
}
function reconcileAccounts(found) {
	for (const bot of found) if (ambiguous(bot.platform)) rosterPlatforms.add(bot.platform);
	for (const [id, bot] of known) {
		if (!rosterPlatforms.has(bot.platform)) continue;
		offline.add(id);
		active.delete(id);
		addressed.delete(id);
	}
	for (const bot of found) {
		const key = owner(account(bot));
		if (bot.ready) offline.delete(key);
		else if (bot.ready === false) {
			offline.add(key);
			active.delete(key);
		}
		const id = add(bot, bot.ready);
		if (id && bot.ready && bot.canRouteByBotId) addressed.add(id);
	}
}
async function queueDue(signal, now = Date.now()) {
	const [book, status] = await Promise.all([readPolicies(), states()]);
	if (signal.aborted) return;
	for (const [id, a] of known) {
		if (blocked(a)) continue;
		scheduleQQGroups(a, book, () => available(a) && !blocked(a), signal);
		if (["friends", "groups"].some((kind) => {
			if (!(kind === "friends" ? friends : groups).has(a.platform)) return false;
			const p = policyFor({
				...a,
				kind
			}, book).effective;
			const s = status.get(key(a, kind))?.state;
			return p.enabled && (!s || (describe(s, p).nextAt ?? Infinity) <= now);
		}) && !pending.has(id)) pending.set(id, /* @__PURE__ */ new Set());
	}
	schedule();
}
function wakeSync() {
	if (controller) tick(controller.signal);
}
function tick(signal) {
	if (signal.aborted) return;
	if (!ticking) ticking = queueDue(signal).catch(() => console.warn("[alemonjs-console] 同步排期读取失败")).finally(() => {
		ticking = void 0;
	});
	if (!housekeeping && Date.now() - lastSweep >= 36e5) {
		lastSweep = Date.now();
		housekeeping = Promise.allSettled([
			pruneHistory(),
			pruneNotifications(),
			pruneReports(),
			pruneRequests(),
			pruneMessages()
		]).then((results) => {
			if (results[0].status === "rejected") console.warn("[alemonjs-console] 同步记录清理失败");
			if (results[4].status === "rejected") console.warn("[alemonjs-console] 消息统计清理失败");
			if (results[3].status === "rejected") console.warn("[alemonjs-console] 申请清理失败");
			if (results[2].status === "rejected") console.warn("[alemonjs-console] 报表清理失败");
			if (results[1].status === "rejected") console.warn("[alemonjs-console] 通知记录清理失败");
		}).finally(() => {
			housekeeping = void 0;
		});
	}
}
async function processQueue(signal) {
	while (!signal.aborted && pending.size) {
		const [id, targets] = pending.entries().next().value;
		pending.delete(id);
		const a = known.get(id);
		if (!groups.has(a.platform) && !friends.has(a.platform)) continue;
		function check() {
			signal.throwIfAborted();
			if (blocked(a)) throw Error("无法确定账号");
		}
		if (blocked(a)) continue;
		const ordinary = /* @__PURE__ */ new Set();
		if (a.platform === "qq-bot") {
			const { rooms } = await sql();
			for (const row of await rooms.findAll({
				where: {
					platform: a.platform,
					botId: a.botId
				},
				attributes: ["groupId"]
			})) ordinary.add(String(row.get("groupId")));
		}
		async function run(kind, groupId) {
			try {
				check();
				return await syncBatch({
					...a,
					groupId
				}, kind, () => platform.fetchList(a, kind, groupId, check, !!groupId && ordinary.has(groupId)), check);
			} catch {
				if (!signal.aborted) console.warn("[alemonjs-console]", a.platform, kind, "同步失败，保留上次数据");
			}
		}
		const forced = targets.delete("*");
		const friendEvent = forceFriend.delete(id);
		const ready = async (kind, event) => {
			const s = await getContactSyncStatus({
				...a,
				kind
			});
			return s.enabled && ((s.nextAt ?? Infinity) <= Date.now() || event && !s.failures);
		};
		if (friends.has(a.platform) && await ready("friends", forced || friendEvent)) await run("friends");
		if (!groups.has(a.platform) || signal.aborted) continue;
		const groupStatus = await getContactSyncStatus({
			...a,
			kind: "groups"
		});
		if (!groupStatus.enabled) continue;
		if ((groupStatus.nextAt ?? Infinity) <= Date.now() || forced && !groupStatus.failures) {
			const result = await run("groups");
			if (!result && !ordinary.size) continue;
			targets.clear();
			for (const groupId of result?.groupIds ?? []) targets.add(groupId);
			for (const id of ordinary) targets.add(id);
		} else {
			if (!targets.size) continue;
			const previous = await read(a, "groups");
			if ([...targets].some((g) => !ordinary.has(g) && !previous.items.some((r) => r.id === g))) {
				const refreshed = groupStatus.failures ? void 0 : await run("groups");
				const valid = new Set(refreshed?.groupIds ?? previous.items.map((row) => row.id));
				for (const g of targets) if (!ordinary.has(g) && !valid.has(g)) targets.delete(g);
			}
		}
		if (!socialCapabilities(a.platform).members) continue;
		for (const groupId of targets) {
			if (signal.aborted) break;
			await run("members", groupId);
			if (targets.size > 1) await setTimeout$1(250, void 0, { signal }).catch(() => {});
		}
	}
}
let scanning;
async function startWorker() {
	if (controller) return;
	const settings = config(), saved = await savedAccounts();
	for (const a of saved) add(a, false);
	for (const { scope, state } of (await states()).values()) if (state.failures) add(scope, false);
	for (const a of settings.syncAccounts ?? []) add(a, !ambiguous(a.platform));
	controller = new AbortController();
	const { signal } = controller;
	const poll = (probe = false) => {
		if (scanning) {
			if (!probe) scanning.then(() => {
				if (!signal.aborted) poll();
			});
			return;
		}
		if (!signal.aborted) scanning = scan(signal, probe).catch(() => console.warn("[alemonjs-console] 账号探测失败")).finally(() => {
			if (!probe) tick(signal);
			scanning = void 0;
		});
	};
	poll();
	retry = setInterval(() => poll(true), 3e4).unref();
	polling = setInterval(() => tick(signal), 5e3).unref();
}
async function stopWorker() {
	controller?.abort();
	controller = void 0;
	clearTimeout(next);
	next = void 0;
	clearInterval(polling);
	clearInterval(retry);
	await Promise.allSettled([
		running,
		scanning,
		ticking,
		housekeeping
	]);
	await stopQQGroups();
	lastSweep = 0;
	forceFriend.clear();
	pending.clear();
	known.clear();
	active.clear();
	rosterPlatforms.clear();
	offline.clear();
	addressed.clear();
}

export { available, observe, queueDue, reconcileAccounts, refreshGroup, routingBlocked, startWorker, stopWorker, wakeSync };