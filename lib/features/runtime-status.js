import { config } from "../app/config.js";
import { runtimeToday } from "./statistics/messages.js";
import { useRuntimeStatus } from "alemonjs";
import { connectionSnapshot } from "alemonjs/panel";

// src/features/runtime-status.ts
async function bounded(request) {
	let timer;
	try {
		return await Promise.race([request, new Promise((resolve) => {
			timer = setTimeout(() => resolve(null), 3e3);
		})]);
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
}
async function collect() {
	const enabled = config().statistics === true;
	const [accounts, today] = await Promise.all([bounded(connectionSnapshot(true).then((rows) => rows.map(({ Platform, BotId, state }) => ({
		platform: Platform,
		botId: BotId,
		state
	})))), enabled ? bounded(runtimeToday()) : null]);
	const runtime = useRuntimeStatus();
	return {
		...runtime,
		at: Date.now(),
		enabled,
		today,
		accounts,
		online: accounts?.filter((a) => [
			"ready",
			"online",
			"connected"
		].includes(a.state)).length ?? null,
		loaded: runtime.apps.filter((a) => a.status === "ready").length
	};
}
let pending;
function robotStatus() {
	return pending ??= collect().finally(() => {
		pending = void 0;
	});
}

export { robotStatus };