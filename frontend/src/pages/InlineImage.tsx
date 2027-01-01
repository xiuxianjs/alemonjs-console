import type { ComponentProps } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Input } from '@/components/ui/input';
import { useConsole } from './shared';

const limit = 5 * 1024 * 1024;
const prefix = /^(?:base64:\/\/|data:image\/)/i;
export const inlineImage = (value: unknown): value is string => typeof value === 'string' && prefix.test(value.trim());
const supported = '仅支持 PNG、JPEG、GIF、WebP 图片';
const tooLarge = '单张图片不能超过 5 MiB';
const urlRequired = '当前平台仅支持 HTTPS 图片，请使用可公开访问的 HTTPS 地址。';

function decode(value: string) {
  const text = value.trim();
  if (text.length > 32 * 1024 * 1024) throw Error(tooLarge);
  const header = /^(?:base64:\/\/|data:image\/([a-z0-9.+-]+)(?:;[^,;=]+=[^,;]*)*;base64,)/i.exec(text);
  if (!header) throw Error('图片格式错误，请粘贴 base64:// 或 data:image/…;base64, 开头的完整数据');
  const data = text.slice(header[0].length).replace(/\s/g, '');
  if (data.length > Math.ceil(limit / 3) * 4) throw Error(tooLarge);
  let bytes: string;
  try {
    bytes = atob(data);
  } catch {
    throw Error('Base64 编码无效，请检查内容是否完整');
  }
  if (bytes.length > limit) throw Error(tooLarge);
  const ext = bytes.startsWith('\x89PNG\r\n\x1a\n')
    ? 'png'
    : bytes.startsWith('\xff\xd8\xff')
      ? 'jpg'
      : /^GIF8[79]a/.test(bytes)
        ? 'gif'
        : bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP'
          ? 'webp'
          : '';
  if (!ext || bytes.length <= 12) throw Error(supported);
  if (header[1] && header[1].toLowerCase().replace(/^jpeg$/, 'jpg') !== ext) throw Error('图片声明的格式与实际内容不一致');
  return { bytes, ext };
}

// Only inspect image positions in the wire format. In particular, do not
// interpret text, links, or an exported bundle's separate assets dictionary.
function references(input: unknown) {
  const slots: { value: string; set: (id: string) => void }[] = [];
  function take(object: unknown, key: string) {
    if (!object || typeof object !== 'object') return;
    const row = object as Record<string, unknown>;
    const value = row[key];
    if (inlineImage(value))
      slots.push({
        value,
        set: id => {
          row[key] = id;
        }
      });
  }
  function blocks(items: unknown) {
    if (!Array.isArray(items)) return;
    for (const block of items) {
      if (block?.type === 'image') take(block, 'image');
      if (block?.type === 'canvas') canvas(block.canvas);
      if (block?.type === 'markdown' && Array.isArray(block.items))
        for (const part of block.items)
          if (part?.kind === 'image') {
            take(part, 'url');
            canvas(part.canvas);
          }
    }
  }
  function canvas(value: { layers?: unknown } | undefined) {
    if (Array.isArray(value?.layers)) for (const layer of value.layers) if (layer?.type === 'image') take(layer, 'asset');
  }
  if (Array.isArray(input)) blocks(input);
  else if (input && typeof input === 'object') {
    const bundle = input as Record<string, unknown>;
    for (const items of [bundle.rules, bundle.responses])
      if (Array.isArray(items))
        for (const item of items) {
          take(item, 'image');
          blocks(item?.blocks);
        }
  }
  return slots;
}

async function checkImage(bytes: string, ext: string) {
  const buffer = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i);
  const file = new File([buffer], 'image.' + ext, { type: 'image/' + (ext === 'jpg' ? 'jpeg' : ext) });
  const src = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
  } catch {
    throw Error('无法解码图片，请检查文件是否损坏');
  } finally {
    URL.revokeObjectURL(src);
  }
  const digest = globalThis.crypto?.subtle && (await crypto.subtle.digest('SHA-256', buffer));
  const id = digest && Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('') + '.' + ext;
  return { file, id };
}

