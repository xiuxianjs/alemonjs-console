// src/features/groups/interaction-command.ts
const names = {
	群聊互动: "互动",
	群活跃榜: "活跃榜",
	群聊年度报告: "群年度报告"
};
function interactionCommand(title) {
	return "/柠檬" + (names[title] ?? title);
}

export { interactionCommand };