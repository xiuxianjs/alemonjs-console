import { sql, write } from "../../infrastructure/sql.js";
import { directory, group } from "./rules.js";
import { kinds } from "./report-settings.js";
import { hash } from "../../infrastructure/storage.js";
import { Op } from "sequelize";

// src/features/groups/report-history.ts
const states = [
	"pending",
	"confirmed",
	"failed",
	"unconfirmed"
];
function childId(id) {
	return hash("group-report-retry", id);
}
function decode(row) {
	const value = {
		source: "legacy",
		from: 0,
		until: 0,
		zone: 0,
		channelId: "",
		revision: 0,
		mode: "",
		reason: "",
		parent: "",
		test: false,
		finished: 0,
		...JSON.parse(String(row.get("detail") || "{}")),
		id: String(row.get("id")),
		started: Number(row.get("started")),
		kind: row.get("kind"),
		state: row.get("state")
	};
	if (value.state === "unconfirmed" && !value.reason) value.reason = "缺少最终回执，请先核对群消息";
	return value;
}
async function readRun(g, id) {
	if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) throw Error("记录编号无效");
	const { groupReportRuns: runs } = await sql();
	const row = await runs.findOne({ where: {
		id,
		directory: directory(g)
	} });
	return row ? decode(row) : void 0;
}
async function listGroupReportRuns(q) {
	const g = group(q), { from = 0, until = 864e13, limit = 20, offset = 0, kind, state } = q;
	if (![
		from,
		until,
		limit,
		offset
	].every(Number.isSafeInteger) || from < 0 || until <= from || until > 864e13 || limit < 1 || limit > 100 || offset < 0 || kind !== void 0 && !kinds.includes(kind) || state !== void 0 && !states.includes(state)) throw Error("报表筛选条件无效");
	const { groupReportRuns: runs } = await sql();
	const where = {
		directory: directory(g),
		started: {
			[Op.gte]: from,
			[Op.lt]: until
		},
		...kind ? { kind } : {},
		...state ? { state } : {}
	};
	const { rows, count } = await runs.findAndCountAll({
		where,
		limit,
		offset,
		order: [["started", "DESC"], ["id", "DESC"]]
	});
	const data = rows.map(decode);
	const ids = data.filter((r) => r.state === "failed").map((r) => childId(r.id));
	const used = new Set(ids.length ? (await runs.findAll({
		attributes: ["id"],
		where: { id: ids }
	})).map((r) => r.get("id")) : []);
	return {
		total: count,
		items: data.map((r) => ({
			...r,
			retryable: r.state === "failed" && !!r.from && !used.has(childId(r.id))
		}))
	};
}
async function claim(g, r, check) {
	const { groupReportRuns: runs } = await sql();
	await write(async () => {
		check();
		if (await runs.findByPk(r.id)) throw Error("该任务已经处理，请刷新记录");
		await runs.create({
			directory: directory(g),
			id: r.id,
			started: r.started,
			kind: r.kind,
			state: r.state,
			detail: JSON.stringify(r)
		});
	});
}
async function finish(r) {
	const { groupReportRuns: runs } = await sql();
	r.finished = Date.now();
	await write(() => runs.update({
		state: r.state,
		detail: JSON.stringify(r)
	}, { where: {
		id: r.id,
		state: "pending"
	} }));
	return r;
}

export { childId, claim, finish, listGroupReportRuns, readRun, states };