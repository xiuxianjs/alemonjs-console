// src/panel-access.ts
const cardSources = {
	panel: ["getGroupRules", "listJoinRequests"],
	help: ["getGroupHelp"],
	ranking: ["listSpeakers"],
	inactive: ["listSpeakers"],
	requests: ["listJoinRequests"],
	policy: ["getJoinPolicy"]
};

export { cardSources };