import { Loading } from '@/components/ui/skeleton';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Search, ListFilter } from 'lucide-preact';
import { Input } from '@/components/ui/input';
import { DialogSurface, PanelHeader } from '@/components/ui/dialog';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Picture, useConsole } from '../shared';
import type { Message } from './ChatShell';

const tabs = ['全部', '图片/视频', '表情', '文件', '链接', '语音'] as const;
export type Category = typeof tabs[number];
type Props = { initialKind?: Category; address: string; name: string; sender: string; close: () => void; jump: (m:Message) => void; photo: (src:string) => void };
export function HistoryWindow({initialKind='全部',address, name, sender, close, jump, photo}: Props) {
  const {sessionId} = useConsole();
  const [query, search] = useState('');
  const [needle, submit] = useState('');
  const [author, submitAuthor] = useState(sender.trim());
  const [user, select] = useState(sender);
  const [direction, changeDirection]=useState('');
  const [until, endDate]=useState('');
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
    if (needle === query.trim() && author === user.trim()) return;
    const timer=setTimeout(()=>{
      submit(query.trim());
      submitAuthor(user.trim());
      page('');
    },250);
    return ()=>clearTimeout(timer);
  },[query, user, needle, author]);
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
    const end = until ? new Date(until+'T00:00:00') : new Date(start);
    end.setDate(end.getDate()+1);
    const params = new URLSearchParams({kind:'chat', address, before:before || (date || until ? String(+end)+'-'+'0'.repeat(64) : ''), q:needle,sender:author,direction,category:kind==='全部'?'':kind});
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
      const rows=data.items.reverse().filter(m=>m.at>=start);
      show(old=>before ? old.concat(rows) : rows);
      setMore(data.more && Number(data.cursor.split('-')[0])>=start ? data.cursor : '');
    }).catch(e=>{ if(!controller.signal.aborted) report(String(e)); })
    .finally(()=>{ if(!controller.signal.aborted) wait(false); });
    return ()=>controller.abort();
  },[address,sessionId,needle,author,date,until,direction,kind,before,tick]);
  const latest = new Date();
  const today = new Date(latest.getTime()-latest.getTimezoneOffset()*60000).toISOString().slice(0,10);
  return <DialogSurface className="qq-float qq-history console-panel" close={close} aria-label="消息记录">
    <PanelHeader title="消息记录" closeLabel="关闭搜索" close={close}>
      <span className="history-room" title={name}>{name}</span>
    </PanelHeader>
    <label className="chat-search"><Search size={15} />
      <Input ref={input} type="search" placeholder="搜索聊天记录" aria-label="搜索聊天记录" maxLength={128} value={query}
        onInput={e=>{search(e.currentTarget.value);}}/>
    </label>
    <div className="history-tabs">
      {tabs.map(key=><Button variant="ghost" key={key} aria-pressed={kind===key} onClick={()=>{tab(key);page('')}}>{key}</Button>)}
      <Button variant="ghost" aria-pressed={filters} aria-expanded={filters} onClick={()=>expand(!filters)}>筛选<ListFilter size={14}/></Button>
    </div>
    {filters && <div className="history-conditions">
      <Input type="search" placeholder="发言人 ID" aria-label="发言人 ID" maxLength={256} value={user} onInput={e=>{select(e.currentTarget.value)}}/>
      <Input type="date" value={date} aria-label="记录日期" title="开始日期，单独选择时查询当天" max={until || today} onInput={e=>{choose(e.currentTarget.value);page('')}}/>
      <Input type="date" aria-label="截止日期" title="截止日期" min={date} max={today} value={until} onInput={e=>{endDate(e.currentTarget.value);page('')}}/>
      <select aria-label="消息方向" value={direction} onChange={e=>{changeDirection(e.currentTarget.value);page('')}}>
        <option value="">全部来源</option><option value="mine">机器人发送</option><option value="others">用户发送</option>
      </select>
      <Button variant="ghost" onClick={()=>{select('');submitAuthor('');choose('');endDate('');changeDirection('');page('')}}>重置</Button>
    </div>}
    <div className="history-results" ref={results} aria-busy={busy}>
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
              <Button variant="link" className="locate-chat" onClick={()=>jump(item)}>定位到原消息</Button>
            </div>
          </article>
        </div>;
      })}
      {busy && !items.length && <Loading variant="messages">正在查询记录…</Loading>}
      {!busy && error && <p role="alert">{error} <Button onClick={()=>retry(i=>i+1)}>重试</Button></p>}
      {!busy && !error && !items.length && <p>{more ? '本页未找到匹配项，可继续查看更早消息' : '未找到匹配的消息'}</p>}
      {more && !error && <Button variant="ghost" disabled={busy} onClick={()=>page(more)}>继续查找更早消息</Button>}
    </div>
  </DialogSurface>;
}
