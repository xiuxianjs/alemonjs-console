import { inlineImage, useInlineImages } from './InlineImage';
import { BubbleActions, MessageClipboard } from './MessageClipboard';
import { MediaEstimate } from './MediaEstimate';
import { withRows, rowOf, accepts, placeChild, childSlot, type Child, type Slot } from './FormatChoices';
import {
  buttonRows,
  joinBubbles,
  splitBubbles,
  imagesIn,
  deliveryLimit,
  imageDelivery,
  qqCombination,
  multipleAttachments,
  type ImageBlock,
  markdownParts,
  markdownLimit,
  invalidMention
} from '@/contracts/bubbles';
import { useFormatGrid, wholeRow } from './FormatGrid';
import {
  Plus,
  Pencil,
  Trash2,
  X,
  GripVertical,
  SquareMousePointer,
  ListPlus,
  Type,
  Image as ImageIcon,
  AtSign,
  User,
  MousePointerClick,
  Link2,
  FileText,
  ListFilter,
  PanelTop,
  Music,
  Video,
  Paperclip,
  BookOpen
} from 'lucide-preact';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { DialogSurface } from '@/components/ui/dialog';
import { ToggleGroup } from '@/components/ui/toggle-group';
import { useChanged } from './drafts';
import { useConfirm } from '@/components/ui/alert-dialog';
import { FormatFields, FormatPreview, names, newElement, problem } from './FormatFields';
import { ButtonGroup } from '@/components/ui/button-group';
import './studio.scss';
import { ImageFields, ImagePreview, useImageDrafts, type DisplaySize } from './ImageFields';
import { type MemberSource, MdFields, MdView, mdTools, mdPart } from './Markdown';
import { Button } from '@/components/ui/button';
import { useRef, useState, useEffect, useLayoutEffect, useMemo } from 'preact/hooks';
import type { Samples } from './CanvasPreview';
import { Dialog, useConsole } from './shared';
import { Designer, template } from './Designer';
import type { ReplyBlock, ReplyCanvas } from '@/api/console';

