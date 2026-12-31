import { getConfigValue } from "alemonjs";

// src/app/config.ts
function config() {
	return getConfigValue()?.["alemonjs-console"] ?? {};
}

export { config };