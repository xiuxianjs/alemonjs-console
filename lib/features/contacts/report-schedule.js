import { hash as hash$1, key, validId } from "../../infrastructure/storage.js";
import { sql, write } from "../../infrastructure/sql.js";
import { get, put } from "./settings.js";
import { scope } from "./policy.js";
import { permittedCaller, routes, validateTargets } from "./notifications.js";
import { getContactSyncNotificationStats } from "./notification-history.js";
import { notificationReportTables } from "./notification-report.js";
import { Op } from "sequelize";
import { check } from "alemonjs/panel";

// src/features/contacts/report-schedule.ts
const sections = [
	"overview",
	"trend",
	"failures",
	"platforms",
	"bots",
	"switches"
];
const store = hash$1("contact-report-plans-v1");
const rules = () => get(store, {});
const dir = (a) => key(a, a.kind);
function planKey(a) {
	check([
		"day",
		"week",
		"month"
	].includes(a.period), "请选择日报、周报或月报");
	return hash$1(dir(scope(a)), a.period);
}
const day = 864e5;
function reportWindow(p, now) {
	const fmt = new Intl.DateTimeFormat("en-US", {
		timeZone: p.timeZone,
		year: "numeric",
		month: "numeric",
		day: "numeric",
		hour: "numeric",
		minute: "numeric",
		hourCycle: "h23"
	});
	const local = (instant) => {
		const values = Object.fromEntries(fmt.formatToParts(instant).map((x) => [x.type, Number(x.value)]));
		return Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute);
	};
	const instant = (label) => {
		const guesses = [-864e5, day].map((delta) => label + (label + delta - local(label + delta))).sort((a, b) => a - b);
		for (const g of guesses) if (local(g) === label) return g;
		let [lo, hi] = guesses;
		while (hi - lo > 6e4) {
			const mid = lo + Math.floor((hi - lo) / 12e4) * 6e4;
			if (local(mid) < label) lo = mid;
			else hi = mid;
		}
		return hi;
	};
	const today = Math.floor(local(now) / day) * day, d = new Date(today);
	const start = (n) => p.period === "day" ? today + n * day : p.period === "week" ? today - (d.getUTCDay() + 6) % 7 * day + n * 7 * day : Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1);
	const [h, m] = p.time.split(":").map(Number);
	const due = (n) => instant(start(n) + (p.period === "day" ? 0 : p.period === "week" ? p.weekday - 1 : Math.min(p.monthDay, (start(n + 1) - start(n)) / day) - 1) * day + (h * 60 + m) * 6e4);
	const n = due(0) <= now ? 0 : -1;
	return {
		due: due(n),
		next: due(n + 1),
		from: instant(start(n - 1)),
		until: instant(start(n)),
		label: new Date(start(n - 1)).toISOString().slice(0, 10) + " 至 " + (/* @__PURE__ */ new Date(start(n) - day)).toISOString().slice(0, 10)
	};
}
async function getContactSyncReportSchedule(q) {
	return (await rules())[planKey(q)]?.plan ?? {
		...scope(q),
		period: q.period,
		revision: 0,
		enabled: false,
		timeZone: "Asia/Shanghai",
		time: "09:00",
		weekday: 1,
		monthDay: 1,
		sections: [...sections],
		targets: [],
		retries: 2,
		retrySeconds: 300,
		allSources: false
	};
}
const int = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
function setContactSyncReportSchedule(q, authorize, app) {
	const a = scope(q), k = planKey(q);
	check(q.confirm === true && typeof q.enabled === "boolean" && typeof q.allSources === "boolean", "请确认报表设置和数据范围");
	check(typeof q.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(q.time) && int(q.weekday, 1, 7) && int(q.monthDay, 1, 31), "发送时间或日期无效");
	check(typeof q.timeZone === "string" && q.timeZone.length > 0 && q.timeZone.length <= 128, "时区无效");
	check(int(q.retries, 0, 5) && int(q.retrySeconds, 30, 86400), "重试次数 0 至 5，间隔 30 至 86400 秒");
	check(Array.isArray(q.sections) && q.sections.length > 0 && q.sections.every((s) => sections.includes(s)), "请选择有效的报表内容");
	const targets = validateTargets(a, q.targets, q.enabled);
	return write(async () => {
		const book = await rules();
		check(q.revision === (book[k]?.plan.revision ?? 0), "报表计划已变化，请刷新", 409);
		const { timeZone, time, period, weekday, monthDay, retries, retrySeconds, enabled, allSources } = q;
		const next = reportWindow(q, Date.now()).next;
		const plan = {
			...a,
			period,
			timeZone,
			time,
			weekday,
			monthDay,
			retries,
			retrySeconds,
			enabled,
			allSources,
			targets,
			sections: [...new Set(q.sections)],
			revision: q.revision + 1,
			nextAt: enabled ? next : void 0
		};
		book[k] = {
			plan,
			app
		};
		authorize();
		const { db, reportRuns } = await sql();
		await db.transaction(async (tx) => {
			await put(store, book, tx);
			const pending = await reportRuns.findAll({
				attributes: ["id", "payload"],
				where: {
					directory: dir(a),
					period,
					dueAt: { [Op.lt]: never }
				},
				transaction: tx
			});
			for (const row of pending) {
				const job = JSON.parse(String(row.get("payload")));
				let changed = false;
				for (const d of job.deliveries) if (d.state === "pending" && (!d.attempts.length || d.nextAt !== void 0 || d.attempts.at(-1)?.result === "failed")) {
					d.state = "cancelled";
					delete d.nextAt;
					changed = true;
				}
				if (changed) {
					job.revision++;
					await reportRuns.update(fields(job), {
						where: { id: job.id },
						transaction: tx
					});
				}
			}
			authorize();
		});
		return plan;
	});
}
const title = {
	day: "日报",
	week: "周报",
	month: "月报"
};
const rate = (n) => n === null ? "暂无" : (n * 100).toFixed(1) + "%";
function message(p, s, label) {
	const lines = ["【同步通知" + title[p.period] + "】" + label + "（" + p.timeZone + "）", (p.allSources ? "所有平台" : p.platform + " / " + p.botId) + " · " + (p.kind === "friends" ? "好友" : "群聊") + "名单"];
	function top(name, items, limit = 5) {
		lines.push(name + (items.length > limit ? "（前 " + limit + " 项）" : "") + " · " + (items.slice(0, limit).join("，") || "无"));
	}
	const clean = (x) => x.replace(/[\r\n]/g, " ").slice(0, 64);
	for (const section of p.sections) switch (section) {
		case "overview":
			lines.push("通知 " + s.total + " 条，成功 " + s.confirmed + "，失败 " + s.failed + "，未确认 " + s.unconfirmed + "，处理中 " + s.pending + "，取消 " + s.cancelled + "，成功率 " + rate(s.successRate));
			break;
		case "trend":
			lines.push("每日发送（成功/尝试） · " + s.trend.map((x) => x.start.slice(5) + " " + x.confirmed + "/" + x.attempts).join("，"));
			break;
		case "failures":
			top("失败原因", s.failureReasons.map((x) => clean(x.reason) + " " + x.count + " 次"));
			break;
		case "platforms":
			top("平台成功率", s.platforms.map((x) => x.platform + " " + rate(x.successRate)));
			break;
		case "bots":
			top("机器人成功率", s.senders.map((x) => x.platform + "/" + clean(x.botId) + " " + rate(x.successRate)));
			break;
		case "switches": lines.push("主备切换 " + s.switches + " 次，切换后成功 " + s.rescued + " 条，主账号成功率 " + rate(s.primary.successRate) + "，备用账号 " + rate(s.backup.successRate));
	}
	return lines.join("\n");
}
const summary = (job) => {
	const { targets, app, retryApps, retries, retrySeconds, ...r } = job;
	return r;
};
const never = 864e13;
function fields(job) {
	return {
		payload: JSON.stringify(job),
		dueAt: Math.min(never, ...job.deliveries.map((d) => d.state === "pending" ? d.nextAt ?? 0 : never))
	};
}
async function load(id) {
	const row = await (await sql()).reportRuns.findByPk(id, { attributes: ["payload"] });
	return row ? JSON.parse(String(row.get("payload"))) : void 0;
}
async function save(job, authorize = () => {}) {
	job.revision++;
	const { db, reportRuns } = await sql();
	await db.transaction(async (transaction) => {
		await reportRuns.update(fields(job), {
			where: { id: job.id },
			transaction
		});
		authorize();
	});
}
async function listContactSyncReports(q) {
	const a = scope(q), { limit = 10, offset = 0, period } = q;
	check(int(limit, 1, 50) && int(offset, 0, Number.MAX_SAFE_INTEGER) && (!period || [
		"day",
		"week",
		"month"
	].includes(period)), "报表查询范围无效");
	const { rows, count } = await (await sql()).reportRuns.findAndCountAll({
		attributes: ["payload"],
		where: {
			directory: dir(a),
			...period ? { period } : {}
		},
		order: [["createdAt", "DESC"], ["id", "DESC"]],
		limit,
		offset
	});
	return {
		total: count,
		items: rows.map((row) => summary(JSON.parse(String(row.get("payload")))))
	};
}
async function getContactSyncReport(q) {
	check(validId(q.id), "报表编号无效");
	const row = await (await sql()).reportRuns.findOne({ where: {
		id: q.id,
		directory: dir(scope(q))
	} });
	check(row, "找不到该目录的报表", 404);
	return {
		...summary(JSON.parse(String(row.get("payload")))),
		tables: JSON.parse(String(row.get("tables")))
	};
}
async function valid(job, index) {
	const rule = (await rules())[planKey({
		...job.source,
		period: job.period
	})];
	return !!rule?.plan.enabled && rule.plan.revision === job.planRevision && permittedCaller(job.app) && (index === void 0 || permittedCaller(job.retryApps?.[index]));
}
async function retryContactSyncReport(q, authorize, app) {
	const a = scope(q);
	check(q.confirm === true && validId(q.id), "请确认重试报表");
	return write(async () => {
		const job = await load(q.id);
		check(job && dir(job.source) === dir(a) && job.revision === q.revision && await valid(job), "记录或计划已变化，请刷新", 409);
		let count = 0;
		job.deliveries.forEach((d, i) => {
			if (d.state === "failed" && (q.targetIndex === void 0 || q.targetIndex === i)) {
				job.retryApps ??= {};
				if (app) job.retryApps[i] = app;
				else delete job.retryApps[i];
				d.state = "pending";
				d.round = 0;
				d.nextAt = 0;
				count++;
			}
		});
		check(count, "没有可重试的失败对象");
		authorize();
		await save(job, authorize);
		return summary(job);
	});
}
async function generate(k, rule, now) {
	const p = rule.plan, source = scope(p), w = reportWindow(p, now);
	const id = hash$1(k, w.label);
	const { db, reportRuns } = await sql();
	let data;
	if (!await reportRuns.findByPk(id, { attributes: ["id"] })) {
		const query = {
			...source,
			period: "day",
			from: w.from,
			until: w.until,
			timeZone: p.timeZone,
			allSources: p.allSources
		};
		const stats = await getContactSyncNotificationStats(query);
		const tables = notificationReportTables({
			...query,
			format: "xlsx"
		}, stats).tables.filter((_, i) => p.sections.includes(sections[Math.min(i, 5)]));
		const overview = tables.find((x) => x.name === "统计概览");
		if (overview) overview.rows.splice(0, 1, ["报表", title[p.period]], ["统计日期", w.label], ["趋势粒度", "日"]);
		data = {
			job: {
				id,
				source,
				period: p.period,
				revision: 1,
				planRevision: p.revision,
				createdAt: now,
				from: w.from,
				until: w.until,
				due: w.due,
				label: w.label,
				text: message(p, stats, w.label),
				targets: p.targets,
				app: rule.app,
				retries: p.retries,
				retrySeconds: p.retrySeconds,
				deliveries: p.targets.map(() => ({
					state: "pending",
					round: 0,
					attempts: []
				}))
			},
			tables
		};
	}
	await write(async () => {
		const book = await rules();
		if (book[k]?.plan.revision !== p.revision || book[k].plan.nextAt !== p.nextAt || !permittedCaller(rule.app)) return;
		book[k].plan.nextAt = w.next;
		await db.transaction(async (transaction) => {
			if (data) await reportRuns.create({
				id,
				directory: dir(source),
				period: p.period,
				createdAt: now,
				tables: JSON.stringify(data.tables),
				...fields(data.job)
			}, { transaction });
			await put(store, book, transaction);
		});
	});
}
async function reportAllowed(ref, requestId) {
	if (!ref.report) return false;
	const job = await load(ref.report), d = job?.deliveries[Number(ref.target)];
	return !!job && d?.state === "pending" && d.nextAt === void 0 && d.attempts.at(-1)?.requestId === requestId && valid(job, Number(ref.target));
}
async function deliver(id, index, now, submit) {
	for (;;) {
		const plan = await write(async () => {
			const j = await load(id);
			if (!j) return;
			const d = j.deliveries[index];
			if (d.state !== "pending" || (d.nextAt ?? 0) > now) return;
			const last = d.attempts.at(-1);
			const order = routes(j.source, j.targets[index]);
			if (!last || last.result === "failed") {
				if (!await valid(j, index)) {
					d.state = "cancelled";
					delete d.nextAt;
					await save(j);
					return;
				}
				const role = !last || d.nextAt !== void 0 ? 0 : last.role + 1;
				delete d.nextAt;
				const requestId = "report-" + hash$1(id, index, d.attempts.length);
				d.attempts.push({
					...order[role],
					requestId,
					role,
					startedAt: now,
					result: "waiting"
				});
				await save(j);
			}
			const a = d.attempts.at(-1);
			const { platform, botId, ...target } = order[a.role];
			return {
				platform,
				botId,
				target,
				ref: {
					report: id,
					directory: dir(j.source),
					target: String(index),
					incident: j.due,
					recovery: false
				},
				requestId: a.requestId,
				text: j.text
			};
		});
		if (!plan) return;
		const { platform, botId, target, ref, requestId, text } = plan;
		const item = (await submit({
			platform,
			botId,
			targets: [target],
			requestId,
			blocks: [{
				type: "text",
				text
			}],
			confirm: true
		}, ref))?.items[0];
		if (!await write(async () => {
			const j = await load(id);
			if (!j) return;
			const d = j.deliveries[index], a = d.attempts.at(-1);
			if (d.state !== "pending" || a?.requestId !== requestId) return;
			const allowed = await valid(j, index);
			if (item?.state === "sending" || item?.state === "waiting" && allowed) {
				if (a.result !== item.state) {
					a.result = item.state;
					await save(j);
				}
				return;
			}
			a.endedAt = Math.max(now, Date.now());
			a.result = item?.state === "waiting" ? "cancelled" : item?.state === "failed" && item.confirmed ? "unconfirmed" : item?.state ?? "failed";
			if (a.result !== "confirmed") a.reason = !allowed ? "报表计划已变化或授权失效" : item?.error || "报表推送未创建或已取消";
			let next = false;
			if (a.result === "failed" && allowed) {
				if (a.role + 1 < routes(j.source, j.targets[index]).length) next = true;
				else if (d.round < j.retries) {
					d.round++;
					d.nextAt = a.endedAt + j.retrySeconds * 1e3;
				} else d.state = "failed";
			} else d.state = a.result === "failed" ? "cancelled" : a.result;
			await save(j);
			return next;
		})) return;
	}
}
async function dispatchReports(submit, now = Date.now()) {
	for (const [k, rule] of Object.entries(await rules())) {
		if (!rule.plan.enabled || !rule.plan.nextAt || rule.plan.nextAt > now || !permittedCaller(rule.app)) continue;
		try {
			await generate(k, rule, now);
		} catch {
			console.warn("[alemonjs-console] 报表生成失败，稍后重试", k);
		}
	}
	const jobs = await (await sql()).reportRuns.findAll({
		attributes: ["id", "payload"],
		where: { dueAt: { [Op.lte]: now } }
	});
	for (const row of jobs) {
		const j = JSON.parse(String(row.get("payload")));
		for (const [i, d] of j.deliveries.entries()) {
			if (d.state !== "pending" || (d.nextAt ?? 0) > now) continue;
			try {
				await deliver(j.id, i, now, submit);
			} catch {
				console.warn("[alemonjs-console] 报表推送待核对", j.id, i);
			}
		}
	}
}
const retentionStore = hash$1("contact-report-retention-v1");
const retentionRules = () => get(retentionStore, {});
async function getContactSyncReportRetention(q) {
	const { days, revision } = (await retentionRules())[planKey(q)] ?? {
		days: 0,
		revision: 0
	};
	return {
		days,
		revision
	};
}
function setContactSyncReportRetention(q, authorize, app) {
	const k = planKey(q);
	check(q.confirm === true && int(q.days, 0, 3650), "请确认报表保留天数，0 表示永久保留");
	return write(async () => {
		const book = await retentionRules();
		check((book[k]?.revision ?? 0) === q.revision, "保留期限已变化，请刷新", 409);
		const next = {
			days: q.days,
			revision: q.revision + 1
		};
		book[k] = {
			...next,
			source: {
				...scope(q),
				period: q.period
			},
			app
		};
		await (await sql()).db.transaction(async (tx) => {
			await put(retentionStore, book, tx);
			authorize();
		});
		return next;
	});
}
async function exportContactSyncReportArchive(q) {
	planKey(q);
	const { limit = 10, cursor } = q;
	check(int(limit, 1, 25) && (cursor === void 0 || cursor && validId(cursor.id) && int(cursor.createdAt, 0, never)), "报表归档范围无效");
	const rows = await (await sql()).reportRuns.findAll({
		attributes: ["payload", "tables"],
		where: {
			directory: dir(scope(q)),
			period: q.period,
			...cursor ? { [Op.or]: [{ createdAt: { [Op.lt]: cursor.createdAt } }, {
				createdAt: cursor.createdAt,
				id: { [Op.lt]: cursor.id }
			}] } : {}
		},
		order: [["createdAt", "DESC"], ["id", "DESC"]],
		limit: limit + 1
	});
	const items = rows.slice(0, limit).map((row) => ({
		...summary(JSON.parse(String(row.get("payload")))),
		tables: JSON.parse(String(row.get("tables")))
	}));
	const last = items.at(-1);
	return {
		items,
		...last && rows.length > limit ? { next: {
			createdAt: last.createdAt,
			id: last.id
		} } : {}
	};
}
async function expired(rule, now) {
	const { reportRuns } = await sql();
	const base = {
		directory: dir(rule.source),
		period: rule.source.period
	};
	const latest = await reportRuns.findOne({
		where: base,
		attributes: ["id"],
		order: [["createdAt", "DESC"], ["id", "DESC"]]
	});
	const cutoff = now - rule.days * day;
	const ids = [];
	let after = "";
	for (;;) {
		const rows = await reportRuns.findAll({
			attributes: ["id", "payload"],
			where: {
				...base,
				createdAt: { [Op.lt]: cutoff },
				dueAt: never,
				id: { [Op.gt]: after }
			},
			order: [["id", "ASC"]],
			limit: 100
		});
		for (const row of rows) {
			after = String(row.get("id"));
			if (after === latest?.get("id")) continue;
			if (JSON.parse(String(row.get("payload"))).deliveries.every((d) => (d.state === "confirmed" || d.state === "cancelled") && d.attempts.every((a) => (a.endedAt ?? a.startedAt) < cutoff))) ids.push(after);
		}
		if (rows.length < 100) return ids;
	}
}
function pruneReports(now = Date.now()) {
	return sweepReports(now);
}
async function sweepReports(now, manual) {
	const book = await retentionRules();
	const keys = manual ? [planKey(manual.q)] : Object.keys(book);
	let deleted = 0;
	for (const k of keys) {
		const rule = book[k];
		if (manual) check(manual.q.confirm === true && rule?.days && rule.revision === manual.q.revision, "请确认已保存的非零保留期和版本", 409);
		if (!rule?.days || !manual && !permittedCaller(rule.app)) continue;
		const ids = await expired(rule, now);
		for (let i = 0; i < ids.length; i += 100) {
			const count = await write(async () => {
				const current = (await retentionRules())[k];
				if (current?.revision !== rule.revision || !manual && !permittedCaller(current.app)) return -1;
				const { db, reportRuns } = await sql();
				return db.transaction(async (transaction) => {
					manual?.authorize();
					const n = await reportRuns.destroy({
						where: {
							directory: dir(rule.source),
							period: rule.source.period,
							dueAt: never,
							id: { [Op.in]: ids.slice(i, i + 100) }
						},
						transaction
					});
					manual?.authorize();
					return n;
				});
			});
			if (count < 0) break;
			deleted += count;
		}
	}
	return { deleted };
}
function cleanContactSyncReports(q, authorize) {
	return sweepReports(Date.now(), {
		q,
		authorize
	});
}

export { cleanContactSyncReports, dispatchReports, exportContactSyncReportArchive, getContactSyncReport, getContactSyncReportRetention, getContactSyncReportSchedule, listContactSyncReports, pruneReports, reportAllowed, reportWindow, retryContactSyncReport, sections, setContactSyncReportRetention, setContactSyncReportSchedule };