import * as panel from 'alemonjs/panel';
import { existsSync, readFileSync } from 'node:fs';
import { flows, hookFile } from './workflow-store.js';
import { migrationState } from '../reply-migration.js';
import type { EventKeys, Events } from 'alemonjs';
import { matchReply, sendReply } from './replies.js';
import { matchEventReply, respondToEvent, eventReplies } from './event-replies.js';
import { content } from './storage.js';
import { runHook, startFlows, stopFlows } from './workflow.js';

// Some framework builds own the public webhook route. Keep chat dispatch
// in our existing middleware and register only the webhook callbacks there.
const runtimeHooks = {
  beforeDispatch: () => undefined,
  beforeResponse: () => undefined,
  webhookDigest(id: string) {
    const file = hookFile(id);
    return activeSignal() && existsSync(file) ? readFileSync(file) : undefined;
  },
  webhook(id: string, payload: unknown) {
    if (!activeSignal()) return false;
    const job = flows().find(w => w.id === id && w.trigger.kind === 'webhook' && w.enabled);
    if (!job) return false;
    runHook(job, payload);
    return true;
  }
};
const register = Reflect.get(panel, 'registerPanelRuntime') as ((hooks: typeof runtimeHooks) => () => void) | undefined;
let unregister: (() => void) | undefined;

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
    unregister = register?.(runtimeHooks);
  } catch (error) {
    deactivate();
    throw error;
  }
}
export function deactivate() {
  controller?.abort();
  controller = undefined;
  unregister?.();
  unregister = undefined;
  stopFlows();
}
