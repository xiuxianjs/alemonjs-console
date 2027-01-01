import { syncResult } from "./policy.js";
import { applyDecisions } from "./decisions.js";
import { importCaller, sql, write } from "../../infrastructure/sql.js";
import { account, hash as hash$1, key, read, storeSnapshot, validId } from "../../infrastructure/storage.js";
import { listManualContacts, persist, storeManualBook } from "./manual.js";
import { randomUUID } from "node:crypto";
import { Op } from "sequelize";
import { check } from "alemonjs/panel";

// src/features/contacts/sync-log.ts
const chunk = 50;
function directory(q) {
	check(q.kind === "friends" || q.kind === "groups", "请选择好友或群聊目录");
	return key(account(q), q.kind);
}
function paging(q) {
	const { offset = 0, limit = 20 } = q;
	check(Number.isSafeInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit > 0 && limit <= 100, "分页参数无效");
	return {
		offset,
		limit
	};
}
function where$1(q, app) {
	return {
		directory: directory(q),
		...app ? { caller: { [Op.in]: [importCaller(app), "auto"] } } : {}
	};
}
function summary(source, actor) {
	return {
		id: randomUUID(),
		createdAt: Date.now(),
		source,
		actor: actor ?? (source === "auto" ? "自动同步" : "控制台"),
		total: 0,
		added: 0,
		removed: 0,
		updated: 0,
		kept: 0,
		restored: 0
	};
}
async function recordSync(q, source, app, changes, transaction, meta = {}) {
	const { syncRecords, syncDetails } = await sql();
	const record = {
		...summary(source, app),
		...meta,
		total: changes.length
	};
	if (meta.automatic) record.actor = "自动策略";
	for (const x of changes) if (x.decisions) {
		record.updated++;
		for (const choice of Object.values(x.decisions)) if (choice === "keep") record.kept++;
		else if (choice === "platform") record.restored++;
	} else if (!x.before) record.added++;
	else if (!x.after) record.removed++;
	else record.updated++;
	if (!changes.length && source === "auto") {
		const latest = await syncRecords.findOne({
			where: {
				directory: directory(q),
				caller: "auto"
			},
			order: [["createdAt", "DESC"]],
			transaction
		});
		if (latest) {
			const old = JSON.parse(String(latest.get("summary")));
			if (old.total === 0 && old.error === record.error && old.partial === record.partial) {
				record.id = old.id;
				record.repeats = (old.repeats ?? 1) + 1;
				await latest.update({
					createdAt: record.createdAt,
					summary: JSON.stringify(record)
				}, { transaction });
				return record;
			}
		}
	}
	await syncRecords.create({
		id: record.id,
		directory: directory(q),
		caller: source === "auto" || meta.automatic ? "auto" : importCaller(app),
		createdAt: record.createdAt,
		summary: JSON.stringify(record)
	}, { transaction });
	for (let i = 0; i < changes.length; i += chunk) await syncDetails.create({
		id: hash$1(record.id, i),
		record: record.id,
		position: i,
		payload: JSON.stringify(changes.slice(i, i + chunk))
	}, { transaction });
	return record;
}
const rawDigest = (s) => hash$1(!!s.partial, s.items.map((x) => [
	x.id,
	x.name,
	x.note,
	x.role
]));
function captureSync(q, source, app, received) {
	return async (previous, current, tx) => {
		const p = await syncResult(q, true, tx);
		if (source === "auto") {
			if (p.enabled && (p.name !== "review" || p.note !== "review")) {
				const book = await listManualContacts(q, tx);
				const observed = received ? {
					...current,
					items: current.items.filter((x) => received.has(x.id))
				} : current;
				const { next, changes } = applyDecisions(book[q.kind], observed, {
					name: p.name === "review" ? void 0 : p.name,
					note: p.note === "review" ? void 0 : p.note
				});
				if (changes.length) {
					book[q.kind] = next;
					book.revision++;
					book.updatedAt = Date.now();
					await storeManualBook(q, book, tx);
					await recordSync(q, "resolve", void 0, changes, tx, { automatic: true });
				}
			}
		}
		if (previous.items === current.items) {
			await recordSync(q, source, app, [], tx, { partial: !!current.partial });
			return;
		}
		const old = new Map(previous.items.map((x, i) => [x.id, {
			row: x,
			i
		}]));
		const changes = [];
		const positions = [];
		for (const x of current.items) {
			const item = old.get(x.id);
			old.delete(x.id);
			if (!item || item.row.name !== x.name || item.row.note !== x.note || item.row.role !== x.role) changes.push({
				id: x.id,
				before: item?.row,
				position: item?.i,
				after: x
			});
			else positions.push(item.i);
		}
		for (const { row, i } of old.values()) changes.push({
			id: row.id,
			before: row,
			position: i
		});
		const record = await recordSync(q, source, app, changes, tx, {
			partial: !!current.partial,
			previousPartial: !!previous.partial,
			beforeDigest: rawDigest(previous),
			afterDigest: rawDigest(current)
		});
		if (changes.length && positions.some((value, i) => i > 0 && value < positions[i - 1])) await (await sql()).syncDetails.create({
			id: hash$1(record.id, -1),
			record: record.id,
			position: -1,
			payload: JSON.stringify(positions)
		}, { transaction: tx });
	};
}
function failureReason(error) {
	const info = error;
	const text = [
		info?.code,
		info?.name,
		info?.message
	].join(" ");
	if (info?.status === 429 || /rate limit|限流/i.test(text)) return "平台限流";
	if (info?.status === 401 || info?.status === 403 || /授权|权限/.test(text)) return "账号或授权异常";
	if (/timeout|ETIMEDOUT|超时/i.test(text)) return "平台请求超时";
	if (/离线|断开|无法确定账号|ECONN|ENOTFOUND/i.test(text)) return "账号或连接不可用";
	if (/Sequelize/i.test(text)) return "本地存储异常";
	if (/游标|分页|格式异常|ID 无效/.test(text)) return "平台名单格式或分页异常";
	if (/成员查询失败/.test(text)) return "平台未返回有效的成员列表";
	if (/通讯录查询失败|列表查询失败/.test(text)) return "平台未返回有效的目录数据";
	return "平台名单查询失败";
}
const failedSync = (q, source, app, error) => write(async () => {
	const { db } = await sql();
	await db.transaction(async (tx) => {
		const reason = failureReason(error);
		if (source === "auto") await syncResult(q, false, tx, reason);
		await recordSync(q, source, app, [], tx, { error: reason + "，保留原有名单" });
	});
});
async function listContactSyncRecords(q, app) {
	const { rows, count } = await (await sql()).syncRecords.findAndCountAll({
		where: where$1(q, app),
		...paging(q),
		attributes: ["summary"],
		order: [["createdAt", "DESC"], ["id", "DESC"]]
	});
	return {
		total: count,
		items: rows.map((x) => JSON.parse(String(x.get("summary"))))
	};
}
async function find(q, app) {
	check(validId(q.id), "同步编号无效");
	const row = await (await sql()).syncRecords.findOne({ where: {
		...where$1(q, app),
		id: q.id
	} });
	check(row, "找不到同步记录", 404);
	return {
		row,
		record: JSON.parse(String(row.get("summary")))
	};
}
async function details(id, offset, limit) {
	const start = Math.floor(offset / chunk) * chunk;
	return (await (await sql()).syncDetails.findAll({
		where: {
			record: id,
			position: {
				[Op.gte]: start,
				[Op.lt]: offset + limit
			}
		},
		order: [["position", "ASC"]]
	})).flatMap((r) => JSON.parse(String(r.get("payload")))).slice(offset - start, offset - start + limit);
}
async function getContactSyncDetails(q, app) {
	const { record } = await find(q, app);
	const { offset, limit } = paging(q);
	return {
		record,
		items: offset >= record.total ? [] : await details(record.id, offset, limit)
	};
}
const undoContactSync = (q, authorize, app) => write(async () => {
	check(q.confirm === true, "请确认撤销");
	const { row, record } = await find(q, app);
	check(!app || row.get("caller") === importCaller(app), "只能撤销本插件的操作", 403);
	check(!record.undoneAt && !record.error && record.total > 0, "该记录不可撤销", 409);
	const changes = await details(record.id, 0, record.total);
	check(changes.length === record.total, "记录不完整，无法安全撤销", 409);
	const raw = await read(account(q), q.kind);
	const synced = new Map(raw.items.map((x) => [x.id, x]));
	const finish = async (transaction) => {
		record.undoneAt = Date.now();
		await row.update({ summary: JSON.stringify(record) }, { transaction });
		authorize();
	};
	authorize();
	if (record.source === "resolve") {
		const book = await listManualContacts(q);
		const local = new Map(book[q.kind].map((x) => [x.id, x]));
		for (const x of changes) {
			check(x.before && hash$1(local.get(x.id)) === hash$1(x.after) && hash$1(synced.get(x.id)) === hash$1(x.synced), "本地或平台资料已变更，无法安全撤销", 409);
			local.set(x.id, x.before);
		}
		book[q.kind] = [...local.values()];
		book.revision++;
		book.updatedAt = Date.now();
		await persist(q, book, finish);
	} else {
		check(q.snapshot === true, "请明确确认回退本地平台快照");
		check(rawDigest(raw) === record.afterDigest, "平台快照已变化，无法安全撤销", 409);
		const previous = new Array(raw.items.length - record.added + record.removed);
		for (const x of changes) {
			synced.delete(x.id);
			if (x.before && x.position !== void 0) previous[x.position] = x.before;
		}
		const order = await (await sql()).syncDetails.findByPk(hash$1(record.id, -1));
		const unchanged = synced.values();
		if (order) {
			const positions = JSON.parse(String(order.get("payload")));
			check(Array.isArray(positions) && positions.length === synced.size, "原始顺序记录不完整", 409);
			for (const i of positions) {
				check(Number.isInteger(i) && i >= 0 && i < previous.length && !previous[i], "原始位置无效", 409);
				previous[i] = unchanged.next().value;
			}
		} else for (let i = 0; i < previous.length; i++) if (!previous[i]) previous[i] = unchanged.next().value;
		check(Array.from(previous).every(Boolean), "无法还原原始名单", 409);
		if (record.beforeDigest) check(rawDigest({
			...raw,
			items: previous,
			partial: record.previousPartial
		}) === record.beforeDigest, "原始名单校验失败，未执行撤销", 409);
		const { db } = await sql();
		await db.transaction(async (tx) => {
			await storeSnapshot({
				...raw,
				items: previous,
				partial: record.previousPartial,
				updatedAt: Date.now()
			}, tx, false, void 0, true);
			await finish(tx);
		});
	}
	return record;
});

export { captureSync, failedSync, failureReason, getContactSyncDetails, listContactSyncRecords, recordSync, undoContactSync };