import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ArrowLeft, Send, Layers } from 'lucide-preact';
import { admin } from '@/api/console';
import type { Bot, Row } from '@/api/contacts';
import { Button } from '@/components/ui/button';
import { useConsole } from '../shared';
import { useDraft } from '../drafts';
import { pushNotice } from '../PushHistory';

type Message = { key: string; at: number; name: string; sender: string; text: string; mine: boolean };
type HistoryPage = { items: Message[]; more: boolean };
type Props = {
  room: Row;
  bot: Bot;
  rows: Row[];
  choose: (room: Row) => void;
  back: () => void;
  compose: () => void;
  offline: boolean;
  enabled: boolean;
};
const identity = (row: Row) => JSON.stringify([row.scope, row.id, row.destination]);
const formatTime = (at: number) => new Date(at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function ChatShell({ room, bot, rows, choose, back, compose, offline, enabled }: Props) {
  const { sessionId, can } = useConsole();
  const [messages, setMessages] = useState<Message[]>([]);
  const [more, setMore] = useState(false);
  const [error, report] = useState('');
  const [loading, load] = useState(true);
  const [text, setText] = useState('');
  const [sending, wait] = useState(false);
  const [receipt, inform] = useState('');
  const guard = useDraft(!!text || sending);
  const log = useRef<HTMLDivElement>(null);
  const hasOlder = useRef(false);
  const stick = useRef(true);
  const previousHeight = useRef(0);
  const target = room.destination;
  const privateChat = room.scope === 'user';
  const op = privateChat ? 'sendUser' : 'sendGroup';
  const writable = can('push.createPush') && !offline && bot.features.includes(op) && !!target && !room.reach?.blockedReason;
  const address = JSON.stringify({ platform: bot.Platform, botId: String(bot.BotId), scope: room.scope, id: room.id, destination: target });
  const [before, paginate] = useState('');
  const [tick, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function read() {
      try {
        const params = new URLSearchParams({ kind: 'chat', address, before });
        const res = await fetch('./api/contacts?' + params, {
          headers: { 'X-Panel-Session': sessionId },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
        });
        if (!res.ok) throw Error('读取失败，请检查会话权限和登录状态');
        const data: HistoryPage = (await res.json()).data;
        if (controller.signal.aborted) return;
        if (before && log.current) previousHeight.current = log.current.scrollHeight;
        setMessages(old => {
          const byKey = new Map(old.map(m => [m.key, m]));
          for (const m of data.items) byKey.set(m.key, m);
          return Array.from(byKey.values()).sort((a,b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
        });
        if (before || !hasOlder.current) setMore(data.more);
        report('');
      } catch (e) {
        if (controller.signal.aborted) return;
        report(String(e));
      } finally {
        if (!controller.signal.aborted) {
          load(false);
          if (before) paginate('');
          else if (enabled) timer = window.setTimeout(read, 2500);
        }
      }
    }
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [address, sessionId, before, tick, enabled]);
  useLayoutEffect(() => {
    const el = log.current;
    if (!el) return;
    if (previousHeight.current) el.scrollTop += el.scrollHeight - previousHeight.current;
    else if (stick.current) el.scrollTop = el.scrollHeight;
    previousHeight.current = 0;
  }, [messages]);
  async function send() {
    if (!target || !writable || sending || !text.trim()) return;
    wait(true);
    inform('');
    try {
      const result = await admin<{ state: string }>(sessionId, 'social', '', {
        bot: bot.key, op, confirm: true, [privateChat ? 'user' : 'group']: target.id,
        channel: target.scope === 'channel', directSession: target.scope === 'direct',
        guildId: target.guildId, topic: target.topic, blocks: [{ type: 'text', text }]
      });
      inform(pushNotice(result));
      if (['confirmed','pending','scheduled'].includes(result.state)) setText('');
      stick.current = true;
      refresh(x => x + 1);
    } catch (e) {
      inform(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="qq-live-shell grid min-w-0 overflow-hidden rounded-xl border bg-background md:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="qq-live-sidebar hidden min-w-0 flex-col gap-1 overflow-auto border-r p-2 md:flex" style={{maxHeight:'70dvh'}} aria-label="当前页会话">
        {rows.map(row => {
          const item = { id: identity(row), label: row.name || row.id };
          const selected = identity(room);
          return (
            <button
              key={item.id}
              className={`flex min-h-13 w-full items-center gap-2 rounded-lg border-0 px-2 text-left transition-colors hover:bg-muted ${selected === item.id ? 'bg-accent' : 'bg-transparent'}`}
              aria-pressed={selected === item.id}
              disabled={sending}
              onClick={selected === item.id ? undefined : guard(() => choose(row))}
            >
              <span className="inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted text-[13px] font-bold text-muted-foreground">
                {item.label.slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-2">
                  <b className="min-w-0 flex-1 truncate text-[13px] font-semibold" title={item.label}>{item.label}</b>
                  {row.lastSeen && <time className="ml-auto shrink-0 text-[10px] text-muted-foreground">{formatTime(row.lastSeen)}</time>}
                </span>
                <small className="mt-0.5 block truncate text-[11px] text-muted-foreground">{row.scope === 'user' ? '私聊' : '群聊'} · {row.destination?.topic || row.id}</small>
              </span>
            </button>
          );
        })}
      </aside>
      <section className="flex min-w-0 flex-col" style={{height:'70dvh'}}>
        <header className="flex items-center gap-2 border-b p-3">
          <Button variant="ghost" disabled={sending} onClick={guard(back)}><ArrowLeft />返回会话</Button>
          <b className="truncate">{room.name || room.id} · {target?.topic || room.id}</b>
        </header>
        <div ref={log} role="log" className="min-h-0 flex-1 overflow-auto bg-muted/40 p-4"
          onScroll={e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 50; }}>
          {more && messages.length > 0 && <Button variant="ghost" disabled={loading} onClick={() => {
            load(true);
            hasOlder.current = true;
            paginate(messages[0].key);
          }}>查看更早消息</Button>}
          {loading && <p>正在读取消息…</p>}
          {error && <p role="alert">{error}</p>}
          {!loading && !error && !messages.length && <p className="text-center text-muted-foreground">近 30 天暂无消息记录</p>}
          {messages.map(event => <QQ9Message key={event.key} event={event} />)}
        </div>
        {receipt && <small role="status" className="px-3">{receipt}</small>}
        {writable ? <QQ9Composer {...{text, setText, send, sending, compose}} /> : <p className="p-3">当前会话仅供查看</p>}
      </section>
    </div>
  );
}

 // 复用 ALemonX ChatMessage 和 ChatComposer 的消息布局、输入框及发送操作。
function QQ9Message({ event }: { event: Message }) {
  const mine = event.mine;
  return (
    <article className={`relative mb-4 flex max-w-[82%] items-start gap-2 select-text ${mine ? 'ml-auto flex-row-reverse' : ''}`}>
      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border bg-muted text-xs">{(event.name || '群')[0]}</span>
      <div className="min-w-0">
        <header
          className={`mb-1 flex items-baseline gap-1.5 ${mine ? 'flex-row-reverse' : ''}`}
        >
          <b className="text-[11px] font-medium">{mine ? "我" : event.name}</b>
          <time className="text-[10px] text-muted-foreground">
            {formatTime(event.at)}
          </time>
        </header>
        <div className={`border  px-3 py-2 text-[length:inherit] leading-relaxed shadow-sm ${mine ? 'rounded-[11px_5px_11px_11px] border-primary bg-primary text-primary-foreground' : 'rounded-[5px_11px_11px_11px] bg-background'}`}>
          <div className="m-0 wrap-anywhere whitespace-pre-wrap">{event.text || '（非文本消息）'}</div>
        </div>
      </div>
    </article>
  );
}

function QQ9Composer({ text, setText, send, sending, compose }: {
  text: string;
  setText: (text: string) => void;
  send: () => Promise<void>;
  sending: boolean;
  compose: () => void;
}) {
  return (
    <footer className="border-t p-3">
      <Button variant="ghost" disabled={sending} onClick={compose}><Layers />气泡设计器</Button>
      <textarea className="qq9-text-input mt-1.5 block h-18 min-h-12 max-h-30 box-border w-full max-w-full resize-none bg-transparent px-2 py-2 text-foreground disabled:cursor-not-allowed disabled:opacity-55"
        aria-label="消息内容" placeholder="输入消息" value={text} disabled={sending}
        onInput={event => setText(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.isComposing || event.keyCode === 229) return;
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            void send();
          }
        }} />
      <div className="flex items-center justify-between border-t  pt-2">
          <small

            className="text-[10px] text-muted-foreground"
          >
            Enter 发送 · Shift + Enter 换行
          </small>
          <button
            className="inline-flex items-center gap-1 rounded-md border-0 bg-primary px-2.5 py-1.5 text-xs text-primary-foreground disabled:cursor-not-allowed disabled:opacity-45"
            disabled={sending || !text.trim()}
            onClick={() => void send()}
            aria-label="发送消息"
          >
            <Send className="size-4" />发送
          </button>
        </div>
    </footer>
  );
}
