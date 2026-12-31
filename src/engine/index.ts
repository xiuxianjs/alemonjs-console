import { migrationState } from '../reply-migration.js';
import { registerPanelRuntime } from 'alemonjs/panel';
import { matchReply, sendReply } from './replies.js';
import { matchEventReply, respondToEvent, eventReplies } from './event-replies.js';
import { content } from './storage.js';
import { existsSync, readFileSync } from 'node:fs';
import { flows, hookFile } from './workflow-store.js';
import { runHook, startFlows, stopFlows } from './workflow.js';

let controller: AbortController | undefined;
let release: (() => void) | undefined;
export function activate() {
  if (release) return;
  const instance = new AbortController();
  release = registerPanelRuntime({
    beforeDispatch(event, select) {
      const rule = matchEventReply(select);
      if (rule) return { forward: rule.forward, run: () => respondToEvent(rule, event, instance.signal) };
    },
    beforeResponse(event, select) {
      const rule = matchReply(event, select);
      if (rule) return { run: () => sendReply(rule, event, select, instance.signal) };
    },
    webhookDigest(id) {
      const file = hookFile(id);
      return existsSync(file) ? readFileSync(file) : undefined;
    },
    webhook(id, payload) {
      const job = flows().find(w => w.id === id && w.trigger.kind === 'webhook' && w.enabled);
      if (!job) return false;
      runHook(job, payload);
      return true;
    }
  });
  controller = instance;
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
  release?.();
  release = undefined;
  stopFlows();
}
