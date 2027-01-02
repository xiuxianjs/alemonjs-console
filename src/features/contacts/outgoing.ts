import * as framework from 'alemonjs';
import type { SocialDestination } from 'alemonjs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { validId } from '../../infrastructure/storage.js';
import { recordChat } from './chat.js';

// Keep older framework releases usable until their host upgrades.
type Sent = {
  platform: string;
  botId: string;
  destination: SocialDestination;
  requestId: string;
  receiptIds: string[];
  app?: string;
  text: string;
  buttonGroups?: import('./chat.js').ButtonPreview[];
  media: { Type: string; Url?: string }[];
};
type Subscribe = (receive: (event: Sent) => void) => () => void;
const subscribe = Reflect.get(framework, 'observeSentMessages') as Subscribe | undefined;
const queueContext = new AsyncLocalStorage<{ chatId?: string; images: string[] }>();
const pending = new Set<Promise<void>>();
let dispose: (() => void) | undefined;

// The chat composer already persisted a bubble with a live delivery status.
// Link receipts to that bubble, including when an adapter splits it into parts.
export function sendWithHistory<T>(chatId: string | undefined, images: string[], send: () => Promise<T>) {
  return queueContext.run({ chatId, images }, send);
}
export function observingSends() {
  return !!dispose;
}

export function startOutgoing(enabled: () => boolean, remember: typeof import('../../app/lifecycle.js').remember) {
  if (!subscribe || dispose) return;
  dispose = subscribe(message => {
    if (!enabled()) return;
    const { platform, botId, destination, requestId, text, app } = message;
    if (!validId(platform) || !validId(botId) || !validId(destination.id)) return;
    const { id } = destination;
    const scope = destination.scope === 'user' || destination.scope === 'direct' ? 'user' : 'group';
    const address = { platform, botId, scope, id, destination } as const;
    const context = queueContext.getStore();
    const receipts = message.receiptIds.filter(validId);
    const messageId = context?.chatId || receipts[0] || 'outgoing:' + requestId;
    const media = message.media.map(item => {
      if (item.Type !== 'image' || !context?.images.length) return item;
      return { ...item, Asset: context.images.shift() };
    });
    const work = recordChat(
      address,
      {
        IsBot: true,
        UserId: botId,
        MessageId: messageId,
        MessageText: text,
        MessageMedia: media
      },
      undefined,
      { plugin: app, receipts, existing: !!context?.chatId },
      message.buttonGroups
    )
      .then(inserted => {
        if (inserted) remember({ platform, botId }, scope, id, id, messageId, botId, destination);
      })
      .catch(() => console.warn('[alemonjs-console] 发件记录写入失败'))
      .finally(() => pending.delete(work));
    pending.add(work);
    return work;
  });
}

export async function stopOutgoing() {
  dispose?.();
  dispose = undefined;
  await Promise.allSettled([...pending]);
}
