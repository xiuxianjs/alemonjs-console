import { socialContacts } from "./social-contacts.js";
import { sql, write } from "./sql.js";
import { createHash } from "node:crypto";
import { Op, col, fn, where } from "sequelize";
import { createFileStore } from "@alemonjs/db";

// src/infrastructure/storage.ts
function isPluginCaller(value) {
	return validId(value) && !/\s/.test(value);
}
function validId(v) {
	return typeof v === "string" && !!v && v.trim() === v && v.length <= 256 && !v.includes("\0");
}
function account(value) {
	const { platform, botId } = value ?? {};
	if (!validId(platform) || !validId(botId)) throw Error("缺少平台或机器人 ID");
	return {
		platform,
		botId
	};
}
function hash(...values) {
	return createHash("sha256").update(JSON.stringify(values)).digest("hex");
}
const owner = (a) => hash(a.platform, a.botId);
function key(a, kind, groupId = "") {
	if (kind === "members" && !validId(groupId)) throw Error("缺少群 ID");
	return hash(a.platform, a.botId, kind, kind === "members" ? groupId : "");
}
function recentKey(row) {
	const d = row.destination;
	return JSON.stringify([
		d?.scope ?? `readonly-${row.scope}`,
		row.id,
		d?.guildId,
		d?.topic
	]);
}
function contact(row) {
	return {
		id: String(row.id),
		name: String(row.name),
		note: String(row.note),
		...row.memberProtected != null ? { protected: !!row.memberProtected } : {},
		...row.role ? { role: String(row.role) } : {},
		...row.destination ? { destination: JSON.parse(String(row.destination)) } : {},
		...row.scope ? { scope: row.scope } : {},
		...row.lastSeen != null ? { lastSeen: Number(row.lastSeen) } : {},
		...row.count != null ? { count: Number(row.count) } : {}
	};
}
async function read(a, kind, groupId = "", transaction) {
	const { sets, entries } = await sql(), id = key(a, kind, groupId);
	const meta = await sets.findByPk(id, { transaction });
	const items = meta ? (await entries.findAll({
		where: { directory: id },
		order: [["position", "ASC"]],
		transaction
	})).map((m) => contact(m.get())) : [];
	return {
		...account(a),
		kind,
		...kind === "members" ? { groupId } : {},
		updatedAt: Number(meta?.get("updatedAt") ?? 0),
		partial: !!meta?.get("partial"),
		items
	};
}
async function withActivity(a, groupId, items) {
	if (!items.length) return items;
	const { activity } = await sql();
	const map = /* @__PURE__ */ new Map();
	for (let i = 0; i < items.length; i += 400) {
		const rows = await activity.findAll({ where: {
			groupKey: key(a, "members", groupId),
			userId: { [Op.in]: items.slice(i, i + 400).map((x) => x.id) }
		} });
		for (const row of rows) map.set(String(row.get("userId")), Number(row.get("lastSeen")));
	}
	return items.map((r) => map.has(r.id) ? {
		...r,
		lastSeen: map.get(r.id)
	} : r);
}
async function page(a, kind, groupId, search, offset, limit, recentScope) {
	const { sets, entries, db } = await sql(), directory = key(a, kind, groupId);
	const q = search.trim().toLowerCase();
	const matches = q ? { [Op.or]: [
		"id",
		"name",
		"note"
	].map((field) => where(fn(db.getDialect() === "postgres" ? "strpos" : "instr", fn("lower", col(field)), q), Op.gt, 0)) } : {};
	const meta = await sets.findByPk(directory);
	const { rows, count } = await entries.findAndCountAll({
		where: {
			directory,
			...recentScope && kind === "recent" ? { scope: recentScope } : {},
			...matches
		},
		order: [["position", "ASC"]],
		offset,
		limit
	});
	const items = rows.map((row) => contact(row.get()));
	return {
		...a,
		kind,
		...kind === "members" ? { groupId } : {},
		total: count,
		offset,
		limit,
		updatedAt: Number(meta?.get("updatedAt") ?? 0),
		partial: !!meta?.get("partial"),
		items: kind === "members" ? await withActivity(a, groupId, items) : items
	};
}
async function getMember(a, groupId, userId) {
	const { sets, entries } = await sql(), directory = key(a, "members", groupId);
	const meta = await sets.findByPk(directory);
	const row = await entries.findByPk(hash(directory, void 0, userId));
	return {
		updatedAt: Number(meta?.get("updatedAt") ?? 0),
		partial: !!meta?.get("partial"),
		target: row ? contact(row.get()) : void 0
	};
}
async function save(data, onlyMissing = false, observer, check) {
	const { db } = await sql();
	return write(() => db.transaction(async (tx) => {
		check?.();
		const snapshot = await storeSnapshot(data, tx, onlyMissing, observer);
		check?.();
		return snapshot;
	}));
}
async function storeSnapshot(data, transaction, onlyMissing = false, observer, restoring = false) {
	const { sets, entries, activity } = await sql();
	const a = account(data), { kind, groupId = "", updatedAt, partial = false } = data, id = key(a, kind, groupId);
	const prior = await sets.findByPk(id, { transaction });
	if (onlyMissing && prior) return data;
	const previous = observer && !partial && prior?.get("digest") === hash(data.items) ? data : observer || partial && !restoring ? await read(a, kind, groupId, transaction) : void 0;
	if (partial && !restoring && previous) {
		const seen = new Set(data.items.map((x) => x.id));
		data = {
			...data,
			items: [...data.items, ...previous.items.filter((x) => !seen.has(x.id))]
		};
	}
	const digest = hash(data.items);
	await sets.upsert({
		id,
		owner: owner(a),
		...a,
		kind,
		groupId,
		updatedAt,
		partial,
		digest
	}, { transaction });
	if (prior?.get("digest") !== digest) {
		await entries.destroy({
			where: { directory: id },
			transaction
		});
		const values = data.items.map((r, position) => ({
			pk: kind === "recent" ? hash(id, recentKey(r)) : hash(id, r.scope, r.id),
			destination: kind === "recent" && r.destination ? JSON.stringify(r.destination) : null,
			directory: id,
			position,
			id: r.id,
			name: r.name,
			note: r.note,
			role: r.role,
			memberProtected: kind === "members" ? r.protected ?? null : null,
			scope: r.scope,
			lastSeen: r.lastSeen,
			count: r.count
		}));
		for (let i = 0; i < values.length; i += 250) await entries.bulkCreate(values.slice(i, i + 250), { transaction });
	}
	if (kind === "groups" && !partial && !restoring) {
		const active = new Set(data.items.map((x) => x.id));
		const stale = (await sets.findAll({
			where: {
				owner: owner(a),
				kind: "members"
			},
			transaction
		})).filter((m) => !active.has(String(m.get("groupId")))).map((m) => m.get("id"));
		for (let i = 0; i < stale.length; i += 200) {
			const ids = stale.slice(i, i + 200);
			await entries.destroy({
				where: { directory: { [Op.in]: ids } },
				transaction
			});
			await sets.destroy({
				where: { id: { [Op.in]: ids } },
				transaction
			});
			await activity.destroy({
				where: { groupKey: { [Op.in]: ids } },
				transaction
			});
		}
	}
	if (observer && previous) await observer(previous, data, transaction);
	return data;
}
async function savedAccounts() {
	const { sets } = await sql();
	const accounts = /* @__PURE__ */ new Map();
	for (const a of socialContacts.accounts()) accounts.set(owner(a), a);
	for (const row of await sets.findAll({
		attributes: ["platform", "botId"],
		group: ["platform", "botId"]
	})) {
		const a = account(row.get());
		accounts.set(owner(a), a);
	}
	return [...accounts.values()];
}
async function migrateLegacy() {
	const store = createFileStore("alemonjs-console");
	if (!await store.exists("accounts")) return;
	const { sets } = await sql();
	for (const file of await store.readdir("accounts")) {
		if (!/^[a-f0-9]{64}\.json$/.test(file)) continue;
		const a = account(JSON.parse(await store.readFile("accounts/" + file, "utf8")));
		for (const kind of [
			"friends",
			"groups",
			"recent"
		]) {
			const path = hash(a.platform, a.botId, kind) + ".json";
			if (await sets.findByPk(key(a, kind)) || !await store.exists(path)) continue;
			const old = JSON.parse(await store.readFile(path, "utf8"));
			if (old.kind !== kind || old.platform !== a.platform || old.botId !== a.botId || !Array.isArray(old.items) || !old.items.every((x) => validId(x.id))) throw Error("旧版快照格式异常");
			await save(old, true);
		}
	}
}

export { account, getMember, hash, isPluginCaller, key, migrateLegacy, owner, page, read, recentKey, save, savedAccounts, storeSnapshot, validId, withActivity };