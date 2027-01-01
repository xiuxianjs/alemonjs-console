import { socialContacts } from "../../infrastructure/social-contacts.js";
import { scientificId } from "./sheets.js";
import { logImport, restorePoint } from "./import-log.js";
import { account, hash as hash$1, owner, read, validId } from "../../infrastructure/storage.js";
import { sql, write } from "../../infrastructure/sql.js";
import { get, put } from "./settings.js";
import { socialTarget } from "alemonjs";
import { check } from "alemonjs/panel";

// src/features/contacts/manual.ts
const kinds = ["friends", "groups"];
function owners(row) {
	if (!row) return {};
	if (row.fields) return { ...row.fields };
	if (row.archived) return {
		name: "import",
		note: "import"
	};
	return {
		...row.name && row.name !== row.id ? { name: "manual" } : {},
		...row.note && row.note !== "手动导入" ? { note: "manual" } : {}
	};
}
const serverPlatforms = [
	"discord",
	"kook",
	"heybox",
	"qq-bot"
];
const savedNote = (saved) => !saved.fields && !saved.archived && saved.note === "手动导入" ? "" : saved.note;
function effective(row, saved) {
	if (!saved) return row;
	if (!row) {
		if (saved.origin === "profile") return;
		return {
			id: saved.id,
			name: saved.name,
			note: savedNote(saved),
			manual: true,
			...saved.server ? { server: true } : {}
		};
	}
	const fields = owners(saved);
	return {
		...row,
		...fields.name ? { localName: true } : {},
		...fields.note ? { localNote: true } : {},
		name: fields.name ? saved.name : row.name,
		note: fields.note ? saved.note : row.note
	};
}
const key = (a) => hash$1("manual", owner(account(a)));
const listManualContacts = (a, tx) => get(key(a), {
	revision: 0,
	updatedAt: 0,
	friends: [],
	groups: []
}, tx);
async function persist(input, book, extra) {
	const { db } = await sql();
	await db.transaction((tx) => storeManualBook(input, book, tx, extra));
}
async function storeManualBook(input, book, transaction, extra) {
	const { sets } = await sql();
	const a = account(input), id = key(a);
	await put(id, book, transaction);
	for (const k of kinds) {
		const rows = book[k].filter((r) => r.origin !== "profile");
		if (rows.length) transaction.afterCommit(() => socialContacts.recordSnapshot(a, k, rows, book.updatedAt, { manual: true }));
	}
	await extra?.(transaction);
	if (book.friends.length || book.groups.length) await sets.upsert({
		...a,
		id,
		owner: owner(a),
		kind: "manual",
		groupId: "",
		updatedAt: book.updatedAt,
		partial: true,
		digest: hash$1(book.revision)
	}, { transaction });
	else await sets.destroy({
		where: { id },
		transaction
	});
}
async function mergedDirectory(a, kind, tx, book) {
	return mergeSnapshot(await read(a, kind, "", tx), book ?? await listManualContacts(a, tx), kind);
}
async function knownDirectory(a, kind, tx, book, panel = false) {
	const local = book ?? await listManualContacts(a, tx);
	const snapshot = socialContacts.enrich(await mergedDirectory(a, kind, tx, local), kind, panel);
	if (a.platform === "qq-bot" && kind === "groups") {
		const imported = new Map(local.groups.map((row) => [row.id, row]));
		for (const row of snapshot.items) {
			const saved = imported.get(row.id);
			const group = row.reach?.qqGroup;
			if (group?.name && !row.server && !row.localName && !saved?.fields?.name && (!row.name || row.name === row.id || row.name === saved?.qqSyncedName)) row.name = group.name;
		}
	}
	const profiles = new Map(local[kind].filter((x) => x.origin === "profile").map((x) => [x.id, x]));
	if (profiles.size) snapshot.items = snapshot.items.map((row) => row.server ? row : effective(row, profiles.get(row.id)));
	return snapshot;
}
function mergeSnapshot(snapshot, manual, kind) {
	const saved = manual[kind];
	if (!saved.length) return snapshot;
	const known = new Set(snapshot.items.map((x) => x.id));
	const extra = saved.filter((x) => x.origin !== "profile" && !known.has(x.id)).map((x) => effective(void 0, x));
	const local = new Map(saved.map((x) => [x.id, x]));
	const items = snapshot.items.map((row) => effective(row, local.get(row.id)));
	return {
		...snapshot,
		partial: snapshot.partial || extra.length > 0,
		updatedAt: Math.max(snapshot.updatedAt, manual.updatedAt),
		items: [...extra, ...items]
	};
}
function parse(ids) {
	const values = typeof ids === "string" && ids.length <= 2e5 ? ids.split(/[\s,，;；、]+/u).filter(Boolean) : ids;
	check(Array.isArray(values) && values.length > 0 && values.length <= 5e3, "请提供 1 至 5000 个 ID");
	check(values.every((x) => validId(x) && !scientificId(x) && !/[\s\x00-\x1f,，;；、]/u.test(x)), "ID 无效，请使用原始字符串，每个最多 256 字符");
	return values;
}
async function previewContactIds(input) {
	const a = account(input), values = parse(input.ids);
	const [book, friends, groups, recent] = await Promise.all([
		listManualContacts(a),
		read(a, "friends"),
		read(a, "groups"),
		input.recent === true ? read(a, "recent") : void 0
	]);
	const synced = {
		friends: new Map(friends.items.map((x) => [x.id, x])),
		groups: new Map(groups.items.map((x) => [x.id, x]))
	};
	const local = {
		friends: new Map(book.friends.map((x) => [x.id, x])),
		groups: new Map(book.groups.map((x) => [x.id, x]))
	};
	const sessions = /* @__PURE__ */ new Set();
	const special = /* @__PURE__ */ new Set();
	for (const row of recent?.items ?? []) if (row.destination ? row.destination.scope === row.scope : ![
		"qq-bot",
		"heybox",
		"discord",
		"kook",
		"zulip"
	].includes(a.platform)) sessions.add(row.scope + "|" + row.id);
	else special.add(row.id);
	const rows = [...new Set(values)].map((id) => {
		const scope = (k) => k === "friends" ? "user" : "group";
		const allowed = kinds.filter((k) => {
			if (k === "groups" && a.platform === "qq-bot" && (synced.groups.has(id) || local.groups.get(id)?.server)) return false;
			try {
				socialTarget(a.platform, a.botId, {
					scope: scope(k),
					id
				});
				return true;
			} catch {
				return false;
			}
		});
		const known = kinds.filter((k) => effective(synced[k].get(id), local[k].get(id)));
		const history = kinds.filter((k) => sessions.has(scope(k) + "|" + id));
		const requiresChoice = !known.length && !history.length && special.has(id);
		const candidates = known.length ? known : history.length ? history : requiresChoice ? [] : allowed;
		const kind = candidates.length === 1 ? candidates[0] : void 0;
		return {
			id,
			allowed,
			source: requiresChoice ? "conversation" : !known.length && !history.length && !allowed.length ? "invalid" : candidates.length > 1 ? known.length || history.length ? "conflict" : "unknown" : kind && synced[kind].has(id) ? "directory" : kind && local[kind].has(id) ? "manual" : history.length ? "recent" : "format",
			matched: kind,
			kind: kind && allowed.includes(kind) ? kind : void 0,
			name: kind ? effective(synced[kind].get(id), local[kind].get(id))?.name : void 0
		};
	});
	return {
		rows,
		duplicates: values.length - rows.length,
		digest: hash$1(owner(a), book.revision, rows, rows.map(({ id }) => [synced.friends.get(id), synced.groups.get(id)]))
	};
}
function importContactIds(input, authorize, actor) {
	return write(async () => {
		check(input.confirm === true && Array.isArray(input.choices) && input.choices.length > 0 && input.choices.length <= 5e3, "请确认导入对象");
		const preview = await previewContactIds(input);
		check(input.digest === preview.digest, "名单已变化，请重新识别", 409);
		const rows = new Map(preview.rows.map((x) => [x.id, x]));
		const book = await listManualContacts(input);
		const maps = {
			friends: new Map(book.friends.map((x) => [x.id, x])),
			groups: new Map(book.groups.map((x) => [x.id, x]))
		};
		for (const choice of input.choices) {
			const row = rows.get(choice?.id);
			check(row && row.allowed.includes(choice.kind) && (choice.note === void 0 || typeof choice.note === "string" && choice.note.length <= 2048) && (choice.name === void 0 || typeof choice.name === "string" && choice.name.length <= 128), "重复、未知或不支持的导入目标");
			rows.delete(choice.id);
			const { kind, id } = choice;
			const prior = maps[kind].get(id);
			const fields = owners(prior);
			const alias = choice.name?.trim();
			const accepted = { ...prior?.accepted };
			if (alias) delete accepted.name;
			if (choice.note !== void 0) delete accepted.note;
			if (alias) fields.name = "manual";
			if (choice.note !== void 0) fields.note = "manual";
			maps[kind].set(id, {
				id,
				name: alias || prior?.name || row.kind === kind && row.name || id,
				note: choice.note ?? (prior ? savedNote(prior) : ""),
				manual: true,
				origin: "manual",
				...Object.keys(accepted).length ? { accepted } : {},
				fields,
				...prior?.server ? { server: true } : {}
			});
		}
		const before = { ...book };
		book.friends = [...maps.friends.values()];
		book.groups = [...maps.groups.values()];
		book.revision++;
		book.updatedAt = Date.now();
		authorize();
		await persist(input, book, async (tx) => {
			for (const kind of kinds) {
				const count = input.choices.filter((x) => x.kind === kind).length;
				if (!count) continue;
				const { listContactLists } = await import("./audience.js");
				const scope = {
					...account(input),
					kind
				};
				const { lists } = await listContactLists(scope, tx);
				await logImport(scope, { format: "ids" }, actor, {
					count,
					added: book[kind].length - before[kind].length
				}, [], restorePoint(before[kind], book[kind], lists, lists), tx);
			}
			authorize();
		});
		return book;
	});
}
function removeManualContacts(input, authorize) {
	return write(async () => {
		check(input.confirm === true && kinds.includes(input.kind) && Array.isArray(input.ids), "请确认移除的名单");
		check(input.ids.length > 0 && input.ids.length <= 5e3 && input.ids.every(validId), "无效的移除名单");
		const ids = new Set(input.ids);
		const book = await listManualContacts(input);
		check(book.revision === input.revision, "人工名单已变化，请刷新", 409);
		book[input.kind] = book[input.kind].filter((x) => !ids.has(x.id));
		book.revision++;
		book.updatedAt = Date.now();
		authorize();
		await persist(input, book);
		return book;
	});
}

export { effective, importContactIds, knownDirectory, listManualContacts, mergeSnapshot, mergedDirectory, owners, persist, previewContactIds, removeManualContacts, savedNote, serverPlatforms, storeManualBook };