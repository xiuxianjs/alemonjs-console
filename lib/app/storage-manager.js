import { sql, write } from "../infrastructure/sql.js";
import { config, historyDays } from "./config.js";
import { createHash, randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { ConsoleError, assetPattern, check, home } from "alemonjs/panel";
import { Op, QueryTypes } from "sequelize";

// src/app/storage-manager.ts
const day = 864e5;
const lifetime = 3e5;
const labels = {
	chat: "聊天记录",
	jobs: "推送任务与草稿",
	contacts: "通讯录与同步",
	workflows: "工作流执行记录",
	stats: "统计与活跃度",
	other: "其他插件数据",
	assets: "图片素材",
	trash: "素材回收站"
};
const plans = /* @__PURE__ */ new Map();
const groups = Object.fromEntries(Object.entries({
	chat: "chatMessages chatIncoming chatReceipts chatPreferences chatReads chatRooms chatHealth chatProfiles",
	jobs: "campaigns pushes pushSettings",
	contacts: "sets entries syncStates recentReceipts socialRequests reportRuns notificationJobs syncRecords syncDetails contactJobs contactImports",
	workflows: "flowRuns",
	stats: "activity messageStats interactionDays interactionUsers interactionHours interactionSeen groupReportRuns speakers"
}).flatMap(([name, keys]) => keys.split(" ").map((key) => [key, name])));
function tables(pool) {
	return Object.entries(pool).flatMap(([key, table]) => {
		if (key === "db" || typeof table !== "function" || !("rawAttributes" in table)) return [];
		return [{
			key,
			table
		}];
	});
}
function payloads(table) {
	return Object.entries(table.rawAttributes).filter(([, field]) => [
		"TEXT",
		"JSON",
		"JSONB"
	].includes(field.type.key || "") || field.type.key === "STRING" && (field.type.options?.length ?? 256) >= 68).map(([key]) => key);
}
async function measure(pool, table, where = "", cutoff = 0, transaction) {
	const { db } = pool;
	const qi = db.getQueryInterface();
	const bytes = Object.keys(table.rawAttributes).map((key) => {
		const field = table.rawAttributes[key].type;
		if (field.key === "BIGINT" || field.key === "DATE") return "8";
		if (field.key === "INTEGER") return "4";
		if (field.key === "BOOLEAN") return "1";
		const column = qi.quoteIdentifier(key);
		return db.getDialect() === "sqlite" ? "length(CAST(" + column + " AS BLOB))" : "OCTET_LENGTH(" + (db.getDialect() === "postgres" ? column + "::text" : column) + ")";
	}).map((x) => "COALESCE(" + x + ",0)").join("+") || "0";
	const condition = where ? " WHERE " + qi.quoteIdentifier(where) + " < :cutoff" : "";
	const [r] = await db.query("SELECT COUNT(*) AS total, SUM(" + bytes + ") AS volume FROM " + qi.quoteIdentifier(table.tableName) + condition, {
		type: QueryTypes.SELECT,
		replacements: { cutoff },
		transaction
	});
	return {
		rows: Number(r.total),
		bytes: Number(r.volume || 0)
	};
}
const folders = {
	assets: "assets",
	trash: "console-recycle"
};
function inventory(key) {
	const root = home();
	const dir = join(root, folders[key]);
	const parent = lstatSync(root, { throwIfNoEntry: false });
	check(!parent || parent.isDirectory(), "运营目录异常，请检查文件权限和符号链接", 409);
	const folder = lstatSync(dir, { throwIfNoEntry: false });
	check(!folder || folder.isDirectory(), "素材目录异常，已停止操作", 409);
	const files = /* @__PURE__ */ new Map();
	if (folder) for (const id of readdirSync(dir)) {
		if (!assetPattern.test(id)) continue;
		const stat = lstatSync(join(dir, id), { throwIfNoEntry: false });
		if (stat?.isFile() && stat.nlink === 1) files.set(id, {
			bytes: stat.size,
			changed: stat.ctimeMs,
			ino: stat.ino
		});
	}
	return {
		dir,
		files,
		rows: files.size,
		bytes: [...files.values()].reduce((n, v) => n + v.bytes, 0)
	};
}
function overviewRow(kind) {
	return {
		kind,
		label: labels[kind],
		rows: 0,
		bytes: 0
	};
}
async function overview(pool) {
	const rows = [
		"chat",
		"jobs",
		"contacts",
		"workflows",
		"stats",
		"other"
	].map(overviewRow);
	for (const { key, table } of tables(pool)) {
		const row = rows.find((r) => r.kind === (groups[key] ?? "other"));
		const info = await measure(pool, table);
		row.bytes += info.bytes;
		row.rows += info.rows;
	}
	const assets = inventory("assets"), trash = inventory("trash");
	let files = 0;
	const root = resolve("data/alemonjs-console/console.sqlite");
	if (pool.owned) for (const ext of [
		"",
		"-wal",
		"-shm",
		"-journal"
	]) {
		const info = lstatSync(root + ext, { throwIfNoEntry: false });
		if (info?.isFile()) files += info.size;
	}
	return {
		database: pool.instance || "本地 SQLite",
		owned: pool.owned,
		fileBytes: pool.owned ? files : null,
		pendingSwitch: (config().database?.trim() || "") !== (pool.instance || ""),
		chatDays: historyDays("chatDays"),
		workflowDays: historyDays("workflowDays"),
		rows: [
			...rows,
			{
				...overviewRow("assets"),
				rows: assets.rows,
				bytes: assets.bytes
			},
			{
				...overviewRow("trash"),
				rows: trash.rows,
				bytes: trash.bytes
			}
		],
		measured: Date.now()
	};
}
const reference = /[a-f0-9]{64}\.(?:png|jpg|gif|webp)/g;
function scan(value, ids) {
	for (const match of value.matchAll(reference)) ids.delete(match[0]);
}
function inspectFiles(root, ids) {
	const base = lstatSync(root, { throwIfNoEntry: false });
	if (!base) return;
	check(base.isDirectory(), "配置目录异常，已停止清理", 409);
	for (const entry of readdirSync(root, { withFileTypes: true })) {
		const file = join(root, entry.name);
		check(!entry.isSymbolicLink(), "发现链接，请检查素材和配置目录", 409);
		if (entry.isDirectory()) {
			if (root === home() && [
				"assets",
				"console-recycle",
				"hooks"
			].includes(entry.name)) continue;
			inspectFiles(file, ids);
		} else if (/\.(json|ya?ml)$/i.test(entry.name)) {
			check(entry.isFile() && lstatSync(file).size <= 33554432, "配置文件过大或异常，无法核对引用", 409);
			const raw = readFileSync(file, "utf8");
			if (/\.json$/i.test(entry.name)) try {
				scan(JSON.stringify(JSON.parse(raw)), ids);
			} catch {
				throw new ConsoleError("配置文件解析失败，已停止素材清理", 409);
			}
			else scan(raw, ids);
		}
	}
}
async function unused(pool, ids) {
	for (const { table } of tables(pool)) {
		if (!ids.size) break;
		const fields = payloads(table);
		if (!fields.length) continue;
		const order = table.primaryKeyAttributes.map((k) => [k, "ASC"]);
		check(order.length, "数据表缺少主键，无法确认素材引用", 409);
		for (let offset = 0; ids.size; offset += 100) {
			const rows = await table.findAll({
				attributes: fields,
				order,
				limit: 100,
				offset,
				raw: true
			});
			for (const row of rows) for (const value of Object.values(row)) if (typeof value === "string") scan(value, ids);
			else if (value) scan(JSON.stringify(value), ids);
			if (rows.length < 100) break;
		}
	}
}
function historyTables(pool, action) {
	return action === "chat" ? [
		[pool.chatMessages, "at"],
		[pool.chatIncoming, "at"],
		[pool.chatReceipts, "at"]
	] : [[pool.flowRuns, "started"]];
}
async function historyPlan(pool, action, cutoff, transaction) {
	let rows = 0, linked = 0, bytes = 0;
	const digest = createHash("sha256");
	for (const [table, column] of historyTables(pool, action)) {
		const report = await measure(pool, table, column, cutoff, transaction);
		const qi = pool.db.getQueryInterface();
		const key = qi.quoteIdentifier("id");
		const time = qi.quoteIdentifier(column);
		const source = qi.quoteIdentifier(table.tableName);
		let last;
		while (report.rows) {
			const page = await pool.db.query("SELECT " + key + " AS entry, " + time + " AS stamp FROM " + source + " WHERE " + time + " < :cutoff" + (last === void 0 ? "" : " AND " + key + " > :last") + " ORDER BY " + key + " LIMIT 1000", {
				type: QueryTypes.SELECT,
				replacements: {
					cutoff,
					last: last ?? ""
				},
				transaction
			});
			for (const record of page) digest.update(JSON.stringify([record.entry, String(record.stamp)]));
			if (page.length < 1e3) break;
			last = page[page.length - 1].entry;
		}
		if (table === pool.chatMessages || table === pool.flowRuns) rows = report.rows;
		else linked += report.rows;
		bytes += report.bytes;
		digest.update(JSON.stringify(report));
	}
	return {
		rows,
		linked,
		bytes,
		fingerprint: digest.digest("hex")
	};
}
async function assetPlan(pool, action, cutoff) {
	const source = inventory(action === "assets" ? "assets" : "trash");
	const ids = new Set(source.files.keys());
	if (action !== "trash") for (const id of inventory(action === "assets" ? "trash" : "assets").files.keys()) ids.delete(id);
	if (action !== "restore" && ids.size) {
		check(!config().legacyRoot?.trim(), "配置了外部旧插件目录，无法完整核对素材引用", 409);
		await unused(pool, ids);
		inspectFiles(home(), ids);
		scan(JSON.stringify(config()), ids);
	}
	const linked = source.rows - ids.size;
	let bytes = 0;
	const digest = createHash("sha256");
	const candidates = [];
	for (const id of [...ids].sort()) {
		const file = source.files.get(id);
		if (action === "trash" && file.changed >= cutoff) continue;
		candidates.push(id);
		bytes += file.bytes;
		digest.update(JSON.stringify([id, file]));
	}
	return {
		rows: candidates.length,
		bytes,
		linked,
		fingerprint: digest.digest("hex"),
		candidates,
		dir: source.dir
	};
}
function applyAssets(plan, current) {
	const { dir, candidates } = current;
	const next = inventory(plan.action === "assets" ? "trash" : "assets");
	const paths = candidates.map((id) => ({
		from: join(dir, id),
		to: join(next.dir, id)
	}));
	if (plan.action === "trash") {
		for (const { from } of paths) unlinkSync(from);
		return;
	}
	check(paths.every(({ to }) => !lstatSync(to, { throwIfNoEntry: false })), "发现同名素材，请重新预览", 409);
	mkdirSync(next.dir, {
		recursive: true,
		mode: 448
	});
	const moved = [];
	try {
		for (const pair of paths) {
			renameSync(pair.from, pair.to);
			moved.push(pair);
		}
	} catch (error) {
		for (const { from, to } of moved.reverse()) if (!lstatSync(from, { throwIfNoEntry: false })) renameSync(to, from);
		throw error;
	}
}
const expiry = (action) => action === "chat" ? historyDays("chatDays") : action === "workflows" ? historyDays("workflowDays") : action === "trash" ? 7 : 0;
async function manageStorage(input, session, authorize) {
	const pool = await sql();
	const { op, action, token } = input;
	const identity = createHash("sha256").update(session).digest("hex");
	if (op === "overview") return overview(pool);
	check(op === "preview" || op === "apply", "无效的存储操作");
	const database = pool.instance || "";
	check(database === (config().database?.trim() || ""), "数据库切换待重启，请重启后再操作", 409);
	const now = Date.now();
	for (const [key, plan] of plans) if (plan.expires <= now) plans.delete(key);
	if (op === "preview") {
		check(action === "chat" || action === "workflows" || action === "assets" || action === "trash" || action === "restore", "请选择清理范围");
		const policy = expiry(action);
		const days = input.days ?? policy;
		check(typeof days === "number" && (days === policy || (action === "chat" || action === "workflows") && Number.isInteger(days) && days >= 1 && days <= 3650), "预览天数无效");
		const cutoff = now - days * day;
		const info = action === "chat" || action === "workflows" ? await historyPlan(pool, action, cutoff) : await assetPlan(pool, action, cutoff);
		authorize();
		const ticket = randomUUID();
		const plan = {
			policy,
			action,
			token: ticket,
			expires: now + lifetime,
			cutoff,
			days,
			session: identity,
			database,
			rows: info.rows,
			bytes: info.bytes,
			linked: info.linked,
			fingerprint: info.fingerprint
		};
		if (plans.size >= 128) plans.delete(plans.keys().next().value);
		plans.set(ticket, plan);
		return {
			action,
			token: ticket,
			expires: plan.expires,
			cutoff,
			days,
			rows: info.rows,
			bytes: info.bytes,
			linked: info.linked
		};
	}
	check(typeof token === "string" && input.confirm === true, "请先预览并确认", 400);
	const plan = plans.get(token);
	check(plan && plan.session === identity && plan.action === action && plan.database === database && plan.rows > 0, "清理预览无效，请重新预览", 409);
	plans.delete(token);
	const verify = (result) => {
		authorize();
		check(plan.expires > Date.now() && expiry(plan.action) === plan.policy && (config().database?.trim() || "") === database && plan.fingerprint === result.fingerprint, "数据或规则已变化，请重新预览", 409);
	};
	await write(async () => {
		if (plan.action === "chat" || plan.action === "workflows") await pool.db.transaction(async (transaction) => {
			const current = await historyPlan(pool, plan.action, plan.cutoff, transaction);
			verify(current);
			for (const [table, column] of historyTables(pool, plan.action)) await table.destroy({
				where: { [column]: { [Op.lt]: plan.cutoff } },
				transaction
			});
			authorize();
		});
		else {
			const current = await assetPlan(pool, plan.action, plan.cutoff);
			verify(current);
			applyAssets(plan, current);
		}
	});
	return {
		action,
		rows: plan.rows,
		bytes: plan.bytes
	};
}

export { manageStorage };