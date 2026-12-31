import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { admin, type ReplyBlock } from '@/api/console';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useConfirm } from '@/components/ui/alert-dialog';
import { splitBubbles } from '@/contracts/bubbles';
import { useConsole } from './shared';
import { names, problem } from './FormatFields';

type Props = { blocks: ReplyBlock[] } & ({
  readOnly: true;
  setBlocks?: never;
} | {
  readOnly?: false;
  setBlocks: (blocks: ReplyBlock[]) => void;
  timer?: boolean;
  privateChat?: boolean;
  formats?: import('alemonjs').PushFormats;
});

function extract(text: string) {
  if (new Blob([text]).size > 32 * 1024 * 1024) throw Error('配置超过 32 MB');
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw Error('请粘贴完整的消息配置 JSON');
  }
  if (value?.type === 'alemonjs.message' && value.version === 1) return value.blocks;
  const list = value?.rules ?? value?.responses;
  if (!Array.isArray(list) || list.length !== 1 || (value.rules && value.responses)) throw Error('请选择一条消息、指令或事件响应配置');
  const item = list[0];
  if (item?.blocks) return item.blocks;
  const blocks: ReplyBlock[] = [];
  if (item?.text || item?.automatic) blocks.push({ type: 'text', text: [item.text, item.automatic ? '{{help.commands}}' : ''].filter(Boolean).join('\n') });
  if (item?.image) blocks.push({ type: 'image', image: item.image });
  return blocks;
}

export function MessageClipboard(props: Props) {
  const { blocks, setBlocks } = props;
  const { timer, privateChat, formats } = props.readOnly ? {} : props;
  const { sessionId, busy } = useConsole();
  const ask = useConfirm();
  const [mode, show] = useState<'copy' | 'paste'>();
  const [text, change] = useState('');
  const [manual, setManual] = useState('');
  const context = useRef(0);
  useLayoutEffect(() => {
    return () => { context.current++; };
  }, [sessionId, blocks, timer, privateChat, formats]);
  const [pending, wait] = useState(false);
  const [notice, report] = useState('');
  const feedbackId = useId();
  const copyButton = useRef<HTMLButtonElement>(null);
  const pasteButton = useRef<HTMLButtonElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const previousMode = useRef(mode);
  useLayoutEffect(() => {
    const previous = previousMode.current;
    previousMode.current = mode;
    if (mode) editor.current?.focus();
    else if (previous) (previous === 'copy' ? copyButton : pasteButton).current?.focus();
  }, [mode]);
  function close() {
    show(undefined);
    setManual('');
    report('');
  }
  async function copy() {
    close();
    const source = JSON.stringify({ type: 'alemonjs.message', version: 1, blocks }, null, 2);
    try {
      await navigator.clipboard.writeText(source);
      report('已复制消息');
    } catch {
      setManual(source);
      show('copy');
    }
  }
  async function apply() {
    if (!setBlocks) return;
    const revision = context.current;
    function verifyDraft() {
      if (revision !== context.current) throw Error('消息或发送条件已变化，请重新校验。');
    }
    wait(true);
    report('');
    try {
      const result = await admin<{ blocks: ReplyBlock[] }>(sessionId, 'message-preview', '', {
        blocks: extract(text),
        proactive: !!timer,
        privateChat: !!privateChat
      });
      verifyDraft();
      for (const block of result.blocks) {
        const issue = problem(block);
        if (issue) throw Error(issue);
        if (formats && !formats.types.includes(block.type)) throw Error('当前平台不支持' + names[block.type]);
      }
      const count = splitBubbles(result.blocks).length;
      if (
        blocks.length &&
        !(await ask({ title: '替换当前消息？', description: '将用 ' + count + ' 个气泡替换当前草稿中的消息内容，其他设置保持不变。', action: '替换消息' }))
      )
        return;
      verifyDraft();
      setBlocks(result.blocks);
      change('');
      close();
      report('已填入 ' + count + ' 个气泡，仅更新当前草稿');
    } catch (e) {
      report(e instanceof Error ? e.message : '无法读取消息配置');
    } finally {
      wait(false);
    }
  }
  return (
    <div className='stack'>
      <div className='actions flex-wrap'>
        <Button ref={copyButton} size='sm' variant='outline' disabled={busy || pending || !blocks.length} onClick={copy}>
          复制消息
        </Button>
        {setBlocks && <Button
          size='sm'
          variant='outline'
          disabled={busy || pending}
          ref={pasteButton}
          aria-expanded={mode === 'paste'}
          onClick={() => {
            close();
            show('paste');
          }}
        >
          粘贴消息
        </Button>}
      </div>
      {mode && (
        <>
          <small>{mode === 'copy' ? '请手动复制下方文本。' : '粘贴消息或单条指令、事件配置。只读取气泡内容，本地素材需在当前服务中存在。'}</small>
          <Textarea
            ref={editor}
            aria-label='消息配置文本'
            aria-describedby={notice ? feedbackId : undefined}
            rows={4}
            value={mode === 'copy' ? manual : text}
            disabled={pending}
            readOnly={mode === 'copy'}
            onFocus={e => {
              if (mode === 'copy') e.currentTarget.select();
            }}
            onInput={e => {
              change(e.currentTarget.value);
              report('');
            }}
          />
          <div className='actions'>
            {mode === 'paste' && (
              <Button size='sm' disabled={busy || pending || !text.trim()} onClick={apply}>
                {pending ? '正在校验…' : '校验并填入消息'}
              </Button>
            )}
            <Button size='sm' variant='ghost' disabled={pending} onClick={close}>
              收起
            </Button>
          </div>
        </>
      )}
      {notice && <small id={feedbackId} role='status'>{notice}</small>}
    </div>
  );
}
