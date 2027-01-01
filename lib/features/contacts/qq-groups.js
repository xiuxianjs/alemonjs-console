import { socialContacts } from "../../infrastructure/social-contacts.js";
import { hash, key, owner } from "../../infrastructure/storage.js";
import { context } from "../groups/platform.js";
import { policyFor } from "./policy.js";
import { ResultCode, useGuild } from "alemonjs";
import { setTimeout } from "node:timers/promises";

// src/features/contacts/qq-groups.ts
async function readQQGroup(a, id) {
	const api = useGuild(context({
		...a,
		groupId: id
	}))[0];
	const [profile, state] = await Promise.allSettled([api.info({ guildId: id }), api.botInfo({ guildId: id })]);
	return {
		info: profile.status === "fulfilled" && profile.value.code === ResultCode.Ok ? profile.value.data : null,
		bot: state.status === "fulfilled" && state.value.code === ResultCode.Ok ? state.value.data : null
	};
}
async function refreshQQGroups(a, active, interval, signal, fetchGroup = readQQGroup) {
	if (a.platform !== "qq-bot" || !active()) return;
	const groups = socialContacts.list(a, "groups");
	if (!groups.length) return;
	const { DatabaseSync } = await import("node:sqlite");
	const db = new DatabaseSync("data/alemonjs/contacts.sqlite");
	try {
		db.exec("PRAGMA busy_timeout=1500");
		const directory = key(a, "groups");
		const update = db.prepare("UPDATE contacts SET payload=? WHERE id=? AND directory=? AND botId=? AND payload=?");
		const find = db.prepare("SELECT payload FROM contacts WHERE id=? AND directory=? AND botId=?");
		let failures = 0;
		let due = Date.now() + interval;
		for (const row of groups) {
			if (signal.aborted || !active()) break;
			const id = row.id;
			if (!/^[a-f0-9]{32}$/i.test(id) || row.reach.relation === "removed") continue;
			const last = row.reach.qqGroup?.at || 0;
			const expires = Math.min(last, row.reach.permissionAt || 0) + interval;
			if (last && expires > Date.now()) {
				due = Math.min(due, expires);
				continue;
			}
			const pk = hash(directory, id);
			const at = Date.now();
			const { info, bot } = await fetchGroup(a, id);
			if (signal.aborted || !active()) break;
			const raw = find.get(pk, directory, a.botId)?.payload;
			if (typeof raw !== "string") continue;
			const x = JSON.parse(raw);
			if (x.id !== id || x.relation === "removed" || x.relationAt > at) continue;
			const valid = info?.GuildId === id && typeof info.GuildName === "string";
			const name = valid ? info.GuildName.trim().slice(0, 128) : "";
			const permission = bot?.allowsProactiveMessages ?? bot?.AllowProactiveMessages;
			if (valid && !(x.qqGroup?.at >= at)) {
				if (name && (!x.name || x.name === id || x.name === x.qqGroup?.name)) x.name = name;
				x.qqGroup = {
					at,
					name: name || x.qqGroup?.name || "",
					members: info.MemberCount,
					category: info.Category,
					tags: info.Tags,
					owner: info.GuildOwnerId,
					memo: info.Description,
					role: bot?.role ?? x.qqGroup?.role,
					joinedAt: bot?.joinedAt ?? x.qqGroup?.joinedAt
				};
			}
			if (typeof permission === "boolean" && !(x.permissionAt >= at)) {
				x.permissionAt = at;
				x.proactive = permission ? "yes" : "no";
			}
			update.run(JSON.stringify(x), pk, directory, a.botId, raw);
			failures = valid || typeof permission === "boolean" ? 0 : failures + 1;
			await setTimeout(failures >= 5 ? 5e3 : 400, void 0, { signal });
		}
		return due;
	} finally {
		db.close();
	}
}
const jobs = /* @__PURE__ */ new Map();
const next = /* @__PURE__ */ new Map();
function scheduleQQGroups(a, book, online, signal) {
	if (a.platform !== "qq-bot") return;
	const id = owner(a);
	const p = policyFor({
		...a,
		kind: "groups"
	}, book);
	const interval = (p.overrides.some((x) => x.values.intervalSeconds !== void 0) ? p.effective.intervalSeconds : 86400) * 1e3;
	if (!p.effective.enabled || !online() || signal.aborted) {
		jobs.get(id)?.cancel.abort();
		next.delete(id);
		return;
	}
	const scheduled = next.get(id);
	if (jobs.has(id) || scheduled?.interval === interval && scheduled.at > Date.now()) return;
	const cancel = new AbortController();
	const task = refreshQQGroups(a, online, interval, AbortSignal.any([signal, cancel.signal])).then((due) => {
		if (!cancel.signal.aborted && online()) next.set(id, {
			interval,
			at: Math.max(Date.now() + 6e4, due ?? 0)
		});
	}).catch(() => {
		if (!signal.aborted && !cancel.signal.aborted) {
			next.set(id, {
				interval,
				at: Date.now() + 6e4
			});
			console.warn("[alemonjs-console] QQ 群资料同步失败");
		}
	}).finally(() => jobs.delete(id));
	jobs.set(id, {
		task,
		cancel
	});
}
async function stopQQGroups() {
	for (const job of jobs.values()) job.cancel.abort();
	await Promise.allSettled([...jobs.values()].map((j) => j.task));
	next.clear();
}

export { readQQGroup, refreshQQGroups, scheduleQQGroups, stopQQGroups };