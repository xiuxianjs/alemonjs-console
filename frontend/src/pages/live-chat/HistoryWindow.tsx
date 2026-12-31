import { useEffect, useRef, useState } from 'preact/hooks';
import { Search, X, ListFilter } from 'lucide-preact';
import { DialogSurface } from '@/components/ui/dialog';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Picture, useConsole } from '../shared';
import type { Message } from './ChatShell';

const tabs = ['全部', '图片/视频', '表情', '文件', '链接'] as const;
export type Category = typeof tabs[number];
function matches(message: Message, category: Category) {
  switch (category) {
    case '全部': return true;
    case '链接': return /https?:\/\//i.test(message.text);
    case '文件': return message.media?.some(item => item.label === '文件');
    case '表情': return message.media?.some(item => ['表情','动图'].includes(item.label)) || /\p{Extended_Pictographic}/u.test(message.text);
    case '图片/视频': return message.media?.some(item => ['图片','视频','动图'].includes(item.label));
  }
}

type Props = { initialKind?: Category; address: string; name: string; sender: string; close: () => void; jump: (m:Message) => void; photo: (src:string) => void };
export function HistoryWindow({initialKind='全部',address, name, sender, close, jump, photo}: Props) {
  const {sessionId} = useConsole();
  const [query, search] = useState('');
  const [needle, submit] = useState('');
  const [user, select] = useState(sender);
  const [date, choose] = useState('');
  const [filters, expand] = useState(!!sender);
  const [kind, tab] = useState<Category>(initialKind);
  const [items, show] = useState<Message[]>([]);
  const [more, setMore] = useState('');
  const [before, page] = useState('');
  const [busy, wait] = useState(true);
  const [error, report] = useState('');
  const [tick, retry] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    input.current?.focus();
    function key(e:KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='f') {
        e.preventDefault();
        input.current?.select();
      }
    }
    document.addEventListener('keydown',key);
    return () => document.removeEventListener('keydown',key);
  },[]);
  useEffect(()=>{
    const timer=setTimeout(()=>submit(query.trim()),250);
    return ()=>clearTimeout(timer);
  },[query]);
  useEffect(()=>{
    if (!before) {
      show([]);
      setMore('');
      results.current?.scrollTo(0,0);
    }
    wait(true);
    report('');
    const controller=new AbortController();
    const start = date ? new Date(date+'T00:00:00').getTime() : 0;
    const end = new Date(start);
    end.setDate(end.getDate()+1);
    const params = new URLSearchParams({kind:'chat', address, before:before || (date ? String(+end)+'-'+'0'.repeat(64) : ''), q:needle,sender:user.trim()});
    void fetch('./api/contacts?'+params, {
      headers: {'X-Panel-Session':sessionId},
      signal: AbortSignal.any([controller.signal,AbortSignal.timeout(14000)])
    }).then(async res=>{
      if (!res.ok) {
        if (res.status===403 || res.status===401) show([]);
        throw Error('读取聊天记录失败，请检查登录状态和权限');
      }
      const data:{ items:Message[]; more:boolean; cursor:string }=(await res.json()).data;
      if(controller.signal.aborted) return;
      const rows=data.items.reverse().filter(m=>m.at>=start && matches(m,kind));
      show(old=>before ? old.concat(rows) : rows);
      setMore(data.more && Number(data.cursor.split('-')[0])>=start ? data.cursor : '');
    }).catch(e=>{ if(!controller.signal.aborted) report(String(e)); })
    .finally(()=>{ if(!controller.signal.aborted) wait(false); });
    return ()=>controller.abort();
  },[address,sessionId,needle,user,date,kind,before,tick]);
  const latest = new Date();
  const today = new Date(latest.getTime()-latest.getTimezoneOffset()*60000).toISOString().slice(0,10);
  return <DialogSurface className="qq-float qq-history" close={close} aria-label="消息记录">
    <header className="room-head">
      <b className="truncate">{name}</b>
      <Button variant="ghost" aria-label="关闭搜索" onClick={close}><X /></Button>
    </header>
    <label className="chat-search"><Search size={15} />
      <input ref={input} type="search" placeholder="搜索" aria-label="搜索聊天记录" maxLength={128} value={query}
        onInput={e=>{search(e.currentTarget.value); page('');}}/>
    </label>
    <div className="history-tabs">
      {tabs.map(key=><button key={key} aria-pressed={kind===key} onClick={()=>{tab(key);page('')}}>{key}</button>)}
      <button aria-pressed={filters} aria-expanded={filters} onClick={()=>expand(!filters)}>筛选<ListFilter size={14}/></button>
    </div>
    {filters && <div className="history-conditions">
      <input type="search" placeholder="发言人 ID" aria-label="发言人 ID" maxLength={256} value={user} onInput={e=>{select(e.currentTarget.value);page('')}}/>
      <input type="date" value={date} aria-label="记录日期" max={today} onInput={e=>{choose(e.currentTarget.value);page('')}}/>
      <Button variant="ghost" onClick={()=>{select('');choose('');page('')}}>重置</Button>
    </div>}
    <div className="history-results" ref={results}>
      {items.map((item,i)=>{
        const stamp = new Date(item.at);
        const name=item.mine?'我':item.name || item.sender;
        return <div key={item.key}>
          {(!i || stamp.toDateString() !== new Date(items[i-1].at).toDateString()) && <h4>{stamp.toLocaleDateString('zh-CN')}</h4>}
          <article>
            <Avatar groupId={item.sender} name={name}/>
            <div>
              <small>{name}　{stamp.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}</small>
              {item.text && <p>{item.text}</p>}
              {item.media?.map((file,i)=>{
                const src = file.url || file.asset;
                return src ? <button className="chat-photo" key={i} aria-label="在记录中查看原图" onClick={()=>photo(src)}><Picture id={src} thumbnail /></button> : <span key={i}>[{file.label}]</span>;
              })}
              {!item.text && !item.media?.length && '[非文本消息]'}
              <button className="locate-chat" onClick={()=>jump(item)}>定位到原消息</button>
            </div>
          </article>
        </div>;
      })}
      {busy && <p>查询中…</p>}
      {!busy && error && <p role="alert">{error} <Button onClick={()=>retry(i=>i+1)}>重试</Button></p>}
      {!busy && !error && !items.length && <p>{more ? '本页未找到匹配项，可继续查看更早消息' : '未找到匹配的消息'}</p>}
      {more && !error && <Button variant="ghost" disabled={busy} onClick={()=>page(more)}>继续查找更早消息</Button>}
    </div>
  </DialogSurface>;
}
