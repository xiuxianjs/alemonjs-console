import { type MediaCapabilities, Format, getConfigValue, ResultCode, useMedia, useMessage } from 'alemonjs';
import { imageSize } from 'image-size';
import type { Card } from './groups/cards.js';
import { renderCard } from './groups/render.js';

type Button = Card['buttons'][number];
type Source = NonNullable<Parameters<typeof useMedia>[0]>;
type Receipt = { code: number; message?: unknown; media?: { stage?: string; reason?: string; rejectedBeforeDelivery?: boolean } };
type Options = {
  source: Source;
  card: Card;
  footer: string;
  actor: string;
  keyboard?: {
    command: (button: Button) => string;
    issue?: (button: Extract<Button, { type: 'call' }>) => string;
  };
  commands: string[];
  fallback: string;
  authorize?: () => void;
  direct?: (format: Format) => Promise<readonly Receipt[]>;
  delivered?: (receipts: readonly Receipt[]) => void;
};

export function replyTarget(event: Record<string, any>) {
  if (event.name === 'interaction.create' || event.name === 'private.interaction.create') return { eventId: event.EventId || event.MessageId };
  return event.Platform === 'qq-bot' && event.MessageId ? { replyId: event.MessageId } : {};
}

const titles = new Map([
  ['我的群名片', '群名片'],
  ['群聊年度报告', '群年报'],
  ['我的年度报告', '我的年报']
]);

export function commandText(text: string) {
  const apps = getConfigValue().apps;
  const app = apps && !Array.isArray(apps) && apps['alemonjs-console'];
  const policy = app && typeof app === 'object' && app.command;
  return policy && text.startsWith('/') ? policy.prefix + (policy.space ? ' ' : '') + text.slice(1) : text;
}

type Rules = NonNullable<MediaCapabilities['combinations']>;
type Limits = NonNullable<Rules['buttonGroup']>;
type Keyboard = NonNullable<Options['keyboard']>;

// Keep this in sync with the incoming interaction route. Media support alone
// does not mean an adapter can return a verified group action.
export const platformCallbacks = (platform: string) => platform === 'qq-bot';

export function layoutButtons(buttons: Card['buttons'], keyboard: Keyboard, limits: Limits = {}) {
  const seen = new Set<string>();
  const rows: ButtonRow[] = [];
  const overflow: string[] = [];
  const columns = Math.min(5, limits.maxColumns ?? 5);
  const maxRows = Math.min(5, limits.maxRows ?? 5);
  const maxButtons = Math.min(columns * maxRows, limits.maxButtons ?? 25);
  let used = 0;
  let width = 0;
  let previous: Button['type'] | undefined;
  for (const button of buttons) {
    const { type } = button;
    if (type === 'call' && (!keyboard.issue || limits.permissions === false || (limits.callbackBytes ?? Infinity) < 40)) continue;
    const value = type === 'command' ? commandText(keyboard.command(button)) : button.command;
    const key = type + ':' + value;
    if (!value.trim() || seen.has(key)) continue;
    seen.add(key);
    const label = titles.get(button.title) ?? button.title;
    const size = Array.from(label).length + 1;
    const last = rows.at(-1);
    const newRow =
      !last || type !== previous || last.length >= Math.min(columns, type === 'call' ? 2 : 3) ||
      (type === 'command' && width + size > 12);
    if (
      used >= maxButtons ||
      (newRow && rows.length >= maxRows) ||
      (type === 'command' && Buffer.byteLength(value) > (limits.callbackBytes ?? Infinity))
    ) {
      if (type === 'command') overflow.push(value);
      continue;
    }
    if (newRow) {
      rows.push([]);
      width = 0;
    }
    const data = type === 'command' ? value : keyboard.issue!(button);
    rows[rows.length - 1].push([label, data, type]);
    previous = type;
    width += size;
    used++;
  }
  return { rows, overflow };
}

export function cardButtons(buttons: Card['buttons'], actor: string, keyboard: Keyboard) {
  return buttonGroup(layoutButtons(buttons, keyboard).rows, actor);
}

type ButtonRow = [title: string, data: string, type: 'command' | 'call'][];

export function buttonGroup(rows: ButtonRow[], actor: string) {
  const group = Format.createButtonGroup();
  rows.forEach((row, index) => {
    group.addRow();
    for (const [title, data, type] of row) {
      group.addButton(title, data, {
        type,
        // The public prefix was already applied, including for scheduled messages.
        commandTarget: false,
        autoEnter: type === 'command',
        style: index === 0 ? 'blue' : 'gray',
        rawData: {},
        permission: actor ? { type: 0, userIds: [actor] } : { type: 1 }
      });
    }
  });
  return group;
}

