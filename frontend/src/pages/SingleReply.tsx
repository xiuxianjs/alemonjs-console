import { useInlineImages } from './InlineImage';
import { Copy, ClipboardPaste } from 'lucide-preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { admin, type Rule, type EventReply } from '@/api/console';
import { imagesIn } from '@/contracts/bubbles';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, useConsole } from './shared';

type Assets = Record<string, string>;
type Source = { events?: boolean; id: string };
const maxBytes = 32 * 1024 * 1024;

export function CopyReply({ events, id }: Source) {
  const { busy, state, sessionId } = useConsole();
  const [pending, wait] = useState(false);
  const [manual, show] = useState('');
  const [notice, report] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => report(''), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  async function copy() {
    wait(true);
    report('');
    try {
      const bundle = await admin<unknown>(sessionId, events ? 'events-export' : 'rules-export', state.revision, events ? { events: [id] } : { triggers: [id] });
      let text = JSON.stringify(bundle, null, 2);
      if (new Blob([text]).size > maxBytes) text = JSON.stringify(bundle);
      try {
        await navigator.clipboard.writeText(text);
        report('已复制');
      } catch {
        show(text);
      }
    } catch (error) {
      report(error instanceof Error ? error.message : '复制失败');
    } finally {
      wait(false);
    }
  }

  const name = events ? state.eventNames[id] : id;
  return (
    <>
      <Button
        size='sm'
        disabled={busy || pending}
        onClick={copy}
        aria-label={'复制配置 · ' + name}
        title={events ? '复制这一条响应及引用的图片' : '包含回复、权限名单和图片，请仅分享给可信的人'}
      >
        <Copy aria-hidden='true' />
        {pending ? '准备中…' : notice === '已复制' ? notice : '复制配置'}
      </Button>
      {notice && (
        <small role='status' className={notice === '已复制' ? 'sr-only' : 'warn'}>
          {notice}
        </small>
      )}
      {manual && (
        <Dialog title={'复制配置 · ' + name} close={() => show('')}>
          <p>浏览器未允许自动复制。请选中下方全部文本并复制，仅分享给可信的人。</p>
          <Textarea aria-label='单条配置文本' className='font-mono' rows={8} readOnly value={manual} onFocus={e => e.currentTarget.select()} />
        </Dialog>
      )}
    </>
  );
}

type PasteProps = {
  open: boolean;
  toggle: (value: boolean) => void;
} & ({ event?: undefined; apply: (item: Rule, assets: Assets) => void } | { event: string; apply: (item: EventReply, assets: Assets) => void });

