import { inlineImage, useInlineImages } from './InlineImage';
import { useRef, useEffect, useState } from 'preact/hooks';
import { admin, type ReplyBlock } from '@/api/console';
import { splitBubbles } from '@/contracts/bubbles';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loading } from '@/components/ui/skeleton';
import { useConfirm } from '@/components/ui/alert-dialog';
import { summary } from './FormatFields';
import { Dialog, useConsole } from './shared';
import type { PushMail } from '../../../src/features/contacts/push';

export function extract(text: string) {
  if (new Blob([text]).size > 32 * 1024 * 1024) throw Error('配置超过 32 MB');
  if (inlineImage(text)) return [{ type: 'image', image: text.trim() }];
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw Error('请粘贴完整的消息配置 JSON');
  }
  if (Array.isArray(value)) return value;
  if (value?.type === 'image' || value?.type === 'canvas' || value?.type === 'markdown') return [value];
  if ((value?.type === 'alemonjs.message' && value.version === 1) || (!value?.type && !value?.rules && !value?.responses && Array.isArray(value?.blocks)))
    return value.blocks;
  const list = value?.rules ?? value?.responses;
  if (!Array.isArray(list) || list.length !== 1 || (value.rules && value.responses)) throw Error('请选择一条消息、指令或事件响应配置');
  const item = list[0];
  if (item?.blocks) return item.blocks;
  const blocks: ReplyBlock[] = [];
  if (item?.text || item?.automatic) blocks.push({ type: 'text', text: [item.text, item.automatic ? '{{help.commands}}' : ''].filter(Boolean).join('\n') });
  if (item?.image) blocks.push({ type: 'image', image: item.image });
  return blocks;
}

// Store only explicitly saved message content. Never store recipients, request
// IDs, schedules or the panel credential. Keep insecure HTTP usable in memory.
type Template = { name: string; blocks: ReplyBlock[] };
const memory = new Map<string, Template[]>();
async function library(session: string) {
  const digest = globalThis.crypto?.subtle && (await crypto.subtle.digest('SHA-256', new TextEncoder().encode(session)));
  const key = digest && 'console.templates.v1.' + location.pathname + '.' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  let storage: Storage | undefined;
  if (key) {
    try {
      storage = window.sessionStorage;
    } catch {
      /* browser storage disabled */
    }
  }
  function list(): Template[] {
    if (!storage || !key) return memory.get(session) ?? [];
    const rows = JSON.parse(storage.getItem(key) ?? '[]');
    if (!Array.isArray(rows)) throw Error('模板库格式错误');
    for (const item of rows) {
      if (
        typeof item?.name !== 'string' ||
        !Array.isArray(item.blocks) ||
        !item.blocks.length ||
        item.blocks.some((block: ReplyBlock) => typeof summary(block) !== 'string')
      )
        throw Error('模板内容格式错误');
    }
    return rows;
  }
  function write(rows: Template[]) {
    if (!storage || !key) memory.set(session, rows);
    else {
      try {
        storage.setItem(key, JSON.stringify(rows));
      } catch {
        throw Error('浏览器存储空间不足，请删除部分模板后重试。');
      }
    }
  }
  return { list, write, scope: storage ? '保存在当前标签页，刷新后可用。重新登录后需重新收藏。' : '浏览器存储不可用，仅在当前页面有效。' };
}

