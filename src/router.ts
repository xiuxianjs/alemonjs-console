import { observeRelationship } from './features/contacts/relationship.js';
import { fallbackContacts } from './infrastructure/social-contacts.js';
import { recordChat } from './features/contacts/chat.js';
import type { EventKeys, Events } from 'alemonjs';
import { eventNames } from './engine/event-replies.js';
import { runRules } from './engine/index.js';
import { shortGroupRoute, cleanupRoute, commandFromRoute, groupCommand, managementRoutes } from './command-patterns.js';
import { handleStatus } from './features/status-command.js';
import { observeRequest } from './features/contacts/management.js';
import { interactionRoutes } from './features/groups/interaction-chat.js';
import { dispatchGroupButton, dispatchGroupCommand, dispatchInteraction, groupButtonPattern, processEvent } from './features/groups/engine.js';
import { observe } from './features/contacts/worker.js';
import { recordActivity } from './features/moderation/index.js';
import { defineMiddleware, defineRouter, Router, socialConversation, useEvent, useRoute } from 'alemonjs';
import { remember, recentEnabled } from './app/lifecycle.js';
async function observeEvent(event: Record<string, unknown>) {
  try {
    fallbackContacts?.observe(event);
  } catch {
    console.warn('[alemonjs-console] 联系人事件写入失败');
  }
  try {
    if (event.Platform && event.BotId) {
      if (event.name === 'private.friend.add' || event.name === 'private.guild.add')
        await observeRequest(event).catch(() => console.warn('[alemonjs-console] 社交申请保存失败'));
      const a = { platform: String(event.Platform), botId: String(event.BotId) };
      observeRelationship(a, event);
      const group = String(event.GuildId || event.ChannelId || '');
      const membership = event.UserId === event.BotId && (a.platform === 'onebot' || a.platform === 'milky');
      const change = membership && event.name === 'member.remove' ? 'guild.exit'
        : membership && event.name === 'member.add' ? 'guild.join' : String(event.name);
      observe(a, change, group, String(event.SpaceId ?? '').startsWith('GUILD:') || (event.Target as {scope?:string})?.scope === 'channel');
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
      (!event.IsBot || (event.MessageId && String(event.UserId) === String(event.BotId))) &&
      event.Platform &&
      event.BotId &&
      ['message.create', 'private.message.create'].includes(String(event.name))
    ) {
      const own = String(event.UserId) === String(event.BotId);
      const user = event.name === 'private.message.create';
      if (own && (!event.MessageId || (user && !event.Target))) return;
      const destination = socialConversation(event);
      if (own && !destination) return;
      const id = destination?.id ?? (user ? event.UserId : event.ChannelId || event.GuildId);
      if (id) {
        const address = { platform: String(event.Platform), botId: String(event.BotId), scope: user ? 'user' as const : 'group' as const, id: String(id), destination };
        const inserted = await recordChat(address, event).catch(() => console.warn('[alemonjs-console] 聊天记录写入失败'));
        if (own && !inserted) return;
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

const router = Router.create();
const slash = { prefixes: ['/'], stripPrefix: true };
const fallback = { suggest: false };

// Numeric day counts are embedded in the verb, not separate DSL arguments.
router.res({ events: ['message.create'], routeText: slash, regular: new RegExp(cleanupRoute.source + '|' + shortGroupRoute.source, 'u') }, async () => async () => {
  const [{ current }, next] = useEvent({ selects: ['message.create'] });
  const [route] = useRoute();
  if (!route.matched || !(await dispatchGroupCommand(current, groupCommand('/' + route.text)))) next();
});

const management = router.group({ events: ['message.create'], routeText: slash, fallback });
management.use(managementRoutes.map(({ path, description }) => ({ path, description })), async () => async () => {
  const [{ current }, next] = useEvent({ selects: ['message.create'] });
  const [route] = useRoute();
  if (!route.matched || !(await dispatchGroupCommand(current, commandFromRoute(route.key, route.rawArgs)))) next();
});

const interaction = router.group({ events: ['message.create'], routeText: slash, fallback });
interaction.use(interactionRoutes, async () => async (event: Events['message.create']) => {
  // useEvent().current is a snapshot; the eligibility check belongs to the original event.
  const [, next] = useEvent({ selects: ['message.create'] });
  const [route] = useRoute();
  if (!route.matched || !(await dispatchInteraction(event, route))) next();
});

const status = router.group({ events: ['message.create', 'private.message.create'], routeText: slash, fallback });
status.use({ path: '柠檬状态', description: '主人查看机器人运行状态' }, async () => async () => {
  const [{ current }, next] = useEvent({ selects: ['message.create', 'private.message.create'] });
  const [route] = useRoute();
  if (!route.matched || !(await handleStatus(current, route.rawArgs))) next();
});

// Button IDs are opaque. Router.res applies the app's text prefix to interactions too.
export const responseRouter = defineRouter([
  ...router.define.current,
  {
    selects: ['interaction.create'],
    regular: groupButtonPattern,
    handler: async () => async (event: Events['interaction.create'], next: () => Promise<void>) => {
      if (!(await dispatchGroupButton(event))) return next();
    }
  }
]);
