import { getConfigValue } from "alemonjs";

// src/app/config.ts
const collectionDefaults = {
	recent: true,
	statistics: true,
	activity: true
};
function config() {
	return getConfigValue()?.["alemonjs-console"] ?? {};
}
function collecting(key) {
	return (config()[key] ?? collectionDefaults[key]) === true;
}
const historyDefaults = {
	chatDays: 30,
	workflowDays: 90
};
function historyDays(key) {
	const value = config()[key];
	return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 3650 ? value : historyDefaults[key];
}

export { collecting, collectionDefaults, config, historyDays, historyDefaults };