export function SaveTemplate({ blocks, close, initialName }: { blocks: ReplyBlock[]; initialName?: string; close: (name?: string) => void }) {
  const { sessionId } = useConsole();
  const normalize = useInlineImages();
  const [name, rename] = useState(initialName ?? '');
  const [store, ready] = useState<Awaited<ReturnType<typeof library>>>();
  const [error, fail] = useState('');
  const [pending, wait] = useState(false);
  useEffect(() => {
    void library(sessionId)
      .then(ready)
      .catch(e => fail(String(e)));
  }, [sessionId]);
  async function save() {
    if (!store || pending || !name.trim()) return;
    wait(true);
    try {
      if (store.list().some(row => row.name === name.trim())) throw Error('已有同名模板，请换一个名称。');
      const content = structuredClone(blocks);
      await normalize(content);
      const result = await admin<{ blocks: ReplyBlock[] }>(sessionId, 'message-preview', '', { blocks: content });
      const items = store.list();
      if (items.some(row => row.name === name.trim())) throw Error('已有同名模板，请换一个名称。');
      store.write([{ name: name.trim(), blocks: result.blocks }, ...items]);
      close(name.trim());
    } catch (e) {
      fail(e instanceof Error ? e.message : '收藏失败');
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog
      title='收藏模板'
      close={() => {
        if (!pending) close();
      }}
    >
      <div className='stack'>
        <Input
          aria-label='模板名称'
          placeholder='输入模板名称'
          value={name}
          maxLength={60}
          disabled={pending}
          onInput={e => {
            rename(e.currentTarget.value);
            fail('');
          }}
        />
        <small>
          {splitBubbles(blocks).length} 个气泡 · 仅保存消息内容。{store?.scope}
        </small>
        {initialName && <small>确认保存时，Base64 图片会自动加入素材库。单张最多 5 MiB。</small>}
        {error && <p role='alert'>{error}</p>}
        <Button variant='default' disabled={pending || !store || !name.trim()} onClick={save}>
          保存模板
        </Button>
      </div>
    </Dialog>
  );
}

type Props = { history: boolean; choose: (blocks: ReplyBlock[]) => void; close: () => void };
export function MessageLibrary({ history, choose, close }: Props) {
  const { sessionId, can } = useConsole();
  const ask = useConfirm();
  const file = useRef<HTMLInputElement>(null);
  const [imported, stage] = useState<Template>();
  const [importError, reject] = useState('');
  const [reading, read] = useState(false);
  async function loadTemplate(source: File) {
    read(true);
    reject('');
    try {
      if (source.size > 32 * 1024 * 1024) throw Error('模板超过 32 MiB');
      const blocks = extract((await source.text()).replace(/^\uFEFF/, ''));
      if (!Array.isArray(blocks) || !blocks.length || blocks.length > 16 || blocks.some(block => !block || typeof block.type !== 'string'))
        throw Error('模板需包含 1 至 16 个消息积木');
      stage({ name: source.name.replace(/\.json$/i, '').slice(0, 60) || '导入模板', blocks });
    } catch (e) {
      reject(e instanceof Error ? e.message : '无法读取模板');
    } finally {
      read(false);
    }
  }
  const [query, search] = useState('');
  const [page, go] = useState(0);
  const [total, count] = useState(0);
  const [rows, show] = useState<Template[]>();
  const [revision, reload] = useState(0);
  const [error, fail] = useState('');
  const allowed = !history || can('push.history');
  useEffect(() => {
    if (!allowed) return;
    let live = true;
    fail('');
    async function load() {
      if (!history) {
        const store = await library(sessionId);
        if (live) show(store.list());
        return;
      }
      const result = await admin<{ items: PushMail[]; total: number }>(sessionId, 'push', '', {
        method: 'listPushes',
        input: { grouped: true, offset: page * 10, limit: 10 }
      });
      if (!live) return;
      count(result.total);
      show(
        result.items.flatMap(row =>
          row.message?.length
            ? [
                {
                  name: new Date(row.createdAt).toLocaleString('zh-CN') + ' · ' + row.platform + ' / ' + row.botId,
                  blocks: row.message
                }
              ]
            : []
        )
      );
    }
    void load().catch(e => {
      if (live) fail(String(e));
    });
    return () => {
      live = false;
    };
  }, [sessionId, history, allowed, page, revision]);
  async function remove(item: Template) {
    if (!(await ask({ title: '删除模板？', description: item.name, action: '删除模板', destructive: true }))) return;
    try {
      const store = await library(sessionId);
      const next = store.list().filter(row => row.name !== item.name);
      store.write(next);
      show(next);
    } catch (e) {
      fail(String(e));
    }
  }
  if (!allowed) return null;
  const items = rows?.filter(x => (x.name + ' ' + x.blocks.map(summary).join(' ')).toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Dialog title={history ? '历史消息' : '选择模板'} close={close}>
      <div className='reuse-library stack'>
        {!history && (
          <div className='actions flex-wrap'>
            <input
              hidden
              ref={file}
              type='file'
              aria-label='导入消息模板'
              accept='.json,application/json'
              onChange={e => {
                const source = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (source) void loadTemplate(source);
              }}
            />
            <Button size='sm' disabled={reading} onClick={() => file.current?.click()}>
              导入模板
            </Button>
            <small>消息配置 JSON · 最多 32 MiB</small>
            {importError && <small role='alert'>{importError}</small>}
            {imported && (
              <SaveTemplate
                blocks={imported.blocks}
                initialName={imported.name}
                close={name => {
                  stage(undefined);
                  if (name) {
                    search('');
                    reload(n => n + 1);
                  }
                }}
              />
            )}
          </div>
        )}
        <Input
          type='search'
          aria-label='搜索可复用消息'
          placeholder={history ? '搜索本页推送内容' : '搜索模板名称或内容'}
          value={query}
          onInput={e => search(e.currentTarget.value)}
        />
        {history && <small>仅显示有完整消息内容的推送记录。不会带入收件人或定时设置。</small>}
        {error ? (
          <p role='alert'>
            {error} <Button onClick={() => reload(n => n + 1)}>重试</Button>
          </p>
        ) : !items ? (
          <Loading>正在读取消息…</Loading>
        ) : !items.length ? (
          <p>{query ? '没有匹配项' : history ? '本页没有可复用的推送消息' : '暂无收藏，可在消息或单个气泡上选择「收藏模板」。'}</p>
        ) : (
          items.map(item => <LibraryItem key={item.name + rows!.indexOf(item)} item={item} choose={choose} remove={history ? undefined : () => remove(item)} />)
        )}
        {history && total > 10 && (
          <div className='actions'>
            <Button
              disabled={!page || !rows}
              onClick={() => {
                show(undefined);
                go(page - 1);
              }}
            >
              上一页
            </Button>
            第 {page + 1} / {Math.ceil(total / 10)} 页
            <Button
              disabled={!rows || (page + 1) * 10 >= total}
              onClick={() => {
                show(undefined);
                go(page + 1);
              }}
            >
              下一页
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

function LibraryItem({ item, choose, remove }: { item: Template; choose: Props['choose']; remove?: () => void }) {
  const list = splitBubbles(item.blocks);
  return (
    <section className='reuse-entry'>
      <b>{item.name}</b>
      <p>{item.blocks.map(summary).join(' · ').slice(0, 160)}</p>
      <div className='actions'>
        <Button size='sm' onClick={() => choose(item.blocks)}>
          使用全部 · {list.length} 个气泡
        </Button>
        {remove && (
          <Button size='sm' variant='ghost' onClick={remove}>
            删除模板
          </Button>
        )}
      </div>
      {list.length > 1 && (
        <details>
          <summary>单独选择气泡</summary>
          {list.map((group, i) => (
            <Button key={i} size='sm' variant='ghost' onClick={() => choose(group)}>
              气泡 {i + 1} · {group.map(summary).join(' ').slice(0, 45)}
            </Button>
          ))}
        </details>
      )}
    </section>
  );
}
