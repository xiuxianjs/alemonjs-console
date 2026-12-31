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

export { collecting, collectionDefaults, config };