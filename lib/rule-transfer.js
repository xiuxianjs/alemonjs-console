import { eventNames, validateEventReply } from "./engine/event-replies.js";
import { validateRules } from "./engine/storage.js";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { assetFile, assetId, assetPattern, check, imagesIn } from "alemonjs/panel";

// src/rule-transfer.ts
const maxFile = 33554432;
const maxImage = 5242880;
const stored = (id) => existsSync(assetFile(id));
function checkedAsset(id) {
	const path = assetFile(id);
	const info = lstatSync(path);
	check(info.isFile() && info.size <= maxImage, "已有素材文件类型或大小异常，请先检查素材库");
	const data = readFileSync(path);
	check(assetId(data) === id, "素材内容与编号不一致，请先恢复原素材");
	return data;
}
function checkReferences(ids, files) {
	for (const id of files.keys()) check(ids.has(id), "文件包含未引用的素材");
	for (const id of ids) if (stored(id)) {
		checkedAsset(id);
		files.delete(id);
	} else check(files.has(id), "缺少引用素材");
}
function referenced(rules) {
	const ids = /* @__PURE__ */ new Set();
	for (const rule of rules) {
		if (rule.image && assetPattern.test(rule.image)) ids.add(rule.image);
		for (const block of rule.blocks ?? []) for (const part of imagesIn(block)) if (part.type === "image") {
			if (assetPattern.test(part.image)) ids.add(part.image);
		} else for (const layer of part.canvas.layers) if (layer.type === "image" && layer.asset !== "@avatar") ids.add(layer.asset);
	}
	return ids;
}
function exportRules(current, triggers) {
	check(Array.isArray(triggers) && triggers.length && triggers.length <= current.length, "请选择要导出的指令");
	const selected = new Set(triggers);
	const rules = current.filter((rule) => selected.has(rule.trigger));
	check(rules.length === triggers.length, "指令已变化，请刷新后重试");
	return pack({
		version: 1,
		rules
	}, rules);
}
function pack(body, rules) {
	const assets = {};
	const bundle = {
		...body,
		assets
	};
	let bytes = Buffer.byteLength(JSON.stringify(bundle));
	check(bytes <= maxFile, "文件超过 32 MiB，请分批导出");
	for (const id of referenced(rules)) {
		const image = checkedAsset(id);
		const size = image.length;
		bytes += 4 * Math.ceil(size / 3) + id.length + 6;
		check(size <= maxImage && bytes <= maxFile, "文件超过 32 MiB，请分批导出");
		assets[id] = image.toString("base64");
	}
	return bundle;
}
function planImport(current, bundle) {
	check(bundle?.version === 1, "请选择版本 1 的自定义指令 JSON 文件");
	check(Buffer.byteLength(JSON.stringify(bundle)) <= maxFile, "文件超过 32 MiB");
	const files = unpack(bundle.assets);
	return planRules(current, bundle.rules, files);
}
function unpack(input) {
	const assets = input ?? {};
	check(typeof assets === "object" && !Array.isArray(assets), "素材列表无效");
	const files = /* @__PURE__ */ new Map();
	for (const [id, encoded] of Object.entries(assets)) {
		check(assetPattern.test(id) && typeof encoded === "string" && encoded.length <= 4 * Math.ceil(maxImage / 3), "素材编号或大小无效");
		const data = Buffer.from(encoded, "base64");
		check(data.length <= maxImage && data.toString("base64") === encoded && assetId(data) === id, "素材内容校验失败");
		files.set(id, data);
	}
	return files;
}
function planRules(current, input, files) {
	const rules = validateRules(input, (id) => files.has(id) || stored(id));
	check(rules.length, "文件中没有指令");
	checkReferences(referenced(rules), files);
	const owners = /* @__PURE__ */ new Map();
	for (const rule of current) for (const name of [rule.trigger, ...rule.aliases]) owners.set(name, rule.trigger);
	const help = current.find((rule) => rule.help);
	return {
		rules,
		entries: rules.map((rule) => {
			const { trigger, aliases, enabled } = rule;
			const name = [trigger, ...aliases].find((key) => owners.has(key) && owners.get(key) !== trigger);
			const reason = name ? "「" + name + "」已由「" + owners.get(name) + "」使用" : rule.help && help && help.trigger !== trigger ? "已有旧版帮助指令" : "";
			const status = reason ? "skip" : owners.has(trigger) ? "replace" : "add";
			return {
				trigger,
				aliases,
				enabled,
				scope: rule.permission?.scope ?? "all",
				status,
				reason
			};
		}),
		files
	};
}
function commitImport(current, bundle, replace, writer) {
	check(typeof replace === "boolean", "请指定同名指令处理方式");
	const { rules, entries, files } = planImport(current, bundle);
	const accepted = rules.filter((_, i) => entries[i].status === "add" || replace && entries[i].status === "replace");
	check(accepted.length, "没有可以导入的指令");
	const merged = new Map(current.map((rule) => [rule.trigger, rule]));
	for (const rule of accepted) merged.set(rule.trigger, rule);
	const next = validateRules([...merged.values()], (id) => files.has(id) || stored(id));
	for (const id of referenced(accepted)) {
		const data = files.get(id);
		if (data) writer.upload(data);
	}
	writer.saveRules(next);
}
function exportEvents(current, events) {
	check(Array.isArray(events) && events.length && events.length <= current.length, "请选择已配置的事件响应");
	const selected = current.filter((r) => events.includes(r.event));
	check(selected.length === events.length, "事件重复或已变化，请刷新");
	return pack({
		version: 1,
		kind: "alemonjs.event-replies",
		responses: selected
	}, selected);
}
function planEvents(current, bundle) {
	check(bundle?.version === 1 && bundle.kind === "alemonjs.event-replies", "请选择版本 1 的事件响应 JSON 文件");
	check(Buffer.byteLength(JSON.stringify(bundle)) <= maxFile, "文件超过 32 MiB");
	const input = bundle.responses;
	check(Array.isArray(input) && input.length > 0 && input.length <= Object.keys(eventNames).length, "无效事件响应列表");
	const files = unpack(bundle.assets);
	const responses = input.map((r) => validateEventReply(r, (id) => files.has(id) || stored(id)));
	const seen = /* @__PURE__ */ new Set();
	const entries = responses.map((r) => {
		check(!seen.has(r.event), "重复事件 " + r.event);
		seen.add(r.event);
		const bubbles = r.blocks.reduce((n, b, i) => n + Number(!i || b.newBubble === true), 0);
		return {
			event: r.event,
			enabled: r.enabled,
			forward: r.forward,
			bubbles,
			status: current.some((old) => old.event === r.event) ? "replace" : "add"
		};
	});
	checkReferences(referenced(responses), files);
	return {
		responses,
		entries,
		files
	};
}
function commitEvents(current, bundle, replace, writer) {
	check(typeof replace === "boolean", "请指定同名事件处理方式");
	const { responses, entries, files } = planEvents(current, bundle);
	const accepted = responses.filter((_, i) => replace || entries[i].status === "add");
	check(accepted.length, "没有可以导入的事件响应");
	for (const id of referenced(accepted)) {
		const data = files.get(id);
		if (data && !stored(id)) writer.upload(data);
	}
	writer.saveEventReplies(accepted);
}

export { commitEvents, commitImport, exportEvents, exportRules, planEvents, planImport };