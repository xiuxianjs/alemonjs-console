import { socialContacts } from "../../infrastructure/social-contacts.js";
import { captureSync, failedSync } from "./sync-log.js";
import { knownDirectory, listManualContacts, mergedDirectory } from "./manual.js";
import { captureNames } from "../groups/stats.js";
import { account, key, page, save } from "../../infrastructure/storage.js";

// src/features/contacts/index.ts
async function list(kind, query, panel = false) {
	const a = account(query);
	const { search = "", offset = 0, limit = 50 } = query;
	if (typeof search !== "string" || search.length > 256 || !Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 200) throw Error("查询参数无效");
	if (kind === "friends" || kind === "groups") {
		const book = await listManualContacts(a);
		if (panel || book[kind].length) {
			const snapshot = panel ? await knownDirectory(a, kind, void 0, book, true) : await mergedDirectory(a, kind, void 0, book);
			const stats = panel ? socialContacts.summarize(snapshot.items) : void 0;
			const q = search.trim().toLowerCase();
			const items = snapshot.items.filter((x) => !q || [
				x.id,
				x.name,
				x.note
			].some((s) => s.toLowerCase().includes(q)));
			return {
				...snapshot,
				...panel ? { stats } : {},
				total: items.length,
				offset,
				limit,
				items: items.slice(offset, offset + limit)
			};
		}
	}
	const result = await page(a, kind, query.groupId ?? "", search, offset, limit, query.recentScope);
	if (panel && kind === "recent") for (const item of result.items) {
		const to = item.destination;
		if (to && !to.topic) item.reach = socialContacts.get(a, to)?.reach;
	}
	return result;
}
const inflight = /* @__PURE__ */ new Map();
async function sync(...args) {
	return (await syncBatch(...args)).snapshot;
}
function syncBatch(query, kind, fetchRows, check = () => {}, source = "auto", app) {
	const a = account(query);
	const id = key(a, kind, query.groupId);
	const pending = inflight.get(id);
	if (pending) return pending;
	const task = (async () => {
		const started = Date.now();
		const batch = await fetchRows();
		const { rows, partial } = Array.isArray(batch) ? {
			rows: batch,
			partial: false
		} : batch;
		check();
		if (!Array.isArray(rows)) throw Error("列表格式异常");
		const unique = /* @__PURE__ */ new Map();
		for (const row of rows) {
			if (!row || typeof row.id !== "string" || !row.id.trim()) throw Error("联系人 ID 无效");
			unique.set(row.id, {
				...kind === "members" ? { protected: row.protected === true } : {},
				...row.role ? { role: row.role } : {},
				id: row.id,
				name: String(row.name || row.id),
				note: String(row.note || "")
			});
		}
		const snapshot = await save({
			...a,
			kind,
			partial,
			...kind === "members" ? { groupId: query.groupId } : {},
			updatedAt: Date.now(),
			items: [...unique.values()]
		}, false, kind === "members" ? void 0 : captureSync({
			...a,
			kind
		}, source, app, partial ? new Set(unique.keys()) : void 0), check);
		if (kind !== "members") socialContacts.recordSnapshot(a, kind, [...unique.values()], started, { complete: !partial });
		if (kind === "members") await captureNames({
			...a,
			groupId: query.groupId
		}, [...unique.values()]).catch(() => console.warn("[alemonjs-console] 昵称同步失败"));
		return {
			snapshot,
			groupIds: kind === "groups" ? [...unique.keys()] : []
		};
	})().catch(async (error) => {
		if (kind !== "members" && error?.name !== "AbortError") await failedSync({
			...a,
			kind
		}, source, app, error).catch(() => console.warn("[alemonjs-console] 同步失败记录保存失败"));
		throw error;
	}).finally(() => inflight.delete(id));
	inflight.set(id, task);
	return task;
}
async function drain() {
	await Promise.allSettled(inflight.values());
}

export { drain, list, sync, syncBatch };