import { migrationState } from "../reply-migration.js";
import { matchReply, sendReply } from "./replies.js";
import { eventReplies, matchEventReply, respondToEvent } from "./event-replies.js";
import { content } from "./storage.js";
import { flows, hookFile } from "./workflow-store.js";
import { runHook, startFlows, stopFlows } from "./workflow.js";
import { registerPanelRuntime } from "alemonjs/panel";
import { existsSync, readFileSync } from "node:fs";

// src/engine/index.ts
let controller;
let release;
function activate() {
	if (release) return;
	const instance = new AbortController();
	release = registerPanelRuntime({
		beforeDispatch(event, select) {
			const rule = matchEventReply(select);
			if (rule) return {
				forward: rule.forward,
				run: () => respondToEvent(rule, event, instance.signal)
			};
		},
		beforeResponse(event, select) {
			const rule = matchReply(event, select);
			if (rule) return { run: () => sendReply(rule, event, select, instance.signal) };
		},
		webhookDigest(id) {
			const file = hookFile(id);
			return existsSync(file) ? readFileSync(file) : void 0;
		},
		webhook(id, payload) {
			const job = flows().find((w) => w.id === id && w.trigger.kind === "webhook" && w.enabled);
			if (!job) return false;
			runHook(job, payload);
			return true;
		}
	});
	controller = instance;
	try {
		migrationState("commands");
		migrationState("events");
		content(true);
		eventReplies(true);
		startFlows();
	} catch (error) {
		deactivate();
		throw error;
	}
}
function deactivate() {
	controller?.abort();
	controller = void 0;
	release?.();
	release = void 0;
	stopFlows();
}

export { activate, deactivate };