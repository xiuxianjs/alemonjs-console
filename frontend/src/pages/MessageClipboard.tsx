import { useInlineImages } from './InlineImage';
import { extract, MessageLibrary, SaveTemplate } from './MessageLibrary';
import { ImagePreview } from './ImageFields';
import type { Samples } from './CanvasPreview';
import './reuse.css';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { admin, type ReplyBlock } from '@/api/console';
import { Button } from '@/components/ui/button';
import { DialogContent } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useConfirm } from '@/components/ui/alert-dialog';
import { imagesIn, splitBubbles } from '@/contracts/bubbles';
import { Dialog, useConsole } from './shared';
import { FormatPreview, names, problem } from './FormatFields';

import { ClipboardPaste, LayoutTemplate, History, Star, Copy } from 'lucide-preact';
type Props = {
  compact?: boolean;
  onNotice?: (message: string) => void;
  blocks: ReplyBlock[];
  values?: Samples;
  initialPaste?: boolean;
  reuseText?: string;
  initialLibrary?: 'template' | 'history';
  single?: boolean;
  designer?: boolean;
  limit?: number;
  other?: { count: number; pixels: number };
} & (
  | {
      readOnly: true;
      setBlocks?: never;
    }
  | {
      readOnly?: false;
      setBlocks: (blocks: ReplyBlock[]) => void;
      timer?: boolean;
      privateChat?: boolean;
      formats?: import('alemonjs').PushFormats;
    }
);

const empty: ReplyBlock[] = [];

const encode = (blocks: ReplyBlock[]) => JSON.stringify({ type: 'alemonjs.message', version: 1, blocks }, null, 2);

export function BubbleActions({ group, index, onNotice }: { group: ReplyBlock[]; index: number; onNotice?: (message: string) => void }) {
  const [manual, setManual] = useState('');
  const [saved, save] = useState(false);
  const [notice, report] = useState('');
  const success = onNotice ?? report;
  const { busy } = useConsole();
  async function copy() {
    const text = encode(group);
    try {
      await navigator.clipboard.writeText(text);
      success('已复制气泡');
    } catch {
      setManual(text);
    }
  }
  return (
    <>
      <Button size='sm' title="复制气泡" aria-label={'复制气泡 ' + index} disabled={busy} onClick={copy}>
        <Copy className="bubble-action-icon" size={16} aria-hidden="true" />复制气泡
      </Button>
      <Button size='sm' title="收藏气泡" aria-label={'收藏气泡 ' + index} disabled={busy} onClick={() => save(true)}>
        <Star className="bubble-action-icon" size={16} aria-hidden="true" />收藏
      </Button>
      {notice && <small role='status'>{notice}</small>}
      {manual && (
        <Dialog title='复制气泡配置' close={() => setManual('')}>
          <Textarea rows={6} aria-label='气泡配置文本' value={manual} readOnly onFocus={e => e.currentTarget.select()} />
        </Dialog>
      )}
      {saved && (
        <SaveTemplate
          blocks={group}
          close={name => {
            save(false);
            if (name) success('已收藏「' + name + '」');
          }}
        />
      )}
    </>
  );
}

