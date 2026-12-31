import { migrationState } from "../reply-migration.js";
import { content } from "../engine/storage.js";
import { eventReplies } from "../engine/event-replies.js";
import { flows } from "../engine/workflow-store.js";
import { check } from "alemonjs/panel";

// src/features/catalog.ts
function consoleCatalog({ kind, enabled, search = "", offset = 0, limit = 50 }) {
	check([
		"commands",
		"events",
		"workflows"
	].includes(kind), "无效目录");
	check((enabled === void 0 || typeof enabled === "boolean") && typeof search === "string" && search.length <= 256, "筛选条件无效");
	check(Number.isSafeInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit > 0 && limit <= 200, "分页范围无效");
	const entries = kind === "commands" ? (migrationState("commands").pending ? [] : content(true).rules).map(({ trigger, aliases, enabled }) => ({
		kind,
		trigger,
		aliases: [...aliases],
		enabled
	})) : kind === "events" ? (migrationState("events").pending ? [] : [...eventReplies(true).values()]).map(({ event, enabled, forward }) => ({
		kind,
		event,
		enabled,
		forward
	})) : flows(true).map(({ id, name, enabled, trigger, steps }) => ({
		kind,
		id,
		name,
		enabled,
		trigger: trigger.kind,
		steps: steps.length
	}));
	const query = search.trim().toLowerCase();
	const rows = entries.filter((item) => {
		if (enabled !== void 0 && item.enabled !== enabled) return false;
		if (!query) return true;
		return (item.kind === "commands" ? [item.trigger, ...item.aliases] : item.kind === "events" ? [item.event] : [item.name, item.id]).some((v) => v.toLowerCase().includes(query));
	});
	return {
		kind,
		offset,
		limit,
		total: rows.length,
		items: rows.slice(offset, offset + limit)
	};
}

export { consoleCatalog };