type EditorProps = {
  compact?: boolean;
  formats?: import('alemonjs').PushFormats;
  blocks: ReplyBlock[];
  setBlocks: (blocks: ReplyBlock[]) => void;
  values: Samples;
  sample: (values: Samples) => void;
  members?: MemberSource;
  chatLibrary?: 'template'|'history';
  initialPaste?: boolean;
  reuseText?: string;
  catalog?: boolean;
  workflow?: boolean;
  privateChat?: boolean;
  timer?: boolean;
};
function designBudget(blocks: ReplyBlock[]) {
  let count = 0,
    pixels = 0;
  for (const image of blocks.flatMap(imagesIn))
    if (image.type === 'canvas') {
      count++;
      pixels += image.canvas.width * image.canvas.height;
    }
  return { count, pixels };
}
export function BlockList(props: EditorProps) {
  const { blocks, setBlocks, values } = props;
  const { busy } = useConsole();
  const ask = useConfirm();
  const [editing, open] = useState<number>();
  const [seed, seedWith] = useState<ReplyBlock>();
  const insertTools=[['image',ImageIcon],['link',Link2],['markdown',FileText],['buttons',MousePointerClick]] as const;
  const [source, drag] = useState<number>();
  const list = splitBubbles(blocks);
  const other = list.filter((_, index) => index !== editing).flat();
  const rows = useRef<HTMLOListElement>(null);
  const reveal = useRef<number>();
  const [notice, report] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => report(''), 4000);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  // Scroll just this list. Opening or applying a designer must not move the page.
  useLayoutEffect(() => {
    const el = rows.current;
    const index = reveal.current;
    if (!el || index === undefined || editing !== undefined) return;
    reveal.current = undefined;
    const row = el.children[index];
    if (!row) return;
    const item = row.getBoundingClientRect();
    const bounds = el.getBoundingClientRect();
    if (item.top < bounds.top || item.bottom > bounds.bottom) el.scrollTop += item.top - bounds.top;
  }, [blocks, editing]);
  const save = (next: ReplyBlock[][], index?: number) => {
    report('');
    reveal.current = index;
    setBlocks(joinBubbles(next));
  };
  function move(index: number, to: number) {
    if (index === to) return;
    const next = list.slice();
    next.splice(to, 0, ...next.splice(index, 1));
    save(next, to);
  }
  return (
    <section className='bubble-list' data-compact={props.compact} aria-label='气泡列表'>
      <div className='row'>
        <b>气泡列表</b>
        <Button size='sm' aria-haspopup="dialog" disabled={busy || blocks.length >= 16} onClick={() => open(list.length)}>
          新增气泡
        </Button>
      </div>
      <MessageClipboard {...props} onNotice={report} compact={props.compact || !props.timer} />
      {props.formats && props.timer && <div className="push-write">
        <div className="push-shortcuts">
          {insertTools.map(([kind,Icon])=>props.formats?.types.includes(kind) && <Button key={kind} type="button" variant="ghost" size="icon"
            aria-label={'插入'+names[kind]} title={'插入'+names[kind]} disabled={busy || blocks.length>=16}
            onClick={()=>{seedWith(kind==='image'?{type:'image',image:''}:newElement(kind));open(list.length)}}>
            <Icon size={17}/></Button>)}
        </div>
      </div>}
      <ol ref={rows} className="bubble-rows" aria-label="按发送顺序排列的气泡">
        {list.map((group, index) => (
            <li
              key={index}
              onDragOver={(e) => {
                if (source !== undefined && !busy) e.preventDefault();
              }}
              onDrop={(e) => {
                if (source === undefined || busy) return;
                e.preventDefault();
                move(source, index);
                drag(undefined);
              }}
            >
              <div className='row'>
                <b
                  draggable={!busy && list.length > 1}
                  title={list.length > 1 ? '拖动调整发送顺序' : undefined}
                  onDragStart={(e) => {
                    if (!e.dataTransfer) return;
                    e.dataTransfer.setData('application/x-alemon-bubble', String(index));
                    drag(index);
                  }}
                  onDragEnd={() => drag(undefined)}
                >
                  <GripVertical size={14} aria-hidden='true' /> 气泡 {index + 1}
                </b>
                <div className='actions'>
                  <BubbleActions group={group} index={index+1} onNotice={report}/>
                  <ButtonGroup label={'气泡 ' + (index + 1) + ' 发送顺序'}>
                    <Button size='sm' aria-label='上移气泡' disabled={busy || !index} onClick={() => move(index, index - 1)}>
                      ↑
                    </Button>
                    <Button size='sm' aria-label='下移气泡' disabled={busy || index === list.length - 1} onClick={() => move(index, index + 1)}>
                      ↓
                    </Button>
                  </ButtonGroup>
                  <Button size='sm' disabled={busy} aria-haspopup='dialog' title="编辑气泡" aria-label="编辑气泡" onClick={() => open(index)}>
                    <Pencil className="bubble-action-icon" size={16} aria-hidden="true" />编辑气泡
                  </Button>
                  <Button
                    size='sm'
                    variant='destructive'
                    title="移除气泡"
                    aria-label="移除"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await ask({
                          title: '移除气泡 ' + (index + 1) + '？',
                          description: list.length === 1 ? '移除后消息内容将清空。' : '其他气泡的内容将保留。',
                          action: '移除',
                          destructive: true
                        })
                      )
                        save(list.filter((_, i) => i !== index));
                    }}
                  >
                    <Trash2 className="bubble-action-icon" size={16} aria-hidden="true" />移除
                  </Button>
                </div>
              </div>
              <div
                className='bubble-body'
                onClick={() => {
                  if (!busy) open(index);
                }}
              >
                {group.map((block, j) => (
                  <MessagePart key={j} block={block} values={values} />
                ))}
              </div>
            </li>
          ))}
      </ol>
      <small className="bubble-count" role="status" title={notice || undefined}>{notice || (blocks.length >= 16 ? '已用满 16 个积木' : list.length ? '按列表顺序逐条发送' : '暂无气泡，点击「新增气泡」开始编辑')}</small>
      {editing !== undefined && (
        <BubbleDesigner
          {...props}
          position={editing+1}
          blocks={list[editing] ?? [seed ?? { type: 'text', text: '' }]}
          limit={16 - other.length}
          other={designBudget(other)}
          siblings={list.filter((_, index) => index !== editing)}
          setBlocks={(next) => {
            const updated = list.slice();
            updated.splice(editing, 1, ...splitBubbles(next));
            save(updated, editing);
          }}
          close={() => {seedWith(undefined);open(undefined)}}
        />
      )}
    </section>
  );
}
// Only the editing surface preference survives a dialog close. Drafts stay local.
export function BubbleDesigner({
  chat, chatLibrary, initialPaste, reuseText,
  position,
  blocks: initial,
  setBlocks: apply,
  values,
  sample,
  members,
  catalog = false,
  workflow = false,
  formats,
  privateChat = false,
  timer = false,
  limit: capacity,
  other: outside,
  siblings: originalSiblings,
  close
}: EditorProps & { chat?: {locked:boolean;message:string}; position:number; limit: number; siblings: ReplyBlock[][]; other: ReturnType<typeof designBudget>; close: () => void }) {
  const [importError, rejectImport] = useState('');
  const [blocks, set] = useState(initial);
  const [reuse, openReuse] = useState<'paste'|'template'|'history'|undefined>(initialPaste ? 'paste' : chatLibrary);
  const [extra, queue] = useState<ReplyBlock[][]>([]);
  const siblings = [...originalSiblings, ...extra];
  const other = extra.length ? designBudget(siblings.flat()) : outside;
  const limit = capacity - extra.flat().length;
  const combined = useMemo(()=>joinBubbles([blocks,...extra]),[blocks,extra]);
  type Snapshot = { extra: ReplyBlock[][]; blocks: ReplyBlock[]; index: number; child?: number; panel: string };
  const [past, remember] = useState<Snapshot[]>([]);
  const [future, redo] = useState<Snapshot[]>([]);
  const [panel, showPanel] = useState(initial[0]?.type === 'text' ? 'properties' : 'layers');
  const [inline, editText] = useState<number>();
  const [zoom, scale] = useState(100);
  const editor = useRef<HTMLTextAreaElement>(null);
  const typing = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (inline !== undefined) typing.current?.focus();
  }, [inline]);
  const [preview, showPreview] = useState(false);
  const [lookup, setLookup] = useState('');
  const [desktop,setDesktop] = useState(() => matchMedia('(min-width:961px)').matches);
  useLayoutEffect(() => {
    const media=matchMedia('(min-width:961px)');
    const sync=()=>setDesktop(media.matches);
    media.addEventListener('change',sync);
    return ()=>media.removeEventListener('change',sync);
  },[]);
  const [drawing, draw] = useState<{ index: number; canvas: ReplyCanvas; child?: number }>();
  const design = (index: number, canvas: ReplyCanvas, child?: number) => draw({ index, canvas, child });
  const guard = useChanged(combined);
  const dismiss = guard(close);
  const snapshot = (): Snapshot => ({ extra, blocks, index: i, child: childIndex, panel });
  function setBlocks(next: ReplyBlock[]) {
    remember([...past.slice(-39), snapshot()]);
    redo([]);
    set(next);
  }
  function restore(back: boolean) {
    const source = back ? past : future;
    const next = source[source.length - 1];
    if (!next) return;
    remember(back ? past.slice(0, -1) : [...past, snapshot()]);
    redo(back ? [...future, snapshot()] : future.slice(0, -1));
    queue(next.extra);
    set(next.blocks);
    inspect(next.index, next.child, next.blocks, next.panel);
  }
  const tools = [
    'text',
    'image',
    ...(!timer ? ['sender' as const] : []),
    ...(!privateChat ? ['mention' as const] : []),
    'buttons',
    'link',
    'markdown',
    'select',
    'embed',
    'audio',
    'video',
    'attachment',
    ...(catalog ? ['catalog' as const] : [])
  ] as const;
  type Tool = (typeof tools)[number];
  const icons = {
    text: Type,
    image: ImageIcon,
    sender: AtSign,
    mention: User,
    buttons: MousePointerClick,
    link: Link2,
    markdown: FileText,
    select: ListFilter,
    embed: PanelTop,
    audio: Music,
    video: Video,
    attachment: Paperclip,
    catalog: BookOpen
  };
  const labels = { ...names, canvas: '图片', sender: '@发送者', mention: '@指定用户', catalog: '指令目录', embed: '卡片' };
  const [selected, select] = useState(0);
  type Source = Tool | number | Child;
  type Target = number | 'remove' | Slot;

  const [selectedChild, chooseChild] = useState<number>();
  const [dragging, drag] = useState<Source>();
  const [over, hover] = useState<Target>();
  const moving = typeof dragging === 'number' || (typeof dragging === 'object' && !!dragging.from);
  const normalize=useInlineImages();
  const { save, busy, can } = useConsole();
  const ask = useConfirm();
  const i = Math.min(selected, blocks.length - 1);
  const block = blocks[i];
  const container = block?.type === 'buttons' || block?.type === 'select' || block?.type === 'markdown' ? block : undefined;
  const items = container?.type === 'markdown' ? markdownParts(container) : container?.items;
  const childIndex = selectedChild !== undefined && items?.[selectedChild] ? selectedChild : undefined;
  const leaveContainer = () => inspect(-1);
  const invalid = (b: ReplyBlock) => (timer && invalidMention(b, privateChat) ? '当前会话不支持此提及' : problem(b));

  const blank = blocks.length === 1 && blocks[0].type === 'text' && !blocks[0].text;
  const full = blocks.length >= limit && !blank;
  const used = designBudget(blocks);
  const fits = (cost: typeof used) => other.count + cost.count <= 3 && other.pixels + cost.pixels <= 4800000;
  const { selectedImage, alternate, markdown, replaceImage } = useImageDrafts(blocks, i, childIndex);
  function editImage() {
    if (!selectedImage) return;
    if (selectedImage.type === 'canvas') design(i, selectedImage.canvas, childIndex);
    else if (used.count + other.count >= 3) void ask({ title: '无法添加设计图', description: '所有气泡合计最多使用 3 张设计图。' });
    else
      design(
        i,
        template(catalog && blocks.some((part) => part.type === 'text' && part.text.includes('{{help.commands}}')), workflow, values),
        childIndex
      );
  }
  function updateImage(index: number, child: number | undefined, image: ImageBlock, size?: DisplaySize) {
    const next = replaceImage(index, child, image, size);
    if (!next) return false;
    if (!fits(designBudget(next))) {
      void ask({ title: '无法应用设计图', description: '所有气泡合计最多使用 3 张设计图，总面积不超过 480 万像素。' });
      return false;
    }
    setBlocks(next);
    return true;
  }
  // After structural changes the destination belongs to the next grid.
  const inspect = (index: number, child?: number, next = blocks, preferredPanel?: string) => {
    chooseChild(child);
    editText(undefined);
    showPreview(false);
    const type = next[index]?.type;
    const parent = type === 'markdown' || type === 'buttons' || type === 'select';
    showPanel(!type ? 'layers' : preferredPanel ?? (child === undefined && parent ? 'layers' : 'properties'));
    select(type ? index : -1);
  };
  const replace = (index: number, value: ReplyBlock) => setBlocks(blocks.map((b, j) => (j === index ? value : b)));
  function insert(value: ReplyBlock, at: number, duplicate = false) {
    if (full || (duplicate && blocks.length >= limit)) return;
    const next = blocks.slice();
    const index = blank && !duplicate ? 0 : at;
    next.splice(index, blank && !duplicate ? 1 : 0, value);
    setBlocks(next);
    inspect(index, undefined, next);
  }
  function add(tool: Tool, at = blocks.length) {
    if (full) return;
    insert(
      tool === 'sender'
        ? { type: 'mention' }
        : tool === 'text' || tool === 'catalog'
        ? { type: 'text', text: tool === 'catalog' ? '{{help.commands}}' : '' }
        : tool === 'image'
        ? { type: 'image', image: '' }
        : newElement(tool),
      at
    );
  }
  function move(from: number, to: number) {
    const next = blocks.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    setBlocks(next);
    inspect(to, from === i ? childIndex : undefined, next);
  }
  function end() {
    drag(undefined);
    hover(undefined);
  }
  async function paste(file: File | string, at?: number | Slot) {
    if (formats && formats.image !== 'native') {
      await ask({title:'无法插入图片', description:'当前平台不支持本地图片，请使用 HTTPS 链接。'});
      return;
    }
    const replaceSelected = at === undefined && !!selectedImage;
    const target =
      at ??
      (block?.type === 'markdown'
        ? { group: i, index: childIndex === undefined ? markdownParts(block).length : childIndex + 1 }
        : blocks.length);
    if (!replaceSelected && (typeof target === 'number' ? full : !accepts(blocks[target.group], target.group, { container: 'markdown' }))) {
      await ask({ title: '无法插入图片', description: typeof target === 'number' ? '消息积木已满。' : 'Markdown 最多容纳 32 个子积木。' });
      return;
    }
    if (busy || !can('upload')) return;
    const image = {type:'image' as const, image:''};
    if (typeof file==='string') {
      image.image=file;
      try { await normalize([image]); }
      catch(e) { await ask({title:'无法插入图片',description:e instanceof Error?e.message:'图片导入失败'}); return; }
    } else {
      if (file.size > 5242880 || !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type)) {
        await ask({ title: '无法插入图片', description: '图片须为 5 MB 以内的 PNG、JPEG、GIF 或 WebP。' });
        return;
      }
      const result = await save('upload', file);
      if (!result?.uploaded) return;
      image.image=result.uploaded;
    }
    if (replaceSelected) updateImage(i, childIndex, image);
    else if (typeof target === 'number') insert(image, target);
    else nest({ container: 'markdown', part: { kind: 'image', url: image.image } }, target);
  }
  function remove(index: number) {
    const next = blocks.filter((_, j) => j !== index);
    setBlocks(next);
    if (index === i) inspect(Math.max(0, i - 1), undefined, next);
    else inspect(i - Number(index < i), childIndex, next, panel);
  }
  const grid = useFormatGrid();

  function nest(child: Child, to?: Slot) {
    const update = placeChild(blocks, child, to);
    if (!update) return;
    setBlocks(update.next);
    if (to) inspect(to.group, update.index, update.next);
    else if (child.from?.group === i && childIndex !== undefined) {
      const removed = child.from.index;
      if (removed === childIndex) inspect(i, undefined, update.next);
      else if (removed < childIndex) chooseChild(childIndex - 1);
    }
  }
  function addChild(child: Child) {
    const group = i,
      parent = blocks[group];
    if (!parent || parent.type !== child.container) return;
    if (parent.type === 'buttons') {
      const rows = buttonRows(parent);
      const row = rows.map((r) => r.items.length < 5).lastIndexOf(true);
      if (row >= 0) nest(child, { group, index: rows[row].start + rows[row].items.length, row });
    } else nest(child, { group, index: parent.type === 'markdown' ? markdownParts(parent).length : parent.items.length });
  }
  function locate(x: number, y: number, source: Source | undefined): Target | undefined {
    const surface = grid.board.current;
    if (!surface) return;
    const box = surface.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom || !surface.contains(document.elementFromPoint(x, y))) {
      return typeof source === 'number' || (typeof source === 'object' && source.from) ? 'remove' : undefined;
    }
    if (typeof source === 'object') {
      const slot = childSlot(surface, x, y);
      return slot && accepts(blocks[slot.group], slot.group, source, slot.row) ? slot : undefined;
    }
    if (source === undefined || source === 'image') {
      const slot = childSlot(surface, x, y);
      if (slot && blocks[slot.group]?.type === 'markdown') return slot;
    }
    return grid.position(x, y);
  }
  function drop(source: Source | undefined, at: Target | undefined, file?: File) {
    end();
    if (busy || at === undefined) return;
    if (typeof source === 'object') {
      if (typeof at === 'object') nest(source, at);
      else if (at === 'remove' && source.from) nest(source);
      return;
    }
    if (typeof at === 'object') {
      if (file) void paste(file, at);
      else if (source === 'image') nest({ container: 'markdown', part: mdPart('image') }, at);
      return;
    }
    if (at === 'remove') {
      if (typeof source === 'number') remove(source);
      return;
    }
    if (file) void paste(file, at);
    else if (typeof source === 'number') {
      const to = at > source ? at - 1 : at;
      if (to !== source) move(source, to);
    } else if (source !== undefined) add(source, at);
  }
  const touch = useRef<{ id: number; x: number; y: number; active: boolean }>();
  const suppressClick = useRef(false);
  function handle(source: Source) {
    return {
      draggable: !preview,
      onDragStart(e: DragEvent) {
        if (!e.dataTransfer || preview || busy || touch.current) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.setData('application/x-alemon-format', String(source));
        e.dataTransfer.effectAllowed = typeof source === 'number' || (typeof source === 'object' && source.from) ? 'move' : 'copy';
        grid.capture();
        drag(source);
      },
      onDragEnd: end,
      onPointerDown(e: PointerEvent) {
        if (e.pointerType === 'mouse' || preview || busy || !e.isPrimary) return;
        touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, active: false };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      },
      onPointerMove(e: PointerEvent) {
        const t = touch.current;
        if (!t || t.id !== e.pointerId) return;
        if (!t.active) {
          if (Math.hypot(t.x - e.clientX, t.y - e.clientY) < 9) return;
          t.active = true;
          grid.capture();
          drag(source);
        }
        hover(locate(e.clientX, e.clientY, source));
      },
      onPointerUp(e: PointerEvent) {
        const t = touch.current;
        if (!t || t.id !== e.pointerId) return;
        touch.current = undefined;
        if (t.active) {
          suppressClick.current = true;
          setTimeout(() => {
            suppressClick.current = false;
          }, 0);
          drop(source, locate(e.clientX, e.clientY, source));
        }
      },
      onPointerCancel(e: PointerEvent) {
        if (touch.current?.id !== e.pointerId) return;
        touch.current = undefined;
        end();
      }
    };
  }
  return (
    <DialogSurface
      className='studio bubble-designer' data-chat={!!chat}
      aria-label='气泡设计器'
      onClickCapture={(e) => {
        if (suppressClick.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onDragOver={(e) => {
        if (drawing || busy || preview || (dragging === undefined && !e.dataTransfer?.types.includes('Files'))) return;
        e.preventDefault();
        if (dragging === undefined) grid.capture();
        if (e.dataTransfer) e.dataTransfer.dropEffect = moving ? 'move' : 'copy';
        hover(locate(e.clientX, e.clientY, dragging));
      }}
      onDrop={(e) => {
        if (drawing) return;
        e.preventDefault();
        if (dragging === undefined) grid.capture();
        drop(dragging, locate(e.clientX, e.clientY, dragging), e.dataTransfer?.files[0]);
      }}
      close={() => {
        if (!busy) void dismiss();
      }}
    >
      <header className='row'>
        <div>
          <h2>{chat ? '编辑气泡' : '气泡设计器'}</h2>
          {chat?.message && <small role='alert'>{chat.message}</small>}
          <small>
            {blocks.length} / {limit} 块
          </small>
        </div>
        <div className='actions'>
          <Button variant="ghost" disabled={busy} title="粘贴配置、复制气泡、收藏与历史消息" onClick={()=>openReuse('paste')}>粘贴配置</Button>
          {desktop && <Button variant="ghost" disabled={busy} onClick={()=>openReuse('template')}>选择模板</Button>}
          {desktop && can('push.history') && <Button variant="ghost" disabled={busy} onClick={()=>openReuse('history')}>历史消息</Button>}
          <ButtonGroup label='编辑历史'>
            <Button disabled={busy || !past.length} onClick={() => restore(true)}>
              撤销
            </Button>
            <Button disabled={busy || !future.length} onClick={() => restore(false)}>
              重做
            </Button>
          </ButtonGroup>
          <Button aria-pressed={preview} onClick={() => showPreview(!preview)}>
            {preview ? '返回编辑' : '查看预览'}
          </Button>
          <Button disabled={busy} onClick={dismiss}>
            取消
          </Button>
          <Button
            variant='default'
            disabled={busy || chat?.locked || !blocks.length || blocks.some(invalid)}
            onClick={() => {
              apply(combined);
              if (!chat) close();
            }}
          >
            {chat ? '发送' : '应用气泡'}
          </Button>
        </div>
      </header>
      {reuse && <Dialog title="复用气泡" close={()=>openReuse(undefined)}>
        <div className="stack">
          {chat ? <small>一次编辑一个气泡，请选择单条消息。</small> : <small>只编辑当前气泡。导入多个气泡时，其余气泡按顺序插入到它后面，点击「应用气泡」后生效。</small>}
          {!blank && <div className="actions"><BubbleActions index={position} group={blocks}/></div>}
          {importError && <small role="alert">{importError}</small>}
          <MessageClipboard designer single={!!chat} reuseText={reuseText} initialPaste={reuse==='paste'} initialLibrary={reuse==='paste'?undefined:reuse} values={values} timer={timer} privateChat={privateChat} formats={formats}
            blocks={blank && !extra.length ? [] : combined} limit={capacity} other={outside}
            setBlocks={next=>{
              const [first,...rest] = splitBubbles(next);
              if (chat && rest.length) {
                rejectImport('一次只能发送一个气泡，请选择单个气泡。');
                return;
              }
              rejectImport('');
              setBlocks(first);
              queue(rest);
              inspect(0,undefined,first);
              openReuse(undefined);
            }}/>
        </div>
      </Dialog>}
      {!!extra.length && <div className="reuse-queued">应用后将在当前气泡后插入 {extra.length} 个气泡，可撤销或返回列表继续编辑。</div>}
      <div className='studio-panels'>
        <ToggleGroup
          label='气泡面板'
          value={panel}
          onValueChange={showPanel}
          items={[
            { value: 'layers', label: '积木' },
            { value: 'properties', label: '属性' }
          ]}
        />
      </div>
      <fieldset
        disabled={busy}
        className='workspace format-editor'
        data-panel={panel}
        onPaste={(e) => {
          if (e.defaultPrevented || drawing || preview) return;
          const raw=e.clipboardData?.getData('text/plain');
          if (inlineImage(raw) && !(e.target as Element).closest('input,textarea,[contenteditable]')) {
            e.preventDefault();
            void paste(raw);
            return;
          }
          const file = e.clipboardData?.files[0];
          if (file && can('upload') && !drawing && !preview) {
            e.preventDefault();
            void paste(file);
          }
        }}
      >
        <aside className='tools'>
          {!container && <input type="search" className="component-search" aria-label="搜索消息组件" placeholder="搜索消息组件" value={lookup} onInput={e=>setLookup(e.currentTarget.value)} />}
          <div className="piece-index">
            <b>消息内容</b>
            {blocks.map((item,index)=><button type="button" key={index} aria-pressed={index===i}
              onClick={()=>inspect(index)}><span>{String(index+1).padStart(2,'0')}　{names[item.type]}</span>
              <small>{item.type==='text'? item.text||'输入文字' : '第 '+(index+1)+' 个积木'}</small>
            </button>)}
          </div>
          {!container && lookup.trim() && !tools.some(tool=>(!formats || formats.types.includes(tool)) && (labels[tool]+' '+tool).toLowerCase().includes(lookup.trim().toLowerCase())) && <small>没有匹配的组件</small>}
          {container ? (
            <>
              <div className='flex items-center gap-1'>
                <Button size='sm' variant='ghost' aria-label='全部积木' onClick={leaveContainer}>
                  ← 全部积木
                </Button>
                <b>/ {names[container.type]}</b>
              </div>
              <div className='block-palette' role='group' aria-label='子积木'>
                {container.type === 'markdown'
                  ? (Object.keys(mdTools) as (keyof typeof mdTools)[]).map((kind) => {
                      if (
                        ((kind === 'sender' || kind === 'everyone') && timer) ||
                        (privateChat && ['mention', 'everyone', 'sender'].includes(kind))
                      )
                        return null;
                      if (
                        formats &&
                        ((kind === 'image' && !formats.types.includes('image')) ||
                          (kind === 'mention' && !formats.types.includes('mention')) ||
                          (kind === 'button' && !formats.inlineButtons))
                      )
                        return null;
                      const [name, Icon] = mdTools[kind];
                      const child: Child = { container: 'markdown', part: mdPart(kind) };
                      return (
                        <Button
                          key={kind}
                          size='sm'
                          aria-label={'添加 Markdown ' + name}
                          disabled={!accepts(container, i, child)}
                          {...handle(child)}
                          onClick={() => addChild(child)}
                        >
                          <Icon size={17} aria-hidden='true' />
                          {name}
                        </Button>
                      );
                    })
                  : (() => {
                      const child: Child = { container: container.type };
                      const Icon = container.type === 'buttons' ? SquareMousePointer : ListPlus;
                      const name = container.type === 'buttons' ? '按钮' : '选项';
                      return (
                        <Button
                          size='sm'
                          aria-label={'拖入' + name}
                          disabled={!accepts(container, i, child)}
                          {...handle(child)}
                          onClick={() => addChild(child)}
                        >
                          <Icon size={17} />
                          {name}
                        </Button>
                      );
                    })()}
              </div>
            </>
          ) : (
            <>
              <b>消息积木</b>
              <div className='block-palette' role='group' aria-label='消息积木'>
                {tools
                  .filter((tool) => (!formats || formats.types.includes(tool)) && ((labels[tool]+' '+tool).toLowerCase().includes(lookup.trim().toLowerCase())))
                  .map((tool) => {
                    const Icon = icons[tool];
                    return (
                      <Button
                        key={tool}
                        size='sm'
                        aria-label={'添加' + labels[tool]}
                        disabled={full}
                        {...handle(tool)}
                        onClick={() => add(tool)}
                      >
                        <Icon size={17} aria-hidden='true' />
                        {labels[tool]}
                      </Button>
                    );
                  })}
              </div>
            </>
          )}
        </aside>
        <div
          className='bubble-stage'
          aria-label='气泡画布'
          role='group'
          onClick={(e) => {
            if (
              !preview &&
              container &&
              e.target instanceof Element &&
              !e.target.closest('.canvas-piece,button,input,textarea,[role="group"]:not(.bubble-stage)')
            )
              leaveContainer();
          }}
        >
          <div className='row'>
            <b>气泡画布</b>
            <ButtonGroup label='画布缩放'>
              <Button aria-label='缩小画布' disabled={zoom <= 60} onClick={() => scale(zoom - 20)}>
                −
              </Button>
              <Button aria-label='重置缩放' onClick={() => scale(100)}>
                {zoom}%
              </Button>
              <Button aria-label='放大画布' disabled={zoom >= 180} onClick={() => scale(zoom + 20)}>
                ＋
              </Button>
            </ButtonGroup>
          </div>
          {preview ? (
            <DeliveryPreview siblings={siblings} blocks={blocks} values={values} zoom={zoom} />
          ) : (
            <div className='grid-frame' style={{ zoom: zoom / 100 }}>
              <div ref={grid.board} className='canvas-bubble' data-dragging={dragging !== undefined} data-removing={over === 'remove'}>
                {blocks.map((part, index) => {
                  const editing = inline === index && part.type === 'text';
                  const position = dragging === index && typeof over === 'number' ? over * 2 - 1 : index * 2;
                  const props = {
                    'data-kind': part.type,
                    'data-wide': wholeRow(part.type),
                    'data-moving': dragging === index,
                    style: { order: position }
                  };
                  if (part.type === 'buttons' || part.type === 'select' || part.type === 'markdown') {
                    const rows =
                      part.type === 'buttons'
                        ? buttonRows(part)
                        : [{ start: 0, items: part.type === 'markdown' ? markdownParts(part) : part.items }];
                    const noun = part.type === 'buttons' ? '按钮' : part.type === 'markdown' ? 'Markdown 子积木' : '选项';
                    const slot = typeof over === 'object' && over.group === index ? over.index : undefined;
                    const allowed = typeof dragging === 'object' ? accepts(part, index, dragging) : slot !== undefined;
                    return (
                      <div
                        key={index}
                        className='canvas-piece nest'
                        {...props}
                        data-container={index}
                        data-compatible={allowed}
                        data-target={slot !== undefined}
                        data-invalid={!!rows[0]?.items.length && !!invalid(part)}
                        onClick={(e) => {
                          if (e.target instanceof Element && !e.target.closest('button')) inspect(index);
                        }}
                        aria-pressed={i === index}
                      >
                        <div className='piece-content'>
                          <div className='nest-heading'>
                            <Button
                              variant='ghost'
                              className='nest-header'
                              {...handle(index)}
                              aria-label={'第 ' + (index + 1) + ' 块 ' + names[part.type]}
                              onClick={() => inspect(index)}
                            >
                              <GripVertical size={15} />
                              {names[part.type]}
                            </Button>
                            {part.type === 'buttons' && (
                              <Button
                                size='icon'
                                className='new-row'
                                variant='outline'
                                aria-label='新增按钮行'
                                title='新增一行'
                                disabled={rows.length >= 5}
                                onClick={() => {
                                  replace(index, withRows(part, [...rows.map((r) => r.items.length), 0]));
                                  inspect(index);
                                }}
                              >
                                <Plus size={16} />
                              </Button>
                            )}
                            <small>
                              {part.type === 'buttons'
                                ? rows.length + ' / 5 行'
                                : part.type === 'markdown'
                                ? markdownParts(part).length + ' / ' + markdownLimit
                                : part.items.length + ' / 25'}
                            </small>
                          </div>
                          {rows.map(({ items, start }, r) => {
                            const active = typeof over === 'object' && over.group === index && over.row === r;
                            return (
                              <div className='nest-items' key={r} data-start={start} data-row={r} data-active={active}>
                                {items.map((item, j) => {
                                  const k = start + j;
                                  return (
                                    <>
                                      <Button
                                        key={k}
                                        size='sm'
                                        data-child={k}
                                        aria-pressed={i === index && childIndex === k}
                                        aria-label={noun + ' ' + (k + 1) + ' ' + ('label' in item ? item.label : mdTools[item.kind][0])}
                                        data-md={'label' in item ? undefined : item.kind}
                                        data-edge={
                                          !active
                                            ? undefined
                                            : slot === k
                                            ? 'before'
                                            : slot === start + items.length && j === items.length - 1
                                            ? 'after'
                                            : undefined
                                        }
                                        {...handle({ container: part.type, from: { group: index, index: k, row: r } })}
                                        onClick={() => inspect(index, k)}
                                        onDblClick={() => {
                                          if ('canvas' in item) design(index, item.canvas, k);
                                        }}
                                      >
                                        <span>
                                          {'label' in item ? item.label || noun + ' ' + (k + 1) : <MdView part={item} values={values} chip />}
                                        </span>
                                      </Button>
                                      {'kind' in item && item.kind === 'newline' && j < items.length - 1 && (
                                        <span className='md-line-end' aria-hidden='true' />
                                      )}
                                    </>
                                  );
                                })}
                                {!items.length && <span className='nest-empty'>拖入{noun}</span>}
                                {part.type === 'buttons' && rows.length > 1 && !items.length && (
                                  <Button
                                    size='icon'
                                    variant='ghost'
                                    className='remove-row'
                                    aria-label={'移除第 ' + (r + 1) + ' 行'}
                                    title='移除空行'
                                    onClick={() => {
                                      replace(
                                        index,
                                        withRows(
                                          part,
                                          rows.filter((_, k) => k !== r).map((row) => row.items.length)
                                        )
                                      );
                                      inspect(index);
                                    }}
                                  >
                                    <X size={15} />
                                  </Button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }
                  if (editing)
                    return (
                      <div key={'edit' + index} className='canvas-piece grid-typing' {...props}>
                        <div className='piece-content'>{part.text + '\u200b'}</div>
                        <Textarea
                          ref={typing}
                          aria-label='画布文字'
                          rows={1}
                          maxLength={4000}
                          value={part.text}
                          onInput={(e) => replace(index, { ...part, text: e.currentTarget.value })}
                          onBlur={(e) => {
                            const { selectionStart, selectionEnd } = e.currentTarget;
                            editor.current?.setSelectionRange(selectionStart, selectionEnd);
                            editText(undefined);
                          }}
                          onKeyDown={(e) => {
                            if (!e.isComposing && (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey)))) {
                              e.preventDefault();
                              e.stopPropagation();
                              editText(undefined);
                            }
                          }}
                        />
                      </div>
                    );
                  return (
                    <Button
                      key={index}
                      variant='ghost'
                      className='canvas-piece'
                      {...props}
                      aria-label={'第 ' + (index + 1) + ' 块 ' + labels[part.type]}
                      aria-pressed={i === index}
                      data-invalid={!!problem(part) && !blank}
                      onDblClick={() => {
                        if (part.type === 'text') editText(index);
                        else if (part.type === 'canvas') design(index, part.canvas);
                      }}
                      {...handle(index)}
                      onClick={() => inspect(index)}
                    >
                      <div className='piece-content'>
                        {part.type === 'canvas' || (part.type === 'image' && part.image) ? (
                          <ImagePreview image={part} values={values} thumbnail />
                        ) : part.type === 'image' || problem(part) ? (
                          <span className='block-placeholder'>{part.type === 'text' ? '双击输入文字' : names[part.type]}</span>
                        ) : (
                          <FormatPreview block={part} values={values} />
                        )}
                      </div>
                    </Button>
                  );
                })}
                {typeof over === 'number' && typeof dragging === 'string' && !full && (
                  <div
                    className='canvas-piece grid-placeholder'
                    aria-hidden='true'
                    data-kind={dragging === 'sender' ? 'mention' : dragging === 'catalog' ? 'text' : dragging}
                    style={{ order: over * 2 - 1 }}
                  >
                    <div className='piece-content'>{labels[dragging]}</div>
                  </div>
                )}
                {!blocks.length && dragging === undefined && <span className='grid-empty'>点击或拖入积木开始编辑</span>}
              </div>
            </div>
          )}
          <div className='canvas-feedback' data-moving={moving} data-remove={over === 'remove'} aria-live='polite'>
            {typeof dragging === 'object' && over !== 'remove'
              ? typeof over === 'object'
                ? dragging.container === 'buttons'
                  ? '松开放入第 ' + ((over.row ?? 0) + 1) + ' 行'
                  : '松开放入第 ' + (over.index + 1) + ' 位'
                : dragging.container === 'buttons'
                ? '拖入目标行，每行最多 5 个按钮'
                : dragging.container === 'markdown'
                ? '拖入 Markdown 内，最多 32 个子积木'
                : '拖入下拉选择，最多 25 个选项'
              : moving
              ? over === 'remove'
                ? '松开移除'
                : '拖出网格即可移除'
              : preview
              ? '预览仅作示意，实际显示取决于平台。'
              : container
              ? '点击或拖入子积木 · 拖出网格移除'
              : full
              ? '已用满积木，拖动可排序或移除。'
              : '拖动排序 · 拖出网格移除 · 双击文字编辑'}
          </div>
        </div>
        <aside className='inspector'>
          <b>{chat ? '积木属性' : '气泡 '+String(position).padStart(2,'0')+' · 积木属性'}</b>
          {block ? (
            <section className='message-block' key={i + '-' + block.type}>
              {childIndex !== undefined && (block.type === 'buttons' || block.type === 'select' || block.type === 'markdown') ? (
                <div className='row'>
                  <Button size='sm' variant='ghost' onClick={() => inspect(i)}>
                    ← {names[block.type]}
                  </Button>
                  <b>
                    {block.type === 'buttons' ? '按钮' : block.type === 'markdown' ? '子积木' : '选项'} {childIndex + 1}
                  </b>
                  <div className='actions'>
                    <ButtonGroup label='子积木排序'>
                      <Button
                        aria-label='向前移动'
                        disabled={!childIndex || (block.type === 'buttons' && rowOf(block, childIndex) !== rowOf(block, childIndex - 1))}
                        onClick={() =>
                          nest({ container: block.type, from: { group: i, index: childIndex } }, { group: i, index: childIndex - 1 })
                        }
                      >
                        ←
                      </Button>
                      <Button
                        aria-label='向后移动'
                        disabled={
                          childIndex === (block.type === 'markdown' ? markdownParts(block) : block.items).length - 1 ||
                          (block.type === 'buttons' && rowOf(block, childIndex) !== rowOf(block, childIndex + 1))
                        }
                        onClick={() =>
                          nest({ container: block.type, from: { group: i, index: childIndex } }, { group: i, index: childIndex + 2 })
                        }
                      >
                        →
                      </Button>
                    </ButtonGroup>
                    <Button variant='destructive' onClick={() => nest({ container: block.type, from: { group: i, index: childIndex } })}>
                      移除{block.type === 'buttons' ? '按钮' : block.type === 'markdown' ? '子积木' : '选项'}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className='row'>
                  <b>
                    {i + 1} · {labels[block.type]}
                  </b>
                  <div className='actions'>
                    <ButtonGroup label='调整顺序'>
                      <Button aria-label='上移消息' disabled={!i} onClick={() => move(i, i - 1)}>
                        ←
                      </Button>
                      <Button aria-label='下移消息' disabled={i === blocks.length - 1} onClick={() => move(i, i + 1)}>
                        →
                      </Button>
                    </ButtonGroup>
                    <Button
                      disabled={blocks.length >= limit || !fits(designBudget([...blocks, block]))}
                      onClick={() => insert(block, i + 1, true)}
                    >
                      复制
                    </Button>
                    <Button variant='destructive' onClick={() => remove(i)}>
                      移除
                    </Button>
                  </div>
                </div>
              )}
              {selectedImage ? (
                <ImageFields
                  image={selectedImage}
                  alternate={alternate}
                  markdown={markdown}
                  change={(value, size) => updateImage(i, childIndex, value, size)}
                  urlOnly={formats?.image === 'https'}
                  design={editImage}
                />
              ) : block.type === 'markdown' ? (
                <MdFields
                  members={members}
                  key={childIndex}
                  index={childIndex}
                  block={block}
                  timer={timer}
                  privateChat={privateChat}
                  select={chooseChild}
                  values={values}
                  sample={sample}
                  change={(next) => replace(i, next)}
                />
              ) : (
                block.type !== 'image' &&
                block.type !== 'canvas' && (
                  <FormatFields
                    commandOnly={formats?.buttons === 'command'}
                    editor={editor}
                    values={values}
                    sample={sample}
                    childIndex={childIndex}
                    block={block}
                    change={(b) => replace(i, b)}
                  />
                )
              )}
              {invalid(block) && !(block.type === 'text' && !block.text) && <small className='warn'>{invalid(block)}</small>}
            </section>
          ) : (
            <div className='message-block'>
              <b>{blocks.length ? '未选择积木' : '空白气泡'}</b>
              <small>
                {!can('upload') || (formats && formats.image !== 'native') ? '选择积木开始拼装。' : '选择积木开始拼装，也可以直接粘贴图片。'}
              </small>
            </div>
          )}
          {!preview && blocks.length>0 && <div className="inline-result"><b>消息预览</b>
            <DeliveryPreview siblings={siblings} blocks={blocks} values={values} zoom={100} />
          </div>}
        </aside>
      </fieldset>
      {drawing && (
        <Designer
          initial={drawing.canvas}
          values={values}
          sample={sample}
          workflow={workflow}
          cancel={() => draw(undefined)}
          apply={(canvas) => {
            if (!updateImage(drawing.index, drawing.child, { type: 'canvas', canvas })) return;
            inspect(drawing.index, drawing.child);
            draw(undefined);
          }}
        />
      )}
    </DialogSurface>
  );
}
function MessagePart({ block, values, literal, plain }: { block: ReplyBlock; values: Samples; literal?: string; plain?: boolean }) {
  return (
    <div className='format-part' data-wide={wholeRow(block.type)}>
      {block.type !== 'image' && block.type !== 'canvas' && <FormatPreview block={block} values={values} literal={literal} plain={plain} />}
      {(block.type === 'image' || block.type === 'canvas') && <ImagePreview image={block} values={values} />}
    </div>
  );
}

const previewModes = [
  ['qq-bot', 'QQ Bot · 自动'],
  ['qq-text', 'QQ Bot · 纯文本'],
  ['onebot', 'OneBot'],
  ['milky', 'Milky'],
  ['discord', 'Discord'],
  ['kook', 'KOOK'],
  ['telegram', 'Telegram']
];
function DeliveryPreview({ siblings, blocks, values, zoom }: { siblings: ReplyBlock[][]; blocks: ReplyBlock[]; values: Samples; zoom: number }) {
  const [platform, choose] = useState(previewModes.some(([id]) => id === values.platform) ? values.platform : 'qq-bot');
  const { mode, groups } = imageDelivery(blocks, platform);
  const keyboard = blocks.some((b) => b.type === 'buttons');
  const readable = blocks.some((b) => b.type === 'select' || b.type === 'embed');
  const combos = platform === 'qq-bot' ? groups.map(qqCombination) : [];
  const problem = combos.find((c) => c.error)?.error;
  const promote = combos.length === 1 && combos[0].promote;
  const rich =
    blocks.some((b) => b.type === 'markdown') && blocks.some((b) => ['image', 'canvas', 'audio', 'video', 'attachment'].includes(b.type));
  const hasImage = mode !== 'unchanged' || multipleAttachments(blocks);
  const total = groups.length + siblings.reduce((n, group) => n + imageDelivery(group, platform).groups.length, 0);
  const plain = platform === 'qq-text' || mode === 'segments';
  return (
    <div className='delivery-preview'>
      {values.platform && values['bot.id'] && <small className="preview-sender">{values.platform} · {values['bot.id']}</small>}
      {(hasImage || keyboard || readable || rich) && (
        <div className='grid gap-2'>
          <NativeSelect aria-label='预览平台' value={platform} onChange={(e) => choose(e.currentTarget.value)}>
            {previewModes.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </NativeSelect>
          {readable && (platform === 'qq-bot' || platform === 'qq-text') && <small>下拉选择和卡片以文字展示</small>}
          <div className='text-xs' role={mode === 'inline' && total <= deliveryLimit ? undefined : 'status'}>
            {total > deliveryLimit ? (
              `全部气泡拆分后共 ${total} 条，超过 ${deliveryLimit} 条，无法发送`
            ) : problem ? (
              <small className='text-destructive'>{problem}</small>
            ) : mode === 'inline' || promote ? (
              <>
                {promote && <div>图片将转为 Markdown，保留同一条消息</div>}
                <MediaEstimate key={platform} platform={platform} blocks={blocks} />
              </>
            ) : !hasImage ? (
              keyboard && platform === 'qq-text' ? (
                '按钮将转为文字'
              ) : keyboard && platform === 'qq-bot' ? (
                '根据会话能力自动匹配按钮组'
              ) : null
            ) : mode === 'segments' || mode === 'unchanged' ? (
              '图文按顺序合并为一条消息'
            ) : (
              '图片分条发送 · 共 ' + groups.length + ' 条消息'
            )}
          </div>
        </div>
      )}
      {groups.map((group, n) => (
        <div key={n} className='bubble' style={{ zoom: zoom / 100 }}>
          {group.map((part, index) => (
            <MessagePart
              key={index}
              block={part}
              values={values}
              plain={plain || (platform === 'qq-bot' && (part.type === 'select' || part.type === 'embed'))}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
