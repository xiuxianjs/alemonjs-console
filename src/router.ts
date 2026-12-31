import type { EventKeys, Events } from 'alemonjs';
import { eventNames } from './engine/event-replies.js';
import { runRules } from './engine/index.js';
import { helpCommand, managementCommands, statusCommand } from './command-patterns.js';
import { handleStatus } from './features/status-command.js';
import { observeRequest } from './features/contacts/management.js';
import { dispatchGroupCommand, processEvent } from './features/groups/engine.js';
import { observe } from './features/contacts/worker.js';
import { recordActivity } from './features/moderation/index.js';
import { defineMiddleware, defineRouter, socialConversation } from 'alemonjs';
import { remember, recentEnabled } from './app/lifecycle.js';
async function observeEvent(event: Record<string, unknown>) {
  try {
    if (event.Platform && event.BotId) {
      if (event.name === 'private.friend.add' || event.name === 'private.guild.add')
        await observeRequest(event).catch(() => console.warn('[alemonjs-console] 社交申请保存失败'));
      const a = { platform: String(event.Platform), botId: String(event.BotId) };
      const group = String(event.GuildId || event.ChannelId || '');
      observe(a, String(event.name), group);
      if (event.name === 'message.create') recordActivity(a, group, String(event.UserId || ''), String(event.UserName || ''));
    }
  } catch {
    console.warn('[alemonjs-console] 社交事件采集失败');
  }
  try {
    await processEvent(event);
  } catch {
    console.warn('[alemonjs-console] 群事件处理失败');
  }
  try {
    if (
      recentEnabled() &&
      !event.IsBot &&
      event.Platform &&
      event.BotId &&
      ['message.create', 'private.message.create'].includes(String(event.name))
    ) {
      const user = event.name === 'private.message.create';
      const destination = socialConversation(event);
      const id = destination?.id ?? (user ? event.UserId : event.ChannelId || event.GuildId);
      if (id)
        remember(
          { platform: String(event.Platform), botId: String(event.BotId) },
          user ? 'user' : 'group',
          String(id),
          String(user ? event.UserName || id : event.ChannelName || event.GuildName || id),
          String(event.MessageId ?? ''),
          String(event.UserId ?? ''),
          destination
        );
    }
  } catch {
    console.warn('[alemonjs-console] 最近会话采集失败');
  }
}

export const middlewareRouter = defineMiddleware([
  {
    selects: [...(Object.keys(eventNames) as EventKeys[]), 'connection.ready'],
    regular: /[\s\S]*/,
    handler: async () => async (event: Events[EventKeys], next: () => Promise<void>) =>
      runRules(event, () => observeEvent(event), next)
  }
]);

type Handler = (event: Record<string, unknown>) => Promise<boolean>;
function response(handle: Handler) {
  return async () => async (event: Record<string, unknown>, next: () => Promise<void>) => {
    if (!(await handle(event))) return next();
  };
}

export const responseRouter = defineRouter([
  { selects: ['message.create'], regular: helpCommand, handler: response(dispatchGroupCommand) },
  ...managementCommands.map(regular => ({
    selects: ['message.create' as const],
    regular,
    handler: response(dispatchGroupCommand)
  })),
  { selects: ['message.create', 'private.message.create'], regular: statusCommand, handler: response(handleStatus) },
  { selects: ['private.interaction.create'], regular: /^(?:notAutoConfirmation:)?acs:/, handler: response(handleStatus) }
]);
