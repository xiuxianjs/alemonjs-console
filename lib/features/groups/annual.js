import { interactionCommand } from "./interaction-command.js";
import { hash, validId } from "../../infrastructure/storage.js";
import { sql, write } from "../../infrastructure/sql.js";
import { annualGroups, group, settings } from "./rules.js";
import { scope } from "./interaction.js";
import { Op } from "sequelize";

// src/features/groups/annual.ts
const hour = 36e5;
const day = 24 * hour;
const utcDay = (time) => Math.floor(time / day) * day;
const yearAt = (now, zone) => new Date(now + zone * hour).getUTCFullYear();
const marker = (key) => hash("annual-through", key);
async function archiveAnnual(now, stopped = () => false) {
	const { db, interactionDays: days, interactionHours: hours } = await sql();
	const end = utcDay(now - 18e4);
	const oldest = Date.UTC(yearAt(now, -12) - 2, 0, 1) - day;
	for (const g of annualGroups()) {
		const key = scope(g), id = marker(key);
		const cursor = await days.findByPk(id);
		let start = Math.max(oldest, Number(cursor?.get("bucket") ?? 0));
		while (start < end) {
			if (stopped()) return;
			const next = await hours.findOne({
				where: {
					directory: key,
					bucket: {
						[Op.gte]: start,
						[Op.lt]: end
					}
				},
				order: [["bucket", "ASC"]],
				attributes: ["bucket"]
			});
			if (!next) break;
			const date = utcDay(Number(next.get("bucket"))), until = date + day;
			const rows = await hours.findAll({
				where: {
					directory: key,
					bucket: {
						[Op.gte]: date,
						[Op.lt]: until
					}
				},
				attributes: [
					"actor",
					"bucket",
					"messages"
				]
			});
			const bins = /* @__PURE__ */ new Map();
			for (const row of rows) {
				const actor = String(row.get("actor")), list = bins.get(actor) ?? [];
				list.push([(Number(row.get("bucket")) - date) / hour, Number(row.get("messages"))]);
				bins.set(actor, list);
			}
			const batch = Array.from(bins, ([actor, counts]) => ({
				id: hash("annual", actor, date),
				directory: key,
				bucket: date,
				actor,
				bins: JSON.stringify(counts)
			}));
			if (!await write(async () => {
				const r = settings(g).rules;
				if (scope(g) !== key || !r.interaction || !(r.annualGroup || r.annualPersonal)) return false;
				await db.transaction(async (transaction) => {
					const previous = await days.findByPk(id, { transaction });
					if (Number(previous?.get("bucket") ?? 0) >= until) return;
					for (let i = 0; i < batch.length; i += 300) await days.bulkCreate(batch.slice(i, i + 300), { transaction });
					await days.upsert({
						id,
						directory: key,
						actor: "",
						bucket: until,
						bins: "[]"
					}, { transaction });
				});
				return true;
			})) break;
			start = until;
		}
	}
	if (stopped()) return;
	await write(() => days.destroy({ where: { bucket: { [Op.lt]: oldest } } }));
}
function getGroupAnnualReport(input) {
	return readAnnual(input, true);
}
async function readAnnual(input, retry) {
	const g = group(input), { rules: r, revision } = settings(g), personal = input.userId !== void 0;
	if (!r.interaction || !(personal ? r.annualPersonal : r.annualGroup)) throw Error("本群未开启此年度报告");
	if (personal && !validId(input.userId)) throw Error("无效成员");
	const zone = r.interactionZone, currentYear = yearAt(Date.now(), zone), year = input.year ?? currentYear;
	if (!Number.isInteger(year) || year < currentYear - 2 || year > currentYear) throw Error("仅支持本年和前两个自然年");
	const key = scope(g), actor = personal ? hash(key, input.userId) : void 0;
	const from = Date.UTC(year, 0, 1) - zone * hour, until = Date.UTC(year + 1, 0, 1) - zone * hour;
	const { interactionDays: days, interactionHours: hours } = await sql();
	const boundary = Number((await days.findByPk(marker(key)))?.get("bucket") ?? 0);
	const monthly = Array(12).fill(0), hourly = Array(24).fill(0), daily = Array((until - from) / day).fill(0);
	const members = /* @__PURE__ */ new Set();
	let messages = 0;
	function add(who, stamp, n) {
		if (stamp < from || stamp >= until) return;
		const local = new Date(stamp + zone * hour);
		members.add(who);
		messages += n;
		monthly[local.getUTCMonth()] += n;
		daily[Math.floor((stamp - from) / day)] += n;
		hourly[local.getUTCHours()] += n;
	}
	const base = {
		directory: key,
		...actor ? { actor } : {}
	};
	if (boundary < until) {
		let last = "";
		for (;;) {
			const live = await hours.findAll({
				where: {
					...base,
					id: { [Op.gt]: last },
					bucket: {
						[Op.gte]: Math.max(from, boundary),
						[Op.lt]: until
					}
				},
				attributes: [
					"id",
					"actor",
					"bucket",
					"messages"
				],
				order: [["id", "ASC"]],
				limit: 1e3
			});
			for (const row of live) {
				last = String(row.get("id"));
				add(String(row.get("actor")), Number(row.get("bucket")), Number(row.get("messages")));
			}
			if (live.length < 1e3) break;
		}
	}
	if (retry && Number((await days.findByPk(marker(key)))?.get("bucket") ?? 0) !== boundary) return await readAnnual(input, false);
	if (boundary > utcDay(from)) {
		let after = "";
		for (;;) {
			const rows = await days.findAll({
				where: {
					...base,
					id: { [Op.gt]: after },
					bucket: {
						[Op.gte]: utcDay(from),
						[Op.lt]: Math.min(boundary, until)
					}
				},
				order: [["id", "ASC"]],
				limit: 1e3
			});
			for (const row of rows) {
				after = String(row.get("id"));
				for (const [h, n] of JSON.parse(String(row.get("bins")))) add(String(row.get("actor")), Number(row.get("bucket")) + h * hour, n);
			}
			if (rows.length < 1e3) break;
		}
	}
	if (settings(g).revision !== revision) throw Error("本群配置已变更");
	return summary();
	function summary() {
		let streak = 0, longestStreak = 0;
		for (const n of daily) {
			streak = n ? streak + 1 : 0;
			longestStreak = Math.max(streak, longestStreak);
		}
		const date = (idx) => idx < 0 ? "" : new Date(from + zone * hour + idx * day).toISOString().slice(0, 10);
		const peak = Math.max(...daily);
		return {
			year,
			currentYear,
			zone,
			personal,
			messages,
			activeMembers: members.size,
			activeDays: daily.filter(Boolean).length,
			longestStreak,
			firstDate: date(daily.findIndex(Boolean)),
			lastDate: date(daily.map(Boolean).lastIndexOf(true)),
			peakDate: date(peak ? daily.indexOf(peak) : -1),
			peakMessages: peak,
			peakHour: messages ? hourly.indexOf(Math.max(...hourly)) : -1,
			monthly,
			hourly
		};
	}
}
async function getGroupAnnualCard(q) {
	const { revision, rules: r } = settings(q);
	const d = await getGroupAnnualReport(q);
	if (settings(q).revision !== revision) throw Error("本群配置已变更");
	const title = d.personal ? "我的年度报告" : "群聊年度报告", rows = [], buttons = [];
	const add = (label, value) => rows.push({
		label,
		value
	});
	add(d.personal ? "我的发言" : "全群消息", d.messages + " 条");
	if (!d.personal) add("活跃成员", d.activeMembers + " 人");
	add("活跃天数", d.activeDays + " 天");
	add("最长连续发言", d.longestStreak + " 天");
	add("最热闹的一天", d.peakDate ? d.peakDate.slice(5) + " · " + d.peakMessages + " 条" : "—");
	add("发言高峰", d.peakHour < 0 ? "—" : d.peakHour + ":00");
	add("最活跃月份", d.messages ? d.monthly.indexOf(Math.max(...d.monthly)) + 1 + " 月" : "—");
	for (let year = d.currentYear; year >= d.currentYear - 2; year--) if (year !== d.year) buttons.push({
		type: "command",
		title: year + " 年",
		command: interactionCommand(title) + " " + year
	});
	if (d.personal ? r.annualGroup : r.annualPersonal) {
		const other = d.personal ? "群聊年度报告" : "我的年度报告";
		buttons.push({
			type: "command",
			title: other,
			command: interactionCommand(other) + " " + d.year
		});
	}
	if (r.interactionMenu) buttons.push({
		type: "command",
		title: "群聊互动",
		command: "/柠檬互动"
	});
	buttons.push({
		type: "command",
		title: "刷新",
		command: interactionCommand(title) + " " + d.year
	});
	return {
		title: d.year + " · " + title,
		subtitle: d.messages ? "有发言记录 " + d.firstDate + " 至 " + d.lastDate + " · UTC" + (d.zone >= 0 ? "+" : "") + d.zone : "本年度暂无发言记录",
		rows,
		buttons,
		trend: {
			label: "每月消息量 · 1 月至 12 月",
			counts: d.monthly
		}
	};
}

export { archiveAnnual, getGroupAnnualCard, getGroupAnnualReport };