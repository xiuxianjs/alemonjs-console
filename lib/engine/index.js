import { flows, hookFile } from "./workflow-store.js";
import { migrationState } from "../reply-migration.js";
import { matchReply, sendReply } from "./replies.js";
import { eventReplies, matchEventReply, respondToEvent } from "./event-replies.js";
import { content } from "./storage.js";
import { runHook, startFlows, stopFlows } from "./workflow.js";
import { existsSync, readFileSync } from "node:fs";
import * as panel from "alemonjs/panel";

// src/engine/index.ts
const runtimeHooks = {
	beforeDispatch: () => void 0,
	beforeResponse: () => void 0,
	webhookDigest(id) {
		const file = hookFile(id);
		return activeSignal() && existsSync(file) ? readFileSync(file) : void 0;
	},
	webhook(id, payload) {
		if (!activeSignal()) return false;
		const job = flows().find((w) => w.id === id && w.trigger.kind === "webhook" && w.enabled);
		if (!job) return false;
		runHook(job, payload);
		return true;
	}
};
const register = Reflect.get(panel, "registerPanelRuntime");
let unregister;
let controller;
function activeSignal() {
	return controller?.signal;
}
async function runRules(event, observe, next) {
	const signal = activeSignal();
	const select = event.name;
	const response = signal && matchEventReply(select);
	if (response) {
		await respondToEvent(response, event, signal);
		if (!response.forward) return;
	}
	if (signal?.aborted) return next();
	await observe();
	if (!signal || signal.aborted) return next();
	const command = matchReply(event, select);
	if (!command) return next();
	await sendReply(command, event, select, signal);
}
function activate() {
	if (controller) return;
	controller = new AbortController();
	try {
		migrationState("commands");
		migrationState("events");
		content(true);
		eventReplies(true);
		startFlows();
		unregister = register?.(runtimeHooks);
	} catch (error) {
		deactivate();
		throw error;
	}
}
function deactivate() {
	controller?.abort();
	controller = void 0;
	unregister?.();
	unregister = void 0;
	stopFlows();
}

export { activate, activeSignal, deactivate, runRules };