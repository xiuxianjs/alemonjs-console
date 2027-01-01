import { activeFlows, capabilities, field, flows, outputText, storedTimers, validateFlow, watchSchedule } from "./workflow-store.js";
import { Format, MessageDirect, ResultCode, getConfigValue, logger } from "alemonjs";
import { randomUUID } from "node:crypto";
import { ConsoleError, check, composeBubbles, evaluateAccess } from "alemonjs/panel";
import { setTimeout as setTimeout$1 } from "node:timers/promises";

// src/engine/workflow.ts
const observers = /* @__PURE__ */ new Set();
/** Observe completed real runs without payloads, rendered output or action arguments. */
function onWorkflowFinished(observer) {
	observers.add(observer);
	return () => {
		observers.delete(observer);
	};
}
function notifyFinished(report) {
	if (!observers.size) return;
	const executionId = randomUUID();
	for (const observer of observers) try {
		const steps = report.steps.map(({ status, ms }, i) => ({
			title: "步骤 " + (i + 1),
			status,
			ms,
			detail: ""
		}));
		Promise.resolve(observer({
			...report,
			executionId,
			steps
		})).catch(() => logger.warn("工作流记录订阅失败"));
	} catch {
		logger.warn("工作流记录订阅失败");
	}
}
const history = [];
const actions = /* @__PURE__ */ new Set();
const waiting = /* @__PURE__ */ new Map();
const pendingReports = /* @__PURE__ */ new Map();
function isCurrent(w) {
	const current = (w.trigger.kind === "timer" ? storedTimers() : flows()).find((n) => n.id === w.id);
	return current?.enabled && JSON.stringify(current) === JSON.stringify(w);
}
function cancelPending() {
	for (const [controller, w] of waiting) if (!isCurrent(w)) controller.abort();
}
let running = 0;
function recentFlows() {
	return [...pendingReports.values(), ...history].slice(0, 100);
}
const hhmm = (date) => date.toTimeString().slice(0, 5);
function matches(w, date) {
	const t = w.trigger;
	return t.kind === "webhook" || t.days.includes(date.getDay()) && t.at === hhmm(date);
}
function compare(c, v) {
	switch (c.operator) {
		case "eq": return v === c.value;
		case "ne": return v !== c.value;
		case "prefix": return v.startsWith(c.value);
		case "contains": return v.includes(c.value);
		case "gt":
		case "lt": return !!v.trim() && !!c.value.trim() && Number.isFinite(Number(v)) && Number.isFinite(Number(c.value)) && (c.operator === "gt" ? Number(v) > Number(c.value) : Number(v) < Number(c.value));
	}
}
const timerContext = (w, date) => {
	if (w.trigger.kind !== "timer") throw Error();
	return {
		...w.trigger.target,
		trigger: "timer",
		text: "",
		userId: "",
		userName: "",
		master: false,
		mention: false,
		time: hhmm(date)
	};
};
async function execute(w, c, date, dry, examples = {}, ledger) {
	let step = 0;
	const epoch = generation;
	const report = {
		id: w.id,
		name: w.name,
		time: Date.now(),
		status: "success",
		steps: []
	};
	let start = performance.now();
	let slept = 0;
	let result = "";
	const preview = dry ? { remaining: 12582912 } : void 0;
	const outputs = {};
	const values = () => {
		const vars = {
			...Object.fromEntries(Object.entries(c).filter(([key]) => key !== "payload").map(([k, v]) => [k, String(v)])),
			...outputs,
			...Object.fromEntries(Object.entries(c.payload ?? {}).map(([key, v]) => ["payload." + key, String(v)])),
			"member.name": c.userName,
			"member.id": c.userId,
			result,
			"user.name": c.userName || c.userId || "访客",
			"user.id": c.userId,
			"bot.id": c.botId,
			"message.text": c.text,
			"time.date": date.toLocaleDateString("zh-CN")
		};
		if (result.trimStart().startsWith("{")) try {
			for (const [key, value] of Object.entries(JSON.parse(result))) if (/^[\w-]{1,64}$/.test(key) && [
				"string",
				"number",
				"boolean"
			].includes(typeof value)) vars["result." + key] = String(value);
		} catch {}
		return vars;
	};
	const record = (title, detail, status = "ok") => {
		const now = performance.now();
		report.steps.push({
			title,
			status,
			detail,
			ms: Math.round((now - start) * 100) / 100
		});
		start = now;
		if (status === "error") report.status = "failed";
	};
	const expand = (template) => {
		let remaining = 4001;
		const current = values();
		return template.replace(/\{\{([a-zA-Z]+|(?:result|payload|member)\.[\w-]{1,64})\}\}/g, (_, key) => {
			const value = (Object.hasOwn(current, key) ? current[key] : "").slice(0, remaining);
			remaining -= value.length;
			return value;
		});
	};
	const isPrivate = ["direct", "c2c"].includes(c.scope);
	const allowed = (app) => evaluateAccess(getConfigValue(), {
		platform: c.platform,
		botId: c.botId,
		scope: isPrivate ? "private" : "channel",
		channelId: isPrivate ? void 0 : c.targetId
	}, app, false).allowed;
	const title = c.trigger === "timer" ? "定时触发" : "Webhook 触发";
	if (!matches(w, date)) {
		report.status = "skipped";
		record(title, "日期或时间未匹配", "skip");
	} else if (!allowed()) record(title, "访问策略拒绝", "error");
	else if (!dry && running >= 8) record(title, "已达并发上限", "error");
	else record(title, dry ? "模拟命中" : "已命中");
	const run = async (o, branch = true) => {
		const label = o.kind === "delay" ? "延时" : o.kind === "call" ? "插件 · " + o.action : "发送消息";
		if (!dry && epoch !== generation) return;
		if (report.status !== "success" || !branch) {
			record(label, !branch ? "未进入此分支" : "前序未通过", "skip");
			return;
		}
		if (ledger?.step(++step, o.kind, o.kind === "delay" ? o.seconds : 0)) {
			record(label, "台账已确认，跳过", "skip");
			return;
		}
		if (Date.now() - report.time - slept > 15e3) {
			record(label, "超出执行时间预算", "error");
			return;
		}
		if (o.kind === "delay") {
			if (dry) {
				record(label, "模拟等待 " + o.seconds + " 秒，已跳过实际等待");
				return;
			}
			if (waiting.size >= 64) {
				record(label, "等待队列已满", "error");
				return;
			}
			const controller = new AbortController();
			waiting.set(controller, w);
			pendingReports.set(controller, {
				...report,
				status: "waiting",
				steps: [...report.steps, {
					title: label,
					detail: "等待 " + o.seconds + " 秒",
					status: "ok",
					ms: 0
				}]
			});
			const from = Date.now();
			running--;
			try {
				await setTimeout$1(o.seconds * 1e3, void 0, {
					signal: controller.signal,
					ref: false
				});
				if (!isCurrent(w)) record(label, "任务已更改，取消后续步骤", "error");
				else if (!allowed() || running >= 8) record(label, "恢复执行时访问受限或并发已满", "error");
				else {
					ledger?.done();
					record(label, "已等待 " + o.seconds + " 秒");
				}
			} catch {
				record(label, "任务已变更或服务关闭，取消后续步骤", "error");
			} finally {
				running++;
				waiting.delete(controller);
				pendingReports.delete(controller);
				slept += Date.now() - from;
			}
			return;
		}
		if (o.kind === "call") {
			const entry = capabilities().find((a) => a.id === o.action);
			if (!entry) {
				record(label, "插件未就绪或动作不存在", "error");
				return;
			}
			if (!allowed(entry.app)) {
				record(label, "插件访问策略拒绝", "error");
				return;
			}
			const input = expand(o.input);
			if (input.length > 4e3) {
				record(label, "参数展开后过长", "error");
				return;
			}
			const controller = new AbortController();
			let timer;
			try {
				if (dry) result = Object.hasOwn(examples, entry.id) ? examples[entry.id] : entry.example;
				else {
					if (ledger && (!isCurrent(w) || !allowed(entry.app))) throw Error();
					ledger?.effect("call");
					actions.add(controller);
					result = outputText(await Promise.race([new Promise((_, reject) => {
						timer = setTimeout(() => {
							controller.abort();
							reject(Error());
						}, 3e3);
					}), entry.action.run(input, Object.freeze({ ...c }), controller.signal)]));
				}
				if (typeof result !== "string" || result.length > 2e3) throw Error();
				ledger?.done();
				outputs["action:" + entry.id] = result;
				record(label, dry ? "输入「" + input + "」 → 示例「" + result + "」" : "执行成功");
			} catch {
				record(label, controller.signal.aborted ? "动作超时" : "动作执行失败或返回值无效", "error");
			} finally {
				actions.delete(controller);
				clearTimeout(timer);
			}
			return;
		}
		let formats;
		if (o.blocks) try {
			const messages = await composeBubbles(o.blocks, values(), {
				platform: c.platform,
				userId: c.userId,
				direct: true,
				preview
			});
			if (!messages.length) {
				record(label, "消息内容为空", "error");
				return;
			}
			if (dry) {
				for (const [index, message] of messages.entries()) {
					record(label, messages.length === 1 ? "模拟图文消息" : "模拟气泡 " + (index + 1) + " / " + messages.length);
					report.steps.at(-1).parts = message.parts;
				}
				return;
			}
			formats = messages.map((m) => m.format);
		} catch (error) {
			record(label, error instanceof ConsoleError ? error.message : "图文生成失败，请检查素材或设计图", "error");
			return;
		}
		else {
			const text = expand(o.text ?? "");
			if (!text.trim() || text.length > 4e3) {
				record(label, "消息为空或超过 4000 字", "error");
				return;
			}
			if (dry) {
				record(label, "模拟发送 · " + text);
				return;
			}
			formats = [Format.create().addText(text)];
		}
		try {
			for (const [index, format] of formats.entries()) {
				if (epoch !== generation) return;
				const target = {
					scope: c.scope,
					targetId: c.targetId,
					BotId: c.botId
				};
				if (ledger && (!isCurrent(w) || !allowed())) throw Error();
				if (ledger && !ledger.effect("send", index + 1, formats.length)) {
					record(label, "已确认气泡，跳过", "skip");
					continue;
				}
				const send = async () => {
					const receipts = await MessageDirect.create().sendToTarget({
						target,
						format
					});
					const failure = receipts?.find((r) => r.code !== ResultCode.Ok);
					const success = ledger && failure ? void 0 : receipts?.find((r) => r.code === ResultCode.Ok);
					if (ledger) await retryBusy(() => ledger.receipt(success?.code ?? failure?.code, !!success));
					return {
						failure,
						success
					};
				};
				let timeout;
				const { failure, success } = ledger ? await Promise.race([send(), new Promise((_, reject) => {
					timeout = setTimeout(() => reject(Error("发送超时")), 3e4);
				})]).finally(() => clearTimeout(timeout)) : await send();
				if (success) record(label, "收到成功回执");
				else {
					const code = failure?.code;
					record(label, Number.isInteger(code) ? "平台发送失败，返回码 " + code : "未收到平台确认", "error");
					return;
				}
			}
			ledger?.done();
		} catch (error) {
			record(label, error instanceof ConsoleError ? error.message : "发送失败或平台未确认", "error");
		}
	};
	const locked = !dry && report.status === "success";
	if (locked) running++;
	try {
		for (const s of w.steps) {
			if (s.kind !== "if") {
				await run(s);
				continue;
			}
			const vars = values();
			const paths = [{
				mode: s.mode ?? "all",
				rules: [s, ...s.extra ?? []],
				then: s.yes
			}, ...s.branches ?? []];
			let chosen = -1;
			if (report.status === "success") {
				chosen = paths.findIndex((group) => {
					const test = (r) => compare(r, vars[r.field] ?? "");
					return group.mode === "any" ? group.rules.some(test) : group.rules.every(test);
				});
				record("条件判断", paths.length === 1 && !s.extra?.length ? (dry ? "「" + (vars[s.field] ?? "") + "」 · " : "") + (chosen === 0 ? "满足" : "不满足") : chosen < 0 ? "进入默认分支" : "命中分支 " + (chosen + 1));
			} else record("条件判断", "前序未通过", "skip");
			for (const [i, path] of paths.entries()) for (const o of path.then) await run(o, i === chosen);
			for (const o of s.no) await run(o, chosen === -1);
		}
	} finally {
		if (locked) running--;
	}
	if (!dry && epoch === generation) {
		history.unshift(report);
		notifyFinished(report);
		history.length = Math.min(100, history.length);
	}
	return report;
}
function webhookContext(w, body, date) {
	check(w.trigger.kind === "webhook", "无效的 Webhook");
	check(body && typeof body === "object" && !Array.isArray(body) && Object.keys(body).length <= 32, "请提供最多 32 个字段的 JSON 对象");
	const payload = Object.freeze(JSON.parse(outputText(body)));
	return {
		...w.trigger.target,
		trigger: "webhook",
		payload,
		text: typeof payload.text === "string" ? payload.text : "",
		time: hhmm(date),
		master: false,
		mention: false,
		userName: "",
		userId: ""
	};
}
function runHook(w, body) {
	const date = /* @__PURE__ */ new Date();
	const context = webhookContext(w, body, date);
	check(running < 8, "任务繁忙", 429);
	execute(w, context, date, false).catch(() => logger.error("[console] Webhook 执行异常"));
}
function previewFlow(input) {
	const w = validateFlow(input?.flow);
	const s = input.sample;
	const examples = input.examples ?? {};
	check(typeof examples === "object" && !Array.isArray(examples) && Object.values(examples).every((v) => typeof v === "string" && v.length <= 2e3), "模拟返回值无效");
	const date = new Date(field(s?.date, "模拟时间"));
	check(Number.isFinite(date.getTime()), "模拟时间无效");
	if (w.trigger.kind === "timer") return execute(w, timerContext(w, date), date, true, examples);
	let body;
	try {
		body = JSON.parse(field(s.body, "请求正文", 16384));
	} catch {
		throw new ConsoleError("请求正文需要有效 JSON");
	}
	return execute(w, webhookContext(w, body, date), date, true, examples);
}
let timer;
let generation = 0;
async function retryBusy(write) {
	for (let attempt = 0;; attempt++) try {
		return write();
	} catch (error) {
		if (error.errcode !== 5 || attempt >= 5) throw error;
		await setTimeout$1(30 * (attempt + 1));
	}
}
async function dispatchTimer(w, date, ledger) {
	const epoch = generation;
	let outcome = "failed";
	let reason = "执行异常";
	try {
		ledger.step(0, "start");
		ledger.done();
		const report = await execute(w, timerContext(w, date), date, false, {}, ledger);
		if (report.status === "success") outcome = "success";
		const detail = report.steps.find((s) => s.status === "error")?.detail ?? "";
		reason = outcome === "success" ? "" : /回执|发送|平台/.test(detail) ? "发送未确认" : /并发|队列/.test(detail) ? "并发或队列已满" : /策略|权限|访问/.test(detail) ? "访问受限" : /动作|插件/.test(detail) ? "插件动作未完成" : /时间预算/.test(detail) ? "执行超时" : "步骤未完成";
	} finally {
		await retryBusy(() => ledger.finish(epoch === generation ? outcome : "interrupted", epoch === generation ? reason : "实例已停止"));
	}
}
async function timerPanel(input, write, authorize) {
	const epoch = generation;
	const { ledger, decide } = await import("./timer-ledger.js");
	const actor = authorize();
	check(input && typeof input === "object" && !Array.isArray(input), "参数无效");
	check(epoch === generation, "运行实例已更新", 409);
	if (!write) {
		let jobs = [];
		try {
			jobs = storedTimers();
		} catch {}
		return ledger(jobs, input.page ?? 1, input.exceptions === true, input.account);
	}
	if (input.decision === "retry") check(running < 8, "执行槽位已满，请稍后再试", 429);
	const result = decide(input, input.decision === "review" ? [] : storedTimers(), actor);
	if (result) dispatchTimer(result.job, /* @__PURE__ */ new Date(result.minute * 6e4), result.tracker).catch(() => logger.error("[console] 补执行异常，请核对台账"));
	return { accepted: !!result };
}
async function tickFlows(date = /* @__PURE__ */ new Date()) {
	const minute = Math.floor(date.getTime() / 6e4);
	const deadline = performance.now() + 6e4 - date.getTime() % 6e4;
	const epoch = generation;
	const jobs = storedTimers().filter((w) => matches(w, date));
	if (!jobs.length) return;
	const { claimTimer, enqueueTimers } = await import("./timer-ledger.js");
	if (epoch !== generation) return;
	await retryBusy(() => enqueueTimers(jobs, minute, deadline - performance.now()));
	const started = [];
	try {
		for (const w of jobs) {
			while (epoch === generation) {
				if (performance.now() >= deadline) throw Error("定时任务已超过触发分钟");
				if (running >= 8) {
					await setTimeout$1(50);
					continue;
				}
				if (!isCurrent(w)) break;
				let acquired;
				try {
					acquired = claimTimer(w, minute, true);
				} catch (error) {
					if (error.errcode !== 5) throw error;
					await setTimeout$1(100);
					continue;
				}
				if (acquired) started.push(dispatchTimer(w, date, acquired).then(() => {}, () => logger.error("[console] 定时任务执行异常")));
				break;
			}
			if (epoch !== generation) break;
		}
	} finally {
		await Promise.all(started);
	}
}
function schedule(enabled) {
	clearTimeout(timer);
	if (!enabled) return;
	const epoch = generation;
	function tick() {
		if (epoch !== generation) return;
		timer = setTimeout(tick, 6e4 - Date.now() % 6e4);
		timer.unref();
		tickFlows().catch(() => logger.error("[console] 自动任务调度异常"));
	}
	tick();
}
function stopFlows() {
	generation++;
	for (const action of actions) action.abort();
	watchSchedule(void 0);
	clearTimeout(timer);
	for (const controller of waiting.keys()) controller.abort();
}
function startFlows() {
	stopFlows();
	try {
		flows(true);
		schedule(activeFlows("timer").length > 0);
	} catch {
		logger.error("[console] 自动任务调度异常");
	}
	watchSchedule(schedule);
}

export { cancelPending, onWorkflowFinished, previewFlow, recentFlows, runHook, startFlows, stopFlows, tickFlows, timerPanel };