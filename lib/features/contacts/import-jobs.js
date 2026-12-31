import { config } from "../../app/config.js";
import { importCaller, sql, write } from "../../infrastructure/sql.js";
import { hash as hash$1, validId } from "../../infrastructure/storage.js";
import { directory, importScope, logImport } from "./import-log.js";
import { commitPlan, plan } from "./transfer.js";
import { Op } from "sequelize";
import { check } from "alemonjs/panel";

// src/features/contacts/import-jobs.ts
const attrs = [
	"id",
	"createdAt",
	"updatedAt",
	"state",
	"total",
	"processed",
	"receipt"
];
function view(row) {
	const v = row.get();
	const { invalid: _, retryable = false, retries = 0, ...receipt } = JSON.parse(String(v.receipt));
	return {
		...receipt,
		retries,
		retryable: v.state === "failed" && retryable,
		id: v.id,
		state: v.state,
		total: Number(v.total),
		processed: Number(v.processed),
		createdAt: Number(v.createdAt),
		updatedAt: Number(v.updatedAt)
	};
}
async function getContactImportJob(q, app) {
	check(validId(q.id), "无效的任务编号");
	const row = await (await sql()).contactJobs.findOne({
		attributes: attrs,
		where: {
			...importScope(q, app),
			id: q.id
		}
	});
	check(row, "找不到导入任务", 404);
	return view(row);
}
async function listContactImportJobs(q, app) {
	const { limit = 20, offset = 0 } = q;
	check(Number.isSafeInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit > 0 && limit <= 100, "分页参数无效");
	const { count, rows } = await (await sql()).contactJobs.findAndCountAll({
		where: importScope(q, app),
		attributes: attrs,
		limit,
		offset,
		order: [["createdAt", "DESC"], ["id", "DESC"]]
	});
	return {
		total: count,
		items: rows.map(view)
	};
}
function createContactImportJob(input, authorize, app) {
	return write(async () => {
		check(input.confirm === true && validId(input.requestId) && validId(input.digest), "请确认导入，提供请求编号和预览摘要");
		check(Array.isArray(input.bundle?.contacts) && input.bundle.contacts.length <= 1e5 && Array.isArray(input.bundle.lists), "无效的后台名单");
		const id = hash$1(directory(input), importCaller(app), input.requestId);
		const payload = JSON.stringify({
			input,
			app
		});
		check(Buffer.byteLength(payload) <= 17825792, "导入数据过大，请分批处理");
		const fingerprint = hash$1(payload);
		const { contactJobs } = await sql();
		const previous = await contactJobs.findByPk(id, { attributes: [...attrs, "fingerprint"] });
		authorize();
		if (previous) {
			check(previous.get("fingerprint") === fingerprint, "请求编号已用于其他导入", 409);
			return view(previous);
		}
		const now = Date.now();
		return view(await contactJobs.create({
			id,
			directory: directory(input),
			caller: importCaller(app),
			payload,
			fingerprint,
			createdAt: now,
			updatedAt: now,
			state: "queued",
			total: input.bundle.contacts.length,
			processed: 0,
			receipt: JSON.stringify({ fileName: typeof input.fileName === "string" ? input.fileName.slice(0, 256) : "" })
		}));
	});
}
function changeContactJobState(q, pause, authorize, app) {
	return write(async () => {
		check(validId(q.id), "无效的任务编号");
		const { contactJobs } = await sql();
		authorize();
		const [n] = await contactJobs.update({
			state: pause ? "paused" : "queued",
			updatedAt: Date.now()
		}, { where: {
			...importScope(q, app),
			id: q.id,
			state: { [Op.in]: pause ? ["running", "queued"] : ["paused"] }
		} });
		const job = await getContactImportJob(q, app);
		check(n === 1 || (pause ? job.state === "paused" : ["queued", "running"].includes(job.state)), "任务状态已改变，请刷新后重试", 409);
		return job;
	});
}
async function prepareRetry(q, app) {
	check(validId(q.id), "无效的任务编号");
	const row = await (await sql()).contactJobs.findOne({ where: {
		...importScope(q, app),
		id: q.id,
		state: "failed"
	} });
	check(row && row.get("payload"), "仅保留原始数据的失败任务可以重试", 409);
	const { input, app: original } = JSON.parse(String(row.get("payload")));
	check(view(row).retryable, "请修正失败行后重新导入", 409);
	if (original) check(config().pushers?.includes(original) && config().moderators?.includes(original), "原插件未获名单管理权限", 403);
	const { summary } = await plan(input);
	const job = view(row);
	return {
		row,
		input,
		original,
		job,
		summary,
		digest: hash$1(job.id, job.retries, summary.digest)
	};
}
function previewContactJobRetry(q, app) {
	return write(async () => {
		const { summary, digest, input } = await prepareRetry(q, app);
		return {
			...summary,
			digest,
			overwrite: !!input.overwrite
		};
	});
}
function retryContactImportJob(q, authorize, app) {
	return write(async () => {
		check(q.confirm === true, "请先确认重试");
		const { row, input, original, job, summary, digest } = await prepareRetry(q, app);
		check(q.digest === digest, "目标名单或任务已变化，请重新预览", 409);
		authorize();
		const payload = JSON.stringify({
			input: {
				...input,
				digest: summary.digest
			},
			app: original
		});
		await row.update({
			payload,
			processed: 0,
			state: "queued",
			updatedAt: Date.now(),
			receipt: JSON.stringify({
				fileName: job.fileName,
				retries: job.retries + 1
			})
		});
		return view(row);
	});
}
function cancelContactImportJob(q, authorize, app) {
	return write(async () => {
		check(q.confirm === true && validId(q.id), "请确认取消导入");
		const { contactJobs } = await sql();
		authorize();
		const [n] = await contactJobs.update({
			state: "cancelled",
			payload: null,
			updatedAt: Date.now()
		}, { where: {
			...importScope(q, app),
			id: q.id,
			state: { [Op.in]: [
				"queued",
				"running",
				"paused",
				"failed"
			] }
		} });
		const job = await getContactImportJob(q, app);
		check(n === 1 || job.state === "cancelled", "任务已结束，成功的导入请在记录中撤销", 409);
		return job;
	});
}
let enabled = false;
let running;
let timer;
async function processNext() {
	const { contactJobs, db } = await sql();
	const job = await write(async () => {
		if (!enabled) return;
		const row = await contactJobs.findOne({
			where: {
				state: "queued",
				[Op.or]: [{ caller: { [Op.ne]: importCaller() } }, { createdAt: { [Op.lte]: Date.now() - 5e3 } }]
			},
			order: [["createdAt", "ASC"], ["id", "ASC"]]
		});
		if (!row) return;
		const [claimed] = await contactJobs.update({
			state: "running",
			updatedAt: Date.now()
		}, { where: {
			id: row.get("id"),
			state: "queued"
		} });
		if (claimed) return row;
	});
	if (!job) return;
	const { id, fileName, total, retries, processed } = view(job);
	const { invalid } = JSON.parse(String(job.get("receipt")));
	const { input, app } = JSON.parse(String(job.get("payload")));
	const where = {
		id,
		state: "running"
	};
	const authorize = () => {
		if (!enabled) throw Error("导入服务正在停止");
		if (app) check(config().pushers?.includes(app) && config().moderators?.includes(app), "插件导入授权已失效", 403);
	};
	const issues = [];
	try {
		authorize();
		const prepared = await plan(input, issues, async (done, bad) => {
			authorize();
			if (!done) return;
			const [n] = await write(() => contactJobs.update({
				processed: done,
				receipt: JSON.stringify({
					fileName,
					retries,
					invalid: bad
				}),
				updatedAt: Date.now()
			}, { where }));
			if (!n) throw Error("任务已暂停或取消");
		}, Array.isArray(invalid) ? {
			processed,
			invalid
		} : void 0);
		await write(async () => {
			authorize();
			if (!await contactJobs.count({ where })) return;
			await commitPlan(input, prepared, authorize, app, async (transaction, importId) => {
				const receipt = {
					retries,
					fileName,
					importId,
					accepted: prepared.summary.added + prepared.summary.existing,
					skipped: issues.length
				};
				const [n] = await contactJobs.update({
					state: "completed",
					processed: total,
					payload: null,
					updatedAt: Date.now(),
					receipt: JSON.stringify(receipt)
				}, {
					where,
					transaction
				});
				check(n === 1, "导入已取消", 409);
			});
		});
	} catch (e) {
		if (!enabled) return;
		const retryable = e?.status !== 400;
		const failedRows = retryable ? 0 : issues.length;
		const error = e instanceof Error && !e.name.startsWith("Sequelize") ? e.message.slice(0, 512) : "导入事务失败";
		await write(() => db.transaction(async (transaction) => {
			const [n] = await contactJobs.update({
				state: "failed",
				...!retryable ? { payload: null } : {},
				updatedAt: Date.now(),
				receipt: JSON.stringify({
					fileName,
					error,
					retries,
					retryable
				})
			}, {
				where,
				transaction
			});
			if (!n) return;
			const record = await logImport(input, input, app, {
				count: 0,
				added: 0
			}, failedRows ? issues : [{
				line: 0,
				id: "",
				reason: error
			}], void 0, transaction);
			await contactJobs.update({ receipt: JSON.stringify({
				fileName,
				error,
				retries,
				retryable,
				failedRows,
				importId: record.id
			}) }, {
				where: { id },
				transaction
			});
		}));
	}
}
function tickContactImports() {
	if (!enabled || running) return running;
	running = processNext().finally(() => {
		running = void 0;
	});
	return running;
}
async function startContactImports() {
	if (enabled) return;
	const { contactJobs } = await sql();
	await contactJobs.update({
		state: "queued",
		updatedAt: Date.now()
	}, { where: { state: "running" } });
	enabled = true;
	timer = setInterval(() => void tickContactImports()?.catch(() => console.warn("[alemonjs-console] 后台导入队列异常")), 1e3);
	timer.unref();
}
async function stopContactImports() {
	enabled = false;
	clearInterval(timer);
	await Promise.allSettled([running]);
}

export { cancelContactImportJob, changeContactJobState, createContactImportJob, getContactImportJob, listContactImportJobs, previewContactJobRetry, retryContactImportJob, startContactImports, stopContactImports, tickContactImports };