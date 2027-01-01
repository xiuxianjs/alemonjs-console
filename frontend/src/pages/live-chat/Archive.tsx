import { useState,useEffect,useRef } from 'preact/hooks';
import type { Bot,Row } from '@/api/contacts';
import { admin } from '@/api/console';
import { Dialog,Picture,useConsole } from '../shared';


export type Hit={media?:{label:string;url?:string;asset?:string}[];room:Row;key:string;at:number;name:string;text:string};
type Result={days:number;results:Hit[];cursor:string;health:{
  lastSuccess?:number;online?:boolean;pending:number;unstable?:number;
  failedAt?:number;failures:number;repaired?:number;gaps:{start:number;end?:number;reason:string}[]
}};
const time=(value?:number)=>value?new Date(value).toLocaleString():'暂无';
export function Archive({bot,open,close,go}:{bot:Bot;open:boolean;close:()=>void;go:(hit:Hit)=>void}) {
  const {sessionId,administrator,can}=useConsole();
  const [query,search]=useState('');
  const [filter,select]=useState('all');
  const submitted=useRef('');
  const [data,set]=useState<Result>();
  const [error,warn]=useState('');
  const [busy,wait]=useState(false);
  const scroll=useRef(0);
  const sequence=useRef(0);
  async function load(cursor='',retry=false) {
    if(!cursor) submitted.current=query;
    const seq=++sequence.current;
    wait(true);
    warn('');
    try {
      const result=await admin<Result>(sessionId,'chat-state','',{platform:bot.Platform,botId:bot.BotId,mode:'archive',filter,query:submitted.current,cursor,retry});
      if(sequence.current===seq) set({...result,results:cursor?[...(data?.results||[]),...result.results]:result.results});
    } catch(e) {
      if(sequence.current!==seq)return;
      if([401,403].includes((e as {status:number}).status)) window.dispatchEvent(new Event('console-chat-denied'));
      warn(String(e));
    } finally {if(sequence.current===seq)wait(false);}
  }
  useEffect(()=>{if(open) void load();return ()=>{sequence.current++;};},[open,filter]);
  if(!open)return null;
  const h=data?.health;
  return <Dialog title='聊天归档 · 当前机器人' close={close}>
    <form className="flex gap-2" onSubmit={e=>{e.preventDefault();scroll.current=0;void load();}}>
      <input maxLength={128} className="min-w-0 flex-1" aria-label="搜索全部会话" placeholder='消息、发送者或会话 ID' value={query} onInput={e=>search(e.currentTarget.value)}/>
      <button disabled={busy}>搜索</button>
    </form>
    <select className="archive-category" aria-label="归档分类" value={filter} onChange={e=>{scroll.current=0;set(undefined);select(e.currentTarget.value);}}>
      {Object.entries({all:'全部消息',stars:'全部收藏',later:'稍后处理',mentions:'提及我',media:'图片与文件',links:'链接'}).map(([key,label])=><option value={key}>{label}</option>)}
    </select>
    {error && <p role="alert">{error}</p>}
    {h && <div className="text-xs text-muted-foreground">
      <p>保留 {data?.days} 天 · {h.online===false?'连接中断':h.online?'已连接':'连接状态未知'} · 最后成功采集 {time(h.lastSuccess)}</p>
      <p>写入失败 {h.failures} 次 · 待补写 {h.pending} 条 {h.failedAt && '· 最近失败 '+time(h.failedAt)} {h.repaired && '· 最近补写 '+time(h.repaired)}</p>
      {!!h.pending && administrator && <button disabled={busy} onClick={()=>load('',true)}>重试补写</button>}
      {!!h.unstable && <p>{h.unstable} 条消息缺少稳定 ID，重复到达时可能重复显示。</p>}
      {h.gaps.length>0 && <p>存在 {h.gaps.length} 段采集缺口，最近一次 {time(h.gaps.at(-1)?.start)} 至 {h.gaps.at(-1)?.end?time(h.gaps.at(-1)?.end):'现在'} · {h.gaps.at(-1)?.reason}</p>}
    </div>}
    <div style={{height:'min(42dvh,380px)',overflowY:'auto'}} ref={el=>{if(el)el.scrollTop=scroll.current;}} onScroll={e=>scroll.current=e.currentTarget.scrollTop}>
      {h?.gaps.slice(0,-1).reverse().map((gap,i)=><p key={i} className="text-xs">{time(gap.start)} 至 {gap.end?time(gap.end):'当前'} · {gap.reason}</p>)}
      {data?.results.map(hit=><div key={hit.key}><button className="block w-full truncate p-2 text-left hover:bg-muted" key={hit.key} onClick={()=>go(hit)}>
        <small>{hit.room.scope==='group'?'群聊':'私聊'} {hit.room.id} · {hit.name} · {time(hit.at)}</small><br/>{hit.text||'[媒体消息]'}
      </button>
        {hit.media?.map(item=>item.asset && can('view.assets')?<button className="chat-photo" aria-label="查看素材原文" onClick={()=>go(hit)}><Picture id={item.asset} thumbnail/></button>:item.url && /^https:\/\//i.test(item.url)?<a className="underline p-2" href={item.url} target="_blank" rel="noreferrer">{item.label}</a>:<span>{item.label}</span>)}
        {filter==='links' && hit.text.match(/https?:\/\/[^\s<>"']+/gi)?.map(url=><a className="block truncate underline" href={url} target="_blank" rel="noreferrer">{url}</a>)}
      </div>)}
      {!busy && data && !data.results.length && !data.cursor && <p>暂无匹配记录</p>}
      {data?.cursor && <button disabled={busy} onClick={()=>load(data.cursor)}>继续查找更早消息</button>}
    </div>
  </Dialog>;
}
