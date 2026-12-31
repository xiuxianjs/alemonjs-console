import { content } from "./storage.js";
import { Format, Media, ResultCode, logger, useMessage } from "alemonjs";
import { assetFile, assetPattern, catalog, composeBubbles, permissionReason, reportCommand, resolveValues, variableList as variableList$1 } from "alemonjs/panel";

// src/engine/replies.ts
function variableList() {
	return [...variableList$1(), {
		key: "help.commands",
		title: "可见指令目录",
		example: ""
	}];
}
const messages = ["message.create", "private.message.create"];
function matchReply(event, select) {
	if (!messages.includes(select) || typeof event["MessageText"] !== "string") return;
	if ("IsBot" in event && event.IsBot || event.BotId && event.BotId === event["UserId"]) return;
	try {
		const { lookup } = content();
		const text = event["MessageText"].trim();
		return lookup.get(text);
	} catch {
		logger.error("[console] 无法载入自定义指令，已继续插件分发");
	}
}
function helpText(rules, entries) {
	const labels = /* @__PURE__ */ new Map();
	for (const r of rules) if (r.enabled && !r.help) labels.set(r.trigger, r.trigger);
	for (const e of entries) if (!labels.has(e.trigger)) labels.set(e.trigger, e.trigger + (e.description ? "  " + e.description : ""));
	return [...labels.values()].join("\n") || "暂无可用指令";
}
async function sendReply(rule, event, select, signal) {
	const report = (outcome) => reportCommand(event, select, "console", "custom", rule.trigger, outcome);
	try {
		if (permissionReason(rule.permission, event)) {
			report("denied");
			return;
		}
		const format = Format.create();
		const directory = () => helpText(content().rules.filter((r) => r.trigger !== rule.trigger && !permissionReason(r.permission, event)), catalog(event, select));
		const image = (source) => format.addImage(Media.image(assetPattern.test(source) ? { filePath: assetFile(source) } : { url: source }));
		if (rule.blocks) {
			const values = await resolveValues(rule.blocks, event, { "help.commands": directory });
			let supplemented = false;
			const messages = await composeBubbles(rule.blocks, values, {
				clippedCaption(keys) {
					if (supplemented || !keys.includes("help.commands")) return;
					supplemented = true;
					return values["help.commands"];
				},
				platform: event.Platform,
				userId: event["UserId"],
				fallback: () => {
					logger.warn("[console] 设计图生成失败，使用文字回复");
				}
			});
			for (const message of messages) {
				if (signal.aborted) return;
				if (!(await useMessage(event)[0].send({ format: message.format }))?.some((r) => r.code === ResultCode.Ok)) throw new Error("发送失败");
			}
			report("completed");
			return;
		} else {
			const text = [rule.text, rule.automatic ? directory() : ""].filter(Boolean).join("\n");
			if (text) format.addText(text);
			if (rule.image) image(rule.image);
		}
		report((await useMessage(event)[0].send({ format }))?.some((r) => r.code === ResultCode.Ok) ? "completed" : "failed");
	} catch {
		report("failed");
		logger.error("[console] 自定义指令发送失败");
	}
}

export { helpText, matchReply, sendReply, variableList };