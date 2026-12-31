import { migrationState } from '../reply-migration.js';
import type { EventKeys, Events } from 'alemonjs';
import { matchReply, sendReply } from './replies.js';
import { matchEventReply, respondToEvent, eventReplies } from './event-replies.js';
import { content } from './storage.js';
import { startFlows, stopFlows } from './workflow.js';

let controller: AbortController | undefined;

export function activeSignal() {
  return controller?.signal;
}

export async function runRules(event: Events[EventKeys], observe: () => Promise<void>, next: () => Promise<void>) {
  const signal = activeSignal();
  const select = event.name as EventKeys;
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

export function activate() {
  if (controller) return;
  controller = new AbortController();
  try {
    // Apply the same path and record checks on startup as in the management API.
    migrationState('commands');
    migrationState('events');
    content(true);
    eventReplies(true);
    startFlows();
  } catch (error) {
    deactivate();
    throw error;
  }
}
export function deactivate() {
  controller?.abort();
  controller = undefined;
  stopFlows();
}
