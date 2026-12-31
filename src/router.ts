import { observeRequest } from './features/contacts/management.js';
import { processEvent } from './features/groups/engine.js';
import { observe } from './features/contacts/worker.js';
import { recordActivity } from './features/moderation/index.js';
import { defineMiddleware } from 'alemonjs';
import { remember, recentEnabled } from './app/lifecycle.js';
export const middlewareRouter = defineMiddleware([
  {
    selects: [
      'message.create',
      'private.message.create',
      'connection.ready',
      'member.add',
      'member.remove',
      'member.update',
      'private.friend.add',
      'private.guild.add',
      'notice.create',
      'interaction.create'
    ],
    regular: /[\s\S]*/,
    handler: async () => async (event: Record<string, unknown>, next: () => Promise<void>) => {
      try {
        if (event.Platform && event.BotId) {
          observeRequest(event);
          const a = { platform: String(event.Platform), botId: String(event.BotId) };
          const group = String(event.GuildId || event.ChannelId || '');
          observe(a, String(event.name), group);
          if (event.name === 'message.create') recordActivity(a, group, String(event.UserId || ''), String(event.UserName || ''));
        }
        await processEvent(event);
        if (recentEnabled() && event.Platform && event.BotId && ['message.create', 'private.message.create'].includes(String(event.name))) {
          const user = event.name === 'private.message.create';
          const id = user ? (event.Platform === 'irc' ? event.OpenId || event.UserId : event.UserId) : event.ChannelId || event.GuildId;
          if (id)
            remember(
              { platform: String(event.Platform), botId: String(event.BotId) },
              user ? 'user' : 'group',
              String(id),
              String(user ? event.UserName || id : event.ChannelName || event.GuildName || id)
            );
        }
      } catch {
        console.warn('[alemonjs-console] 群事件处理失败');
      }
      return next();
    }
  }
]);
