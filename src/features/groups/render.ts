import type { Card } from './cards.js';

let active = 0;
let drained: (() => void) | undefined;
let closing: Promise<void> | undefined;

export function closeRenderer(): Promise<void> {
  if (closing) return closing;

  // JSXP owns the shared pool. Only drain work submitted by this plugin.
  const ready = active
    ? new Promise<void>(resolve => {
        drained = resolve;
      })
    : Promise.resolve();
  closing = ready.finally(() => {
    closing = undefined;
  });
  return closing;
}

export async function renderCard(card: Card, footer = '群聊管理', type: 'webp' | 'png' = 'webp', platform?: string) {
  while (closing) await closing;

  active++;
  try {
    const [{ renderComponentIsHtmlToBuffer }, { CardView }] = await Promise.all([import('jsxp'), import('./card-view.js')]);
    const image = await renderComponentIsHtmlToBuffer(
      CardView,
      { card, footer, platform },
      {
        preferredEngine: 'shotium',
        shotium: { viewport: { width: 820, height: 300 }, scale: 1 },
        selector: 'body',
        screenshot: { type },
        timeoutMs: 10000
      }
    );
    if (!image?.length) throw Error('控制台卡片渲染失败');
    return image;
  } finally {
    active--;
    if (!active && drained) {
      drained();
      drained = undefined;
    }
  }
}