export function PasteReply(props: PasteProps) {
  const { state, sessionId, busy } = useConsole();
  const { open, toggle } = props;
  const normalize=useInlineImages();
  const [pending, wait] = useState(false);
  const [text, change] = useState('');
  const [error, fail] = useState('');
  const [notice, report] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const hint = useId();
  const errorId = useId();
  useEffect(() => {
    if (open) input.current?.focus();
    else if (wasOpen.current) trigger.current?.focus();
    wasOpen.current = open;
  }, [open]);

  async function fill() {
    if (pending || busy) return;
    fail('');
    wait(true);
    try {
      if (new Blob([text]).size > maxBytes) throw Error('配置超过 32 MiB');
      let bundle: { rules?: unknown; responses?: unknown; assets?: Assets };
      try {
        bundle = JSON.parse(text.trim());
      } catch {
        throw Error('无法解析 JSON，请粘贴「复制配置」得到的完整文本。');
      }
      const event = props.event;
      const items = event ? bundle?.responses : bundle?.rules;
      if (!Array.isArray(items) || (event ? 'rules' : 'responses') in bundle) throw Error(event ? '请粘贴事件响应配置。' : '请粘贴指令配置。');
      if (items.length !== 1) throw Error('这里只能粘贴一条配置。');
      await normalize(bundle);
      const result = await admin<{ item: Rule | EventReply; missing: string[] }>(sessionId, event ? 'events-preview' : 'rules-preview', state.revision, {
        bundle,
        single: true,
        event
      });
      if (!result.item) throw Error('请更新控制台服务后再使用单条配置。');
      const images = bundle.assets ?? {};
      const assets = Object.fromEntries(result.missing.map(id => [id, images[id]]));
      if (props.event !== undefined && 'event' in result.item) {
        props.apply(result.item, assets);
      } else if (props.event === undefined && 'trigger' in result.item) {
        props.apply(result.item, assets);
      } else throw Error('配置类型不匹配');
      change('');
      toggle(false);
      report('已填入当前草稿，尚未保存。' + (result.missing.length ? '新图片将在保存时导入。' : ''));
    } catch (e) {
      fail(e instanceof Error ? e.message : '无法读取配置');
    } finally {
      wait(false);
    }
  }

  return (
    <div className='stack mb-3'>
      <div className='actions'>
        <Button
          size='sm'
          ref={trigger}
          aria-haspopup='dialog'
          disabled={pending}
          onClick={() => {
            fail('');
            change('');
            toggle(!open);
          }}
        >
          <ClipboardPaste aria-hidden='true' />
          粘贴配置
        </Button>
        {notice && <small role='status'>{notice}</small>}
      </div>
      {open && (
        <Dialog title="导入配置草稿" close={() => { if (!pending) toggle(false); }}>
          <small id={hint}>
            {props.event
              ? '只替换当前草稿的回复、启用及传递设置，目标仍为「' + state.eventNames[props.event] + '」。'
              : '填入单条指令的回复、别名和权限。保留你已输入的触发词。'}
            请先核对来源和内容。Base64 图片会在校验时入库。
          </small>
          <Textarea
            ref={input}
            aria-label='粘贴单条配置'
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? hint + ' ' + errorId : hint}
            placeholder='在这里粘贴配置文本'
            rows={4}
            className='font-mono'
            value={text}
            disabled={pending}
            onInput={e => {
              change(e.currentTarget.value);
              fail('');
            }}
          />
          {error && (
            <p id={errorId} role='alert' className='warn'>
              {error}
            </p>
          )}
          <div className='actions'>
            <Button size='sm' disabled={!text.trim() || pending} onClick={fill}>
              {pending ? '校验中…' : '校验并填入'}
            </Button>
            <Button
              size='sm'
              variant='ghost'
              disabled={pending}
              onClick={() => {
                change('');
                fail('');
                toggle(false);
              }}
            >
              取消粘贴
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

// Only carry images still used after editing the draft.
export function draftImport(item: Rule | EventReply, assets: Assets) {
  const used = new Set<string>();
  if ('image' in item) used.add(item.image);
  for (const part of (item.blocks ?? []).flatMap(imagesIn)) {
    if (part.type === 'image') used.add(part.image);
    else for (const layer of part.canvas.layers) if (layer.type === 'image') used.add(layer.asset);
  }
  const retained = Object.fromEntries(Object.entries(assets).filter(([id]) => used.has(id)));
  const event = 'event' in item;
  const data = event ? { kind: 'alemonjs.event-replies', responses: [item] } : { rules: [item] };
  return { bundle: { version: 1, ...data, assets: retained }, replace: event };
}

export function DraftBackup({ item, assets }: { item: Rule | EventReply; assets: Assets }) {
  const [expanded, expand] = useState(false);
  return (
    <div className='stack min-w-0'>
      <Button variant='outline' aria-haspopup='dialog' onClick={() => expand(!expanded)}>
        {expanded ? '收起草稿配置' : '备份当前草稿'}
      </Button>
      {expanded && <Dialog title="备份当前草稿" close={() => expand(false)}>
        <small>复制下方内容后，可刷新页面并在新增指令或对应事件中粘贴配置。本地图片需在当前服务中存在。</small>
        <Textarea aria-label='当前草稿配置' rows={4} readOnly value={JSON.stringify(draftImport(item,assets).bundle,null,2)}
          onFocus={event => event.currentTarget.select()} />
      </Dialog>}
    </div>
  );
}