export async function inlineFile(text: string) {
  const { bytes, ext } = decode(text);
  return (await checkImage(bytes, ext)).file;
}

export function useInlineImages() {
  const { save, can, state, sessionId } = useConsole();
  const active = useRef(0);
  useLayoutEffect(
    () => () => {
      active.current++;
    },
    [sessionId]
  );
  // Input is freshly parsed JSON. Change it only after every upload succeeded.
  return async (input: unknown, urlOnly = false) => {
    const revision = active.current;
    const check = () => {
      if (revision !== active.current) throw Error('编辑器已关闭，请重新导入');
    };
    // Keep the existing transactional bundle import path for embedded assets.
    // The server verifies the decoded bytes against each referenced asset ID.
    if (input && typeof input === 'object' && 'assets' in input && input.assets && typeof input.assets === 'object') {
      const assets = input.assets as Record<string, unknown>;
      for (const [id, raw] of Object.entries(assets))
        if (inlineImage(raw)) {
          const { bytes, ext } = decode(raw);
          await checkImage(bytes, ext);
          check();
          assets[id] = btoa(bytes);
        }
    }
    const slots = references(input);
    if (!slots.length) return false;
    if (urlOnly) throw Error(urlRequired);
    if (!can('upload')) throw Error('当前账号没有上传素材权限，无法导入 Base64 图片。');
    const images = new Map<string, Awaited<ReturnType<typeof checkImage>>>();
    const keys: string[] = [];
    for (const slot of slots) {
      const { bytes, ext } = decode(slot.value);
      if (!images.has(bytes)) images.set(bytes, await checkImage(bytes, ext));
      check();
      keys.push(bytes);
    }
    const ids = new Map<string, string>();
    for (const [key, { id, file }] of images) {
      const asset = id && state.assets.includes(id) ? id : (await save('upload', file))?.uploaded;
      check();
      if (!asset) throw Error('图片入库失败，请检查上传权限和服务状态后重试');
      ids.set(key, asset);
    }
    slots.forEach((slot, i) => slot.set(ids.get(keys[i])!));
    return true;
  };
}

export function ImageSource({
  source = '',
  choose,
  assetOnly,
  urlOnly,
  ...props
}: {
  source?: string;
  choose: (id: string) => void;
  assetOnly?: boolean;
  urlOnly?: boolean;
} & ComponentProps<'input'>) {
  const normalize = useInlineImages();
  const [error, fail] = useState('');
  const [pending, wait] = useState(false);
  const version = useRef(0);
  useLayoutEffect(() => {
    fail('');
    return () => {
      version.current++;
    };
  }, [source]);
  const value = assetOnly || /^[a-f0-9]{64}\./.test(source) ? '' : source;
  async function apply(raw: string) {
    const current = ++version.current;
    fail('');
    const item = { type: 'image', image: raw.trim() };
    if (!inlineImage(item.image)) {
      if (!assetOnly) choose(item.image);
      else if (item.image) fail('请粘贴 Base64 图片');
      return;
    }
    wait(true);
    try {
      await normalize([item], urlOnly);
      if (current === version.current) choose(item.image);
    } catch (e) {
      if (current === version.current) fail(e instanceof Error ? e.message : '图片导入失败');
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <Input
        {...props}
        value={value}
        disabled={pending || props.disabled}
        placeholder={urlOnly ? 'https://…' : assetOnly ? '粘贴 base64:// 或 data:image/…' : 'https://…、base64:// 或 data:image/…'}
        onPaste={e => {
          const data = e.clipboardData?.getData('text/plain');
          if (!inlineImage(data)) return;
          e.preventDefault();
          e.stopPropagation();
          void apply(data);
        }}
        onInput={e => {
          const raw = e.currentTarget.value;
          if (inlineImage(raw) || assetOnly) e.currentTarget.value = value;
          void apply(raw);
        }}
      />
      {pending && <small role='status'>正在导入图片…</small>}
      {error && <small role='alert'>{error}</small>}
    </>
  );
}
