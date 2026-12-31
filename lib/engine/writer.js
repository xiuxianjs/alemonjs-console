import { atomic } from "./files.js";
import { saveRules } from "./storage.js";
import { saveEventReplies, saveEventReply } from "./event-replies.js";
import { flows, hookFile, saveFlows } from "./workflow-store.js";
import { cancelPending } from "./workflow.js";
import { rmSync } from "node:fs";
import { hash, panelWriter as panelWriter$1, requirePanelSession } from "alemonjs/panel";

// src/engine/writer.ts
function panelWriter(ctx) {
	const allow = (action) => requirePanelSession(ctx, action);
	return {
		...panelWriter$1(ctx),
		saveRules(input) {
			allow("rules");
			return saveRules(input);
		},
		saveEventReplies(items) {
			allow("event-reply");
			return saveEventReplies(items);
		},
		saveEventReply(input) {
			allow("event-reply");
			return saveEventReply(input);
		},
		saveFlows(input) {
			allow("workflows");
			const previous = flows(true);
			saveFlows(input);
			cancelPending();
			const next = flows();
			for (const job of previous) if (job.trigger.kind === "webhook" && !next.some((x) => x.id === job.id && x.trigger.kind === "webhook")) rmSync(hookFile(job.id), { force: true });
		},
		setHook(id, secret) {
			allow("rotate-hook");
			atomic(hookFile(id), hash("Bearer " + secret));
		}
	};
}

export { panelWriter };