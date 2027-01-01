import { connection, forgetConnections } from "./archive.js";
import { memberDue, memberResult, noteGuild, resetQQSync } from "./qq-sync.js";
import { failureReason } from "./sync-log.js";
import { scheduleQQGroups, stopQQGroups } from "./qq-groups.js";
import { ambiguous } from "../../infrastructure/routing.js";
import { pruneMessages } from "../statistics/messages.js";
import { pruneRequests } from "./social-requests.js";
import { pruneReports } from "./report-schedule.js";
import { pruneNotifications } from "./notification-history.js";
import { describe, getContactSyncStatus, policyFor, pruneHistory, readPolicies, states } from "./policy.js";
import { sql } from "../../infrastructure/sql.js";
import { config } from "../../app/config.js";
import { account, hash, key, owner, read, savedAccounts, validId } from "../../infrastructure/storage.js";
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
const forceGroup = /* @__PURE__ */ new Set();
const lastProbe = /* @__PURE__ */ new Map();
function verifyDirectory(a, scope) {
	if (!controller || !available(a)) return;
	const kind = scope === "user" ? "friends" : scope === "group" ? "groups" : void 0;
	if (!kind || !(kind === "friends" ? friends : groups).has(a.platform) || kind === "groups" && a.platform === "qq-bot") return;
	const token = key(a, kind);
	const now = Date.now();
	if ((lastProbe.get(token) ?? 0) + 6e4 > now) return;
	lastProbe.set(token, now);
	requestDirectory(owner(a), kind);
}
function requestDirectory(id, kind) {
	(kind === "friends" ? forceFriend : forceGroup).add(id);
	if (!pending.has(id)) pending.set(id, /* @__PURE__ */ new Set());
	schedule();
}
let housekeeping;
let ticking;
let lastSweep = 0;
const manual = /* @__PURE__ */ new Map();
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
		if (known.get(id)?.platform !== "qq-bot") targets.clear();
		targets.add("*");
	} else if (!targets.has("*") || known.get(id)?.platform === "qq-bot") targets.add(groupId);
	pending.set(id, targets);
	schedule();
}
function observe(a, event, groupId, guild = false) {
	if (!controller) return;
	if (event === "connection.ready") {
		connection(a, true);
		offline.delete(owner(a));
	}
	const first = !active.has(owner(a));
	const id = add(a, true);
	if (!id) return;
	const newGuild = a.platform === "qq-bot" && guild && noteGuild(a);
	if (first || newGuild || event === "connection.ready") enqueue(id);
	if (a.platform === "qq-bot") {
		if (validId(groupId) && [
			"member.add",
			"member.remove",
			"member.update"
		].includes(event)) refreshGroup(a, groupId);
		return;
	}
	if (first || event === "connection.ready") return;
	if (event === "private.friend.add" || event === "private.friend.remove") requestDirectory(id, "friends");
	else if (event === "guild.join" || event === "guild.exit") requestDirectory(id, "groups");
	else if ([
		"member.add",
		"member.remove",
		"member.update"
	].includes(event)) enqueue(id, validId(groupId) ? groupId : void 0);
}
function refreshGroup(a, groupId, explicit = false) {
	if (!controller || !available(a) || !validId(groupId)) return;
	const id = owner(a);
	if (a.platform === "qq-bot") {
		if (!explicit && !memberDue(a, groupId)) return;
		if (explicit) {
			const requested = manual.get(id) ?? /* @__PURE__ */ new Set();
			requested.add(groupId);
			manual.set(id, requested);
		}
	}
	enqueue(id, groupId);
}
async function scan(signal) {
	const seen = new Set(active);
	const found = await platform.discover().catch(() => void 0);
	if (!found) return;
	if (signal.aborted) return;
	reconcileAccounts(found);
	for (const [id, a] of known) if (!seen.has(id) && active.has(id) && !blocked(a)) enqueue(id);
}
function blocked(a) {
	return offline.has(owner(a)) || (a.platform === "qq-bot" || ambiguous(a.platform)) && !available(a);
}
function reconcileAccounts(found) {
	for (const bot of found) if (ambiguous(bot.platform)) rosterPlatforms.add(bot.platform);
	const present = new Set(found.map((bot) => owner(account(bot))));
	for (const [id, bot] of known) {
		if (!rosterPlatforms.has(bot.platform)) continue;
		if (!present.has(id)) connection(bot, false);
		offline.add(id);
		active.delete(id);
		addressed.delete(id);
	}
	for (const bot of found) {
		const key = owner(account(bot));
		if (typeof bot.ready === "boolean") connection(account(bot), bot.ready);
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
			return p.enabled && (describe(s ?? {
				failures: 0,
				attempt: 0
			}, p, {
				...a,
				kind
			}).nextAt ?? Infinity) <= now;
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
		const requested = manual.get(id);
		manual.delete(id);
		if (blocked(a)) continue;
		async function run(kind, groupId, ordinary = false) {
			try {
				check();
				const result = await syncBatch({
					...a,
					groupId
				}, kind, () => platform.fetchList(a, kind, groupId, check, ordinary), check);
				if (a.platform === "qq-bot" && groupId) memberResult(a, groupId);
				return result;
			} catch (error) {
				if (signal.aborted) return;
				if (a.platform === "qq-bot" && groupId) memberResult(a, groupId, failureReason(error));
				else console.warn("[alemonjs-console]", a.platform, a.platform === "qq-bot" ? "频道列表" : kind, failureReason(error), "保留上次数据");
			}
		}
		const forced = targets.delete("*");
		const friendEvent = forceFriend.delete(id);
		const groupEvent = forceGroup.delete(id);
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
		if (a.platform === "qq-bot") {
			if ((groupStatus.nextAt ?? Infinity) <= Date.now()) await run("groups");
			if (!targets.size || signal.aborted) continue;
			const { sets, rooms } = await sql();
			for (const groupId of targets) {
				if (signal.aborted || blocked(a)) break;
				if (!requested?.has(groupId)) {
					if (!groupStatus.directoryEnabled || !memberDue(a, groupId)) continue;
					if (!await sets.findByPk(key(a, "members", groupId), { attributes: ["id"] })) continue;
				}
				await run("members", groupId, !!await rooms.findByPk(hash(a.platform, a.botId, groupId), { attributes: ["id"] }));
				if (targets.size > 1) await setTimeout$1(250, void 0, { signal }).catch(() => {});
			}
			continue;
		}
		if (!groupStatus.enabled) continue;
		const due = (groupStatus.nextAt ?? Infinity) <= Date.now();
		if (due || (forced || groupEvent) && !groupStatus.failures) {
			const result = await run("groups");
			if (!result) continue;
			if (due || forced) {
				targets.clear();
				for (const groupId of result.groupIds) targets.add(groupId);
			}
		} else {
			if (!targets.size) continue;
			const previous = await read(a, "groups");
			if ([...targets].some((g) => !previous.items.some((r) => r.id === g))) {
				const refreshed = groupStatus.failures ? void 0 : await run("groups");
				const valid = new Set(refreshed?.groupIds ?? previous.items.map((row) => row.id));
				for (const g of targets) if (!valid.has(g)) targets.delete(g);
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
		if (!signal.aborted) scanning = scan(signal).catch(() => console.warn("[alemonjs-console] 账号探测失败")).finally(() => {
			if (!probe) tick(signal);
			scanning = void 0;
		});
	};
	poll();
	retry = setInterval(() => poll(true), 3e4).unref();
	polling = setInterval(() => tick(signal), 5e3).unref();
}
async function stopWorker() {
	forgetConnections();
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
	forceGroup.clear();
	lastProbe.clear();
	pending.clear();
	manual.clear();
	resetQQSync();
	known.clear();
	active.clear();
	rosterPlatforms.clear();
	offline.clear();
	addressed.clear();
}

export { available, observe, queueDue, reconcileAccounts, refreshGroup, routingBlocked, startWorker, stopWorker, verifyDirectory, wakeSync };