const retryReasons = new Set(['MESSAGE_COMBINATION_UNSUPPORTED', 'MEDIA_QUOTA_EXCEEDED', 'MEDIA_USAGE_UNSUPPORTED']);

// Only an explicit pre-delivery failure or a local rendering error allows a text fallback.
export async function deliverCard(options: Options) {
  const { source, card, footer, actor, keyboard: actions, commands, authorize, direct, delivered } = options;
  const media = actions && card.buttons.length ? useMedia(source)[0] : undefined;
  const [image, capabilities] = await Promise.all([
    card.text ? undefined : renderCard(card, footer, 'webp', source.Platform).catch(() => undefined),
    media?.capabilities().catch(() => null)
  ]);
  const caps = capabilities?.data?.combinations;
  const limits = caps?.buttonGroup;
  const native = actions && !limits?.asText && limits?.placement !== 'text';
  // Older QQ adapters can send a native image keyboard without reporting combinations.
  const nativeImage = caps?.image?.buttonGroup === true || (source.Platform === 'qq-bot' && !caps);
  const imageKeys = native && nativeImage && !limits?.textFor?.includes('image') && limits?.maxImages !== 0;
  const markdownKeys = native && !imageKeys && caps?.markdown?.buttonGroup === true;
  const message = useMessage(source)[0];
  const plainCommands = [...new Set(commands.map(commandText))];
  const attempts: ('imageKeys' | 'image' | 'textKeys')[] = [];
  if (image) {
    if (imageKeys || markdownKeys) attempts.push('imageKeys');
    attempts.push('image');
  }
  const textKeyboard = caps?.text?.buttonGroup === true;
  const markdownReply = card.text && !textKeyboard && caps?.markdown?.buttonGroup === true;
  if (native && (textKeyboard || markdownReply || (card.text && !caps && source.Platform === 'qq-bot'))) attempts.push('textKeys');
  let skipImage = false;
  for (const attempt of attempts) {
    if (skipImage && attempt === 'image') continue;
    const text = attempt === 'textKeys';
    const format = Format.create();
    const layout = attempt !== 'image' && actions
      ? layoutButtons(card.buttons, text && !card.text ? { command: actions.command } : actions, limits)
      : undefined;
    if (layout && !layout.rows.length) continue;
    if (text) {
      // Only standalone text receipts may carry their own action tickets.
      const missing = layout?.overflow.filter(command => !options.fallback.split('\n').includes(command)) ?? [];
      const body = card.text && layout?.rows.flat().length === card.buttons.length ? card.text : options.fallback;
      const content = [body, ...missing].join('\n');
      if (markdownReply) {
        const md = Format.createMarkdown();
        md.addContent(content);
        format.addMarkdown(md);
      } else format.addText(content);
    } else if (layout && markdownKeys && media && image) {
      const md = Format.createMarkdown();
      const { width, height } = imageSize(image);
      md.addImage(media.create({ data: image.toString('base64') }), { width, height });
      const body = [card.caption, ...layout.overflow].filter(Boolean);
      if (body.length) md.addContent('\n' + body.join('\n'));
      format.addMarkdown(md);
    } else if (image) {
      format.addImage(image);
      const hints = layout ? layout.overflow : media || card.layout === 'cleanup' ? plainCommands : [];
      const body = [card.caption, ...hints].filter(Boolean);
      if (body.length) format.addText(body.join('\n'));
    }
    if (layout) format.addButtonGroup(buttonGroup(layout.rows, limits?.permissions === false ? '' : actor));
    const mode = text ? 'text' : layout ? 'buttons' : 'image';
    authorize?.();
    let receipts: readonly Receipt[];
    try {
      receipts = direct ? await direct(format) : await message.send({ format, ...replyTarget(source), strategy: 'strict' });
    } catch {
      // A transport exception can occur after delivery. Never duplicate it.
      return { state: 'unconfirmed', mode, code: undefined } as const;
    }
    delivered?.(receipts);
    if (receipts.some(r => r.code === ResultCode.Ok)) return { state: 'confirmed', mode } as const;
    const first = receipts.length === 1 ? receipts[0] : undefined;
    const rejected = first && (first.media?.stage === 'prepare' || first.media?.rejectedBeforeDelivery === true || first.message === '媒体上传失败');
    if (!rejected) return { state: 'unconfirmed', mode, code: first?.code } as const;
    if (attempt === 'imageKeys') skipImage = !retryReasons.has(first.media?.reason ?? '');
  }
}
