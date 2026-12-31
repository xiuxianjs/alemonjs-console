import { handleStatus } from './features/status-command.js';
import { observeRequest } from './features/contacts/management.js';
import { processEvent } from './features/groups/engine.js';
import { observe } from './features/contacts/worker.js';
import { recordActivity } from './features/moderation/index.js';
import { defineMiddleware, socialConversation } from 'alemonjs';
import { remember, recentEnabled } from './app/lifecycle.js';
export const middlewareRouter = defineMiddleware([
  {
    selects: [
      'message.create',
      'private.message.create',
      'private.interaction.create',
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
        if (await handleStatus(event)) return;
      } catch {
        console.warn('[alemonjs-console] 运行状态回复失败');
        return;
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
      return next();
    }
  }
]);
