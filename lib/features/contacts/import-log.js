import { importCaller, sql } from "../../infrastructure/sql.js";
import { account, hash as hash$1, owner, validId } from "../../infrastructure/storage.js";
import { randomUUID } from "node:crypto";
import { check } from "alemonjs/panel";

// src/features/contacts/import-log.ts
function directory(scope) {
	check(scope.kind === "friends" || scope.kind === "groups", "请选择好友或群聊目录");
	return hash$1("contact-import", owner(account(scope)), scope.kind);
}
const importScope = (q, app) => ({
	directory: directory(q),
	...app !== void 0 ? { caller: importCaller(app) } : {}
});
function changes(before, after) {
	const old = new Map(before.map((x) => [x.id, x]));
	return after.flatMap((x) => {
		const prior = old.get(x.id);
		if (prior === x || prior && hash$1(prior) === hash$1(x)) return [];
		return [{
			id: x.id,
			before: prior,
			after: hash$1(x)
		}];
	});
}
function linkState(rows, lists) {
	const ids = new Set(rows.filter((x) => !x.before).map((x) => x.id));
	return hash$1(lists.flatMap((x) => x.members.filter((id) => ids.has(id)).map((id) => [x.id, id])));
}
function restorePoint(before, after, oldLists, lists) {
	const rows = changes(before, after);
	return {
		rows,
		lists: changes(oldLists, lists),
		links: linkState(rows, lists)
	};
}
async function logImport(scope, info, actor, stats, issues, undo, transaction) {
	const id = randomUUID(), createdAt = Date.now();
	const summary = {
		id,
		createdAt,
		actor: actor ?? "控制台",
		status: issues.length ? undo ? "partial" : "failed" : "imported",
		changed: !!(undo?.rows.length || undo?.lists.length),
		count: stats.count,
		added: stats.added,
		created: stats.created || 0,
		links: stats.links || 0,
		failed: issues.length,
		format: [
			"csv",
			"xlsx",
			"xls",
			"ids"
		].includes(info.format || "") ? info.format : "json",
		fileName: typeof info.fileName === "string" ? info.fileName.slice(0, 256) : "",
		templateName: typeof info.templateName === "string" ? info.templateName.slice(0, 80) : ""
	};
	await (await sql()).contactImports.create({
		id,
		directory: directory(scope),
		caller: importCaller(actor),
		createdAt,
		summary: JSON.stringify(summary),
		issues: JSON.stringify(issues),
		undo: summary.changed ? JSON.stringify(undo) : null
	}, { transaction });
	return summary;
}
function normalizeIssues(input) {
	check(Array.isArray(input) && input.length > 0 && input.length <= 1e5, "请提供失败明细");
	return input.map((x) => {
		check(Number.isSafeInteger(x?.line) && x.line >= 0 && typeof x.id === "string" && x.id.length <= 256 && typeof x.reason === "string" && x.reason.length > 0 && x.reason.length <= 512, "无效的失败明细");
		check(!x.source || validId(x.source.platform) && validId(x.source.botId), "失败行来源无效");
		check(x.kind === void 0 || x.kind === "friends" || x.kind === "groups", "失败行目录无效");
		check(x.code === void 0 || [
			"unsafe_id",
			"source_mismatch",
			"invalid_row"
		].includes(x.code), "失败行校验状态无效");
		const row = x.row;
		check(!row || [
			row.name,
			row.note,
			row.groups,
			row.tags,
			row.target
		].every((s) => typeof s === "string"), "失败行字段无效");
		return {
			line: x.line,
			id: x.id,
			reason: x.reason,
			...x.source ? { source: account(x.source) } : {},
			...x.kind ? { kind: x.kind } : {},
			...x.code ? { code: x.code } : {},
			...row ? { row: {
				name: row.name,
				note: row.note,
				groups: row.groups,
				tags: row.tags,
				target: row.target
			} } : {}
		};
	});
}

export { directory, importScope, linkState, logImport, normalizeIssues, restorePoint };