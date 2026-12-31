// src/features/groups/request-template.ts
const keys = /* @__PURE__ */ new Set([
	"name",
	"openid",
	"openid8",
	"verify",
	"qa",
	"source",
	"risk",
	"bot"
]);
function checkTemplate(template) {
	if (typeof template !== "string" || template.length > 2e3 || template.includes("\0")) throw Error("申请通知模板最多 2000 字符");
	for (const [, key] of template.matchAll(/\{(\w+)\}/g)) if (!keys.has(key)) throw Error("未知的申请通知字段 " + key);
}
function renderRequest(template, r) {
	const values = {
		name: r.name,
		openid: r.userId,
		openid8: r.userId.slice(0, 8),
		verify: r.comment,
		qa: r.questions.slice(0, 3).map((q) => "问题：" + q.question + "\n答案：" + q.answer).join("\n"),
		source: r.source === "invited" ? "被邀请" : r.source,
		risk: r.risk,
		bot: r.isBot ? "注意：这是机器人账号" : ""
	};
	return template.split(/\r?\n/).filter((line) => {
		const fields = Array.from(line.matchAll(/\{(\w+)\}/g));
		return !fields.length || fields.some(([, key]) => keys.has(key) && values[key]);
	}).map((line) => line.replace(/\{(\w+)\}/g, (_, key) => keys.has(key) ? values[key] : "")).join("\n").trim().slice(0, 3500);
}

export { checkTemplate, renderRequest };