export function MessageClipboard(props: Props) {
  const normalize = useInlineImages();
  const { setBlocks } = props;
  // Upload refreshes the asset list. A freshly allocated empty array is still the same blank draft.
  const blocks = !props.blocks.length || (props.blocks.length === 1 && props.blocks[0].type === 'text' && !props.blocks[0].text) ? empty : props.blocks;
  const { timer, privateChat, formats } = props.readOnly ? {} : props;
  const { sessionId, busy, can } = useConsole();
  const ask = useConfirm();
  const [mode, show] = useState<'copy' | 'paste'>();
  useEffect(() => {
    if (props.initialPaste) show('paste');
  }, [props.initialPaste]);
  const [library, browse] = useState<'history' | 'template' | 'save'>();
  // Let the designer's parent dialog enter the top layer before opening a picker.
  useEffect(() => {
    if (props.initialLibrary) browse(props.initialLibrary);
  }, [props.initialLibrary]);
  const [preview, display] = useState<ReplyBlock[]>();
  const [picked, pick] = useState(false);
  // Wrap received text as data. Never parse an incoming chat line as configuration.
  const [text, change] = useState(() => (props.reuseText ? encode([{ type: 'text', text: props.reuseText }]) : ''));
  const [manual, setManual] = useState('');
  const context = useRef(0);
  useLayoutEffect(() => {
    return () => {
      context.current++;
    };
  }, [sessionId, blocks, timer, privateChat, formats, props.limit, props.other?.count, props.other?.pixels]);
  const [pending, wait] = useState(false);
  const [notice, report] = useState('');
  const success = props.onNotice ?? report;
  const feedbackId = useId();
  const copyButton = useRef<HTMLButtonElement>(null);
  const pasteButton = useRef<HTMLButtonElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const previousMode = useRef(mode);
  useLayoutEffect(() => {
    const previous = previousMode.current;
    previousMode.current = mode;
    if (mode) {
      if (!library) editor.current?.focus();
    } else if (previous) (previous === 'copy' ? copyButton : pasteButton).current?.focus();
  }, [mode]);
  function close() {
    show(undefined);
    display(undefined);
    pick(false);
    setManual('');
    report('');
  }
  async function copy() {
    close();
    const source = encode(blocks);
    try {
      await navigator.clipboard.writeText(source);
      success('已复制消息');
    } catch {
      setManual(source);
      show('copy');
    }
  }
  async function apply(action: 'append' | 'replace' | 'preview', source = text) {
    if (!setBlocks) return;
    const revision = context.current;
    function verifyDraft() {
      if (revision !== context.current) throw Error('消息或发送条件已变化，请重新校验。');
    }
    wait(true);
    report('');
    try {
      const incoming = extract(source);
      if (!Array.isArray(incoming) || !incoming.length) throw Error('配置中没有气泡');
      const append = action === 'append' && blocks.length > 0;
      if ((append ? blocks.length : 0) + incoming.length > (props.limit ?? 16))
        throw Error(props.designer ? '除其他气泡外，本次最多可使用 ' + props.limit + ' 个积木。' : '消息总计不能超过 16 个积木，请减少内容。');
      if (await normalize(incoming, !!formats && formats.image !== 'native')) {
        verifyDraft();
        change(encode(incoming));
      }
      const combined = append ? [...blocks, { ...incoming[0], newBubble: true }, ...incoming.slice(1)] : incoming;
      const result = await admin<{ blocks: ReplyBlock[] }>(sessionId, 'message-preview', '', {
        blocks: combined,
        proactive: !!timer,
        privateChat: !!privateChat
      });
      verifyDraft();
      for (const block of result.blocks) {
        const issue = problem(block);
        if (issue) throw Error(issue);
        if (formats && !formats.types.includes(block.type)) throw Error('当前平台不支持' + names[block.type]);
      }
      const canvases = result.blocks.flatMap(imagesIn).filter(image => image.type === 'canvas');
      if (
        canvases.length + (props.other?.count ?? 0) > 3 ||
        canvases.reduce((sum, image) => sum + image.canvas.width * image.canvas.height, props.other?.pixels ?? 0) > 4800000
      )
        throw Error('全部气泡最多使用 3 张设计图，总像素不能超过 480 万。');
      if (action === 'preview') {
        display(result.blocks);
        return;
      }
      const count = splitBubbles(result.blocks).length;
      if (props.single && count !== 1) throw Error('聊天一次发送一个气泡，请选择单个气泡。');
      if (
        !append &&
        blocks.length &&
        !(await ask({
          title: '替换当前消息？',
          description: '将用 ' + count + ' 个气泡替换' + (props.designer ? '当前编辑的气泡及待插入内容' : '当前草稿中的消息内容') + '，其他设置保持不变。',
          action: '替换消息'
        }))
      )
        return;
      verifyDraft();
      setBlocks(result.blocks);
      change('');
      close();
      success((append ? '已追加，现有 ' : '已填入 ') + count + ' 个气泡，仅更新当前草稿');
    } catch (e) {
      report(e instanceof Error ? e.message : '无法读取消息配置');
    } finally {
      wait(false);
    }
  }
  const feedback = notice && <small id={feedbackId} role="status">{notice}</small>;
  const panel = mode && (
    <div className="config-editor">
      <div className="config-body">
        {!picked && <small>{mode === 'copy' ? '请手动复制下方文本。' :
          '支持消息、指令和事件配置。base64:// 和 data:image 图片会在校验时存入素材库。'}</small>}
        {picked ? (
          <Button size='sm' variant='link' onClick={() => pick(false)}>
            查看配置文本
          </Button>
        ) : (
          <Textarea
            ref={editor}
            aria-label='消息配置文本'
            placeholder={mode === 'paste' ? '在这里粘贴配置或图片数据' : undefined}
            aria-describedby={notice ? feedbackId : undefined}
            rows={7}
            value={mode === 'copy' ? manual : text}
            aria-busy={pending}
            readOnly={pending || mode === 'copy'}
            onFocus={e => {
              if (mode === 'copy') e.currentTarget.select();
            }}
            onInput={e => {
              display(undefined);
              change(e.currentTarget.value);
              report('');
            }}
          />
        )}
        {preview && (
          <div className='reuse-preview' aria-label='气泡预览'>
            {splitBubbles(preview).map((group, index) => (
              <div key={index}>
                <small>气泡 {index + 1}</small>
                {group.map((block, j) =>
                  block.type === 'image' || block.type === 'canvas' ? (
                    <ImagePreview key={j} image={block} values={props.values ?? {}} />
                  ) : (
                    <FormatPreview key={j} block={block} values={props.values ?? {}} />
                  )
                )}
              </div>
            ))}
          </div>
        )}
        {feedback}
      </div>
      <div className='config-actions'>
        {mode === 'paste' && (
          <>
            {!preview && (
              <Button size='sm' disabled={busy || pending || !text.trim()} onClick={() => apply('preview')}>
                预览配置
              </Button>
            )}
            {!props.single && !!blocks.length && (
              <Button variant='default' size='sm' disabled={busy || pending || !text.trim()} onClick={() => apply('append')}>
                追加气泡
              </Button>
            )}
            <Button variant={blocks.length ? 'outline' : 'default'} size='sm' disabled={busy || pending || !text.trim()} onClick={() => apply('replace')}>
              {pending ? '正在校验…' : (timer || props.designer) && blocks.length ? '替换当前消息' : '校验并填入消息'}
            </Button>
          </>
        )}
        <Button size="sm" variant="ghost" disabled={pending} onClick={close}>
          {mode === 'copy' ? '完成' : '取消'}
        </Button>
      </div>
    </div>
  );
  return (
    <div className='message-reuse'>
      <div className='actions reuse-tools'>
        {setBlocks && (!props.designer || mode !== 'paste') && (
          <Button
            size='sm'
            variant='outline'
            disabled={busy || pending}
            title={props.compact ? (timer || props.designer ? '粘贴配置' : '粘贴消息') : undefined}
            aria-label={props.compact ? (timer || props.designer ? '粘贴配置' : '粘贴消息') : undefined}
            ref={pasteButton}
            aria-haspopup={props.designer ? undefined : 'dialog'}
            onClick={() => {
              close();
              show('paste');
            }}
          >
            {props.compact ? <ClipboardPaste size={17}/> : timer || props.designer ? '粘贴配置' : '粘贴消息'}
          </Button>
        )}
        {setBlocks && (
          <Button size='sm' disabled={busy || pending} title={props.compact ? '选择模板' : undefined} aria-label={props.compact ? '选择模板' : undefined} onClick={() => browse('template')}>
            {props.compact ? <LayoutTemplate size={17}/> : '选择模板'}
          </Button>
        )}
        {setBlocks && can('push.history') && (
          <Button size='sm' disabled={busy || pending} title={props.compact ? '历史消息' : undefined} aria-label={props.compact ? '历史消息' : undefined} onClick={() => browse('history')}>
            {props.compact ? <History size={17}/> : '历史消息'}
          </Button>
        )}
        <Button size='sm' disabled={busy || pending || !blocks.length} title={props.compact ? '收藏模板' : undefined} aria-label={props.compact ? '收藏模板' : undefined} onClick={() => browse('save')}>
          {props.compact ? <Star size={17}/> : '收藏模板'}
        </Button>
        <Button ref={copyButton} size='sm' variant='outline' disabled={busy || pending || !blocks.length} title={props.compact ? '复制消息' : undefined} aria-label={props.compact ? '复制消息' : undefined} onClick={copy}>
          {props.compact ? <Copy size={17}/> : '复制消息'}
        </Button>
      </div>
      {library === 'save' && (
        <SaveTemplate
          blocks={blocks}
          close={name => {
            browse(undefined);
            if (name) success('已收藏「' + name + '」');
          }}
        />
      )}
      {(library === 'history' || library === 'template') && (
        <MessageLibrary
          history={library === 'history'}
          close={() => browse(undefined)}
          choose={next => {
            const source = encode(next);
            browse(undefined);
            close();
            show('paste');
            change(source);
            pick(true);
            void apply('preview', source);
          }}
        />
      )}
      {!mode && feedback}
      {props.designer ? panel : mode && (
        <DialogContent title={mode === 'copy' ? '复制消息配置' : picked ? '预览消息' : '粘贴配置'}
          close={close} locked={pending || busy}>
          {panel}
        </DialogContent>
      )}
    </div>
  );
}
