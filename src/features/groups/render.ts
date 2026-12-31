import type { Picture } from 'jsxp';
import type { Card } from './cards.js';

let picture: Picture | undefined;
let idle: NodeJS.Timeout | undefined;
let active = 0;
let drained: (() => void) | undefined;
let closing: Promise<void> | undefined;

export function closeRenderer(): Promise<void> {
  if (closing) return closing;
  clearTimeout(idle);
  // Count in-flight imports too. Picture.dispose() aborts any unfinished screenshots.
  const ready = active
    ? new Promise<void>(resolve => {
        drained = resolve;
      })
    : Promise.resolve();
  closing = ready
    .then(async () => {
      const current = picture;
      picture = undefined;
      await current?.dispose();
    })
    .finally(() => {
      closing = undefined;
    });
  return closing;
}

export async function renderCard(card: Card, footer = '群聊管理', type: 'webp' | 'png' = 'webp', platform?: string) {
  while (closing) await closing;
  clearTimeout(idle);
  active++;
  try {
    const [{ Picture }, { CardView }, { createElement }] = await Promise.all([import('jsxp'), import('./card-view.js'), import('react')]);
    const renderer = (picture ??= new Picture());
    const image = await renderer.screenshot(
      { component: createElement(CardView, { card, footer, platform }) },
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
    } else if (!active && picture) {
      idle = setTimeout(() => void closeRenderer().catch(() => {}), 15000).unref();
    }
  }
}
