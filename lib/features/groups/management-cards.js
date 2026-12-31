// src/features/groups/management-cards.ts
const action = (title, command = title) => ({
	type: "command",
	title,
	command
});
const callback = (title, command, muteId) => ({
	type: "call",
	title,
	command,
	...muteId ? { muteId } : {}
});
const panel = action("管理面板", "面板");
const field = (label, value) => ({
	label,
	value: String(value)
});
const pageNumber = (raw) => {
	if (!raw) return 1;
	if (!/^[1-9]\d{0,5}$/.test(raw)) throw Error("页码应为正整数");
	return Number(raw);
};
function pages(command, page, total, size) {
	const buttons = [];
	if (page > 1) buttons.push(action("上一页", command + " " + (page - 1)));
	buttons.push(action("刷新", command + " " + page));
	if (page * size < total) buttons.push(action("下一页", command + " " + (page + 1)));
	return buttons;
}
function listCard(title, command, rows, page, total, size = 20, extra = [], prefix = "") {
	return {
		title,
		subtitle: prefix + "共 " + total + " 项 · 第 " + page + " / " + Math.max(1, Math.ceil(total / size)) + " 页",
		rows,
		offset: (page - 1) * size,
		layout: "list",
		buttons: [
			...pages(command, page, total, size),
			...extra,
			panel
		]
	};
}
function configCard(cmd, r, updated) {
	const guard = cmd === "开关";
	const flood = cmd === "刷屏设置";
	const title = guard ? "自动群管" : flood ? "刷屏设置" : "进群验证";
	const enabled = guard || flood ? r.guard : r.verify;
	const state = enabled ? "已开启" : "已关闭";
	const toggle = callback((enabled ? "关闭" : "开启") + (guard ? "群管" : "验证"), (guard ? "开关" : "进群验证") + (enabled ? " 关" : " 开"));
	const controls = guard ? [
		toggle,
		action("违禁词"),
		action("刷屏设置")
	] : flood ? [action("刷新", cmd), action("群管开关", "开关")] : [toggle, action("验证状态")];
	return {
		title,
		subtitle: (updated ? "配置已更新 · " : "") + state,
		rows: guard ? [
			field("自动群管", state),
			field("违禁词", r.words.length + " 条"),
			field("刷屏限制", r.floodSeconds + " 秒内 " + r.floodCount + " 条")
		] : flood ? [
			field("统计窗口", r.floodSeconds + " 秒"),
			field("允许消息", r.floodCount + " 条"),
			field("禁言时长", r.floodMute + " 秒"),
			field("修改示例", "/柠檬管理刷屏设置 10 8 600")
		] : [
			field("入群验证", state),
			field("验证时限", r.timeout + " 秒"),
			field("尝试次数", r.attempts + " 次")
		],
		buttons: [...controls, panel]
	};
}
const states = new Map(Object.entries({
	confirmed: "平台已确认",
	unconfirmed: "结果未确认，请核实平台",
	skipped: "已跳过",
	duplicate: "已处理",
	approved: "已同意",
	rejected: "已拒绝"
}));
const stateText = (state) => states.get(state) ?? state;
function resultCard(title, text, next, target) {
	return {
		title,
		subtitle: "操作结果",
		layout: "result",
		rows: [...target ? [field("成员", target)] : [], field("结果", stateText(text))],
		buttons: [action(next), panel]
	};
}

export { action, callback, configCard, field, listCard, pageNumber, pages, panel, resultCard, stateText };