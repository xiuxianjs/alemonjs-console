import { migrationState } from "../reply-migration.js";
import { matchReply, sendReply } from "./replies.js";
import { eventReplies, matchEventReply, respondToEvent } from "./event-replies.js";
import { content } from "./storage.js";
import { startFlows, stopFlows } from "./workflow.js";

// src/engine/index.ts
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
	} catch (error) {
		deactivate();
		throw error;
	}
}
function deactivate() {
	controller?.abort();
	controller = void 0;
	stopFlows();
}

export { activate, activeSignal, deactivate, runRules };