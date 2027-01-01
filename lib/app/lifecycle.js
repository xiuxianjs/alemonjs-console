import { startOutgoing, stopOutgoing } from "../features/contacts/outgoing.js";
import { fallbackContacts } from "../infrastructure/social-contacts.js";
import { activate, deactivate } from "../engine/index.js";
import { closeRenderer } from "../features/groups/render.js";
import { startHistory, stopHistory } from "../features/workflows/history.js";
import { recordCommand, recordMessage } from "../features/statistics/messages.js";
import { recoverRequests } from "../features/contacts/social-requests.js";
import { startPushes, stopPushes } from "../features/contacts/push.js";
import { drainSocial, enableSocial } from "../features/contacts/social.js";
import { drainApi, enableApi } from "../features/groups/api.js";
import { startEngine, stopEngine } from "../features/groups/engine.js";
import { loadRules } from "../features/groups/rules.js";
import { collecting } from "./config.js";
import { startWorker, stopWorker } from "../features/contacts/worker.js";
import { flushActivity, settleOperations } from "../features/moderation/index.js";
import { close, sql, write } from "../infrastructure/sql.js";
import { migrateContacts } from "../features/contacts/migrate-contacts.js";
import { account, hash, key, migrateLegacy, read, recentKey, storeSnapshot, validId } from "../infrastructure/storage.js";
import { drain } from "../features/contacts/index.js";

// src/app/lifecycle.ts
let activityTimer;
const receiptLimit = 512;
const batches = /* @__PURE__ */ new Map();
let timer;
let writing = Promise.resolve();
let stopped = false;
let ready = false;
function remember(input, scope, id, name, messageId = "", sender = "", destination) {
	if (stopped || !validId(id)) return;
	const a = account(input);
	const k = key(a, "recent");
	const batch = batches.get(k) ?? {
		a,
		rows: /* @__PURE__ */ new Map()
	};
	const target = recentKey({
		scope,
		id,
		destination
	});
	const previous = batch.rows.get(target);
	const receipts = previous?.receipts ?? /* @__PURE__ */ new Set();
	if (messageId) {
		const receipt = hash(k, target, sender, messageId);
		if (receipts.has(receipt)) return;
		receipts.add(receipt);
		if (receipts.size > receiptLimit) receipts.delete(receipts.values().next().value);
	}
	batch.rows.delete(target);
	batch.rows.set(target, {
		receipts,
		destination,
		scope,
		id,
		name: name && name !== id ? name : previous?.name || id,
		note: "",
		lastSeen: Date.now(),
		count: (previous?.count ?? 0) + 1
	});
	if (batch.rows.size > 500) batch.rows.delete(batch.rows.keys().next().value);
	batches.set(k, batch);
	timer ??= setTimeout(flush, 3e3).unref();
}
function combineRecent(older, newer) {
	if (!older) return newer;
	const [last, first] = (older.lastSeen ?? 0) > (newer.lastSeen ?? 0) ? [older, newer] : [newer, older];
	return {
		...last,
		name: last.name === last.id ? first.name : last.name,
		count: (first.count ?? 0) + (last.count ?? 0)
	};
}
function flush() {
	clearTimeout(timer);
	timer = void 0;
	const work = [...batches.values()];
	batches.clear();
	writing = writing.then(async () => {
		for (const { a, rows } of work) try {
			const { db, recentReceipts } = await sql();
			await write(() => db.transaction(async (transaction) => {
				const id = key(a, "recent");
				const prior = await recentReceipts.findByPk(id, { transaction });
				const seen = new Set(JSON.parse(String(prior?.get("hashes") ?? "[]")));
				const snapshot = await read(a, "recent", "", transaction);
				const merged = new Map([...snapshot.items].reverse().map((row) => [recentKey(row), row]));
				let changed = false;
				for (const [target, { receipts, ...row }] of rows) {
					let count = row.count ?? 0;
					for (const receipt of receipts) if (seen.has(receipt)) count--;
					else seen.add(receipt);
					if (!count) continue;
					changed = true;
					const old = merged.get(target);
					merged.delete(target);
					merged.set(target, combineRecent(old, {
						...row,
						count
					}));
				}
				if (!changed) return;
				if (seen.size) await recentReceipts.upsert({
					id,
					hashes: JSON.stringify([...seen].slice(-512))
				}, { transaction });
				await storeSnapshot({
					...snapshot,
					updatedAt: Date.now(),
					items: [...merged.values()].reverse().sort((a, b) => b.lastSeen - a.lastSeen).slice(0, 500)
				}, transaction);
			}));
		} catch {
			const k = key(a, "recent");
			const pending = batches.get(k);
			for (const [target, row] of pending?.rows ?? []) {
				const old = rows.get(target);
				const unique = /* @__PURE__ */ new Set([...old?.receipts ?? [], ...row.receipts]);
				const repeated = (old?.receipts.size ?? 0) + row.receipts.size - unique.size;
				const combined = combineRecent(old, row);
				rows.set(target, {
					...combined,
					count: (combined.count ?? 0) - repeated,
					receipts: new Set([...unique].slice(-512))
				});
			}
			batches.set(k, {
				a,
				rows: new Map([...rows].sort(([, x], [, y]) => x.lastSeen - y.lastSeen).slice(-500))
			});
			if (!stopped) timer ??= setTimeout(flush, 1e4).unref();
			console.warn("[alemonjs-console] 最近会话写入失败，已暂存待重试");
		}
	});
	return writing;
}
const lifecycle = {
	async onCommandFinished(context) {
		if (!stopped && collecting("statistics")) await recordCommand(context).catch(() => console.warn("[alemonjs-console] 指令统计写入失败"));
	},
	async onEventFinished(context) {
		if (!stopped && collecting("statistics")) await recordMessage(context).catch(() => console.warn("[alemonjs-console] 消息统计写入失败"));
	},
	async onReady() {
		try {
			await sql();
			await startHistory();
			await migrateLegacy();
			await migrateContacts();
			await recoverRequests();
			await loadRules();
			await startWorker();
			await startEngine();
			enableApi();
			startOutgoing(recentEnabled, remember);
			await startPushes();
			enableSocial();
			activate();
		} catch (error) {
			stopped = true;
			deactivate();
			stopHistory();
			await Promise.allSettled([drainApi(), drainSocial()]);
			await stopPushes();
			await stopOutgoing();
			await stopEngine();
			await stopWorker();
			await Promise.all([closeRenderer(), close()]).finally(() => fallbackContacts?.close());
			throw error;
		}
		if (collecting("activity")) activityTimer = setInterval(() => void flushActivity().catch(() => console.warn("[alemonjs-console] 成员活跃记录写入失败")), 5e3).unref();
		stopped = false;
		ready = true;
	},
	async onDispose() {
		deactivate();
		stopped = true;
		stopHistory();
		clearInterval(activityTimer);
		await Promise.all([
			stopPushes(),
			drainApi(),
			drainSocial()
		]);
		await stopEngine();
		await stopWorker();
		await stopOutgoing();
		try {
			await Promise.all([
				flush(),
				drain(),
				settleOperations(),
				flushActivity()
			]);
		} finally {
			await Promise.all([closeRenderer(), close()]).finally(() => fallbackContacts?.close());
		}
	}
};
function recentEnabled() {
	return ready && !stopped && collecting("recent");
}

export { flush, lifecycle, recentEnabled, remember };