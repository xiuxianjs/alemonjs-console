import { key, owner } from "../../infrastructure/storage.js";

// src/features/contacts/qq-sync.ts
const guilds = /* @__PURE__ */ new Set();
function noteGuild(a) {
	const id = owner(a);
	if (guilds.has(id)) return false;
	guilds.add(id);
	return true;
}
const seenGuild = (a) => guilds.has(owner(a));
const accounts = /* @__PURE__ */ new Map();
const targets = /* @__PURE__ */ new Map();
function memberDue(a, groupId, now = Date.now()) {
	return (accounts.get(owner(a))?.until ?? 0) <= now && (targets.get(key(a, "members", groupId))?.until ?? 0) <= now;
}
function memberStatus(a) {
	const state = accounts.get(owner(a));
	if (state?.failures) return {
		failures: state.failures,
		until: state.until,
		reason: state.reason
	};
}
function memberResult(a, groupId, error, now = Date.now()) {
	const id = owner(a);
	const target = key(a, "members", groupId);
	const state = accounts.get(id) ?? {
		failures: 0,
		until: 0,
		lastLog: 0,
		suppressed: 0,
		reason: ""
	};
	if (!error) {
		targets.set(target, {
			failures: 0,
			until: now + 6e4
		});
		state.failures = state.until = 0;
	} else {
		const failures = (targets.get(target)?.failures ?? 0) + 1;
		targets.set(target, {
			failures,
			until: now + Math.min(36e5, 6e4 * 2 ** (failures - 1))
		});
		state.failures++;
		state.reason = error;
		if (state.failures >= 3) state.until = now + Math.min(36e5, 6e4 * 2 ** (state.failures - 3));
		if (!state.lastLog || now - state.lastLog >= 3e5) {
			console.warn("[alemonjs-console] QQ 成员名单刷新失败", a.botId, error, "同类失败次数", state.suppressed + 1);
			state.lastLog = now;
			state.suppressed = 0;
		} else state.suppressed++;
	}
	accounts.set(id, state);
	if (targets.size > 4096) {
		for (const [k, v] of targets) if (v.until <= now) targets.delete(k);
		while (targets.size > 4096) targets.delete(targets.keys().next().value);
	}
}
function resetQQSync() {
	guilds.clear();
	accounts.clear();
	targets.clear();
}

export { memberDue, memberResult, memberStatus, noteGuild, resetQQSync, seenGuild };