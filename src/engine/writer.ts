import { atomic } from './files.js';
import { requirePanelSession, panelWriter as base, hash } from 'alemonjs/panel';
import { saveRules } from './storage.js';
import { saveEventReply, saveEventReplies } from './event-replies.js';
import { saveFlows, hookFile, flows } from './workflow-store.js';
import { cancelPending } from './workflow.js';
import { rmSync } from 'node:fs';

// Do not hand out raw file writers. Revalidate at each mutation, including after awaits.
export function panelWriter(ctx: Parameters<typeof requirePanelSession>[0]) {
  const allow = (action: string) => requirePanelSession(ctx, action);
  return {
    ...base(ctx),
    saveRules(input: unknown) {
      allow('rules');
      return saveRules(input);
    },
    saveEventReplies(items: unknown[]) {
      allow('event-reply');
      return saveEventReplies(items);
    },
    saveEventReply(input: unknown) {
      allow('event-reply');
      return saveEventReply(input);
    },
    saveFlows(input: unknown) {
      allow('workflows');
      const previous = flows(true);
      saveFlows(input);
      cancelPending();
      const next = flows();
      for (const job of previous)
        if (job.trigger.kind === 'webhook' && !next.some(x => x.id === job.id && x.trigger.kind === 'webhook')) rmSync(hookFile(job.id), { force: true });
    },
    setHook(id: string, secret: string) {
      allow('rotate-hook');
      atomic(hookFile(id), hash('Bearer ' + secret));
    }
  };
}
