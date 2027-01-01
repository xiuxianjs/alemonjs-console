import {useState,useRef,useEffect} from 'preact/hooks';
import {contacts,type Snapshot} from '@/api/contacts';
import type {Bot,Row} from '@/api/contacts';
import {admin} from '@/api/console';
import {Button} from '@/components/ui/button';
import {Dialog,useConsole} from '../shared';
import {identity} from './roomState';
import {sendIntent} from './sendIntent';
import type {Message} from './ChatShell';

export type Operation='forward'|'erase'|'recall'|'edit';
const titles={forward:'转发消息',erase:'删除本地记录',recall:'撤回平台消息',edit:'编辑平台消息'};
export function MessageActions({mode,initial,items,bot,room,rows,close,done}:{
  mode:Operation;initial:Message;items:Message[];bot:Bot;room:Row;rows:Row[];
  close:()=>void;done:(keys:string[],text:string)=>void;
}) {
  const {sessionId,can}=useConsole();
  const [selected,select]=useState([initial.key]);
  const [recipient,pick]=useState('');
  const [query,search]=useState('');
  const [merged,combine]=useState(false);
  const [text,input]=useState(initial.text);
  const [error,warn]=useState('');
  const [busy,wait]=useState(false);
  const lock=useRef(false);
  const [matches,found]=useState<Row[]>([]);
  const [partial,markPartial]=useState(false);
  useEffect(()=>{
    let active=true;
    found([]);
    markPartial(false);
    const term=query.trim();
    if(!term || mode!=='forward')return;
    const timer=setTimeout(async()=>{
      const kinds=['recent','friends','groups'].filter(kind=>can('view.'+kind));
      const results=await Promise.allSettled(kinds.map(kind=>contacts<Snapshot>(sessionId,kind,bot,false,term,0,'',false,false)));
      if(!active)return;
      markPartial(results.some(r=>r.status==='rejected'));
      found(results.flatMap((result,i)=>result.status==='rejected'?[]:result.value.items
        .filter(row=>row.destination && !row.server)
        .map(row=>({...row,scope:row.scope||(kinds[i]==='friends'?'user':'group')} as Row))));
    },250);
    return ()=>{active=false;clearTimeout(timer);};
  },[query,sessionId,bot.key,mode]);
  const choices=[...new Map([...rows,...matches].map(row=>[identity(row),row])).values()].filter(row=>
    row.destination && !row.reach?.blockedReason && bot.features.includes(row.scope==='user'?'sendUser':'sendGroup'));
  const dest=choices.find(item=>identity(item)===recipient);
  const forwarding=mode==='forward';
  const list=items.filter(m=>selected.includes(m.key)).sort((a,b)=>a.key.localeCompare(b.key));
  const unsupported=list.some(m=>m.recalled || m.media?.some(file=>!file.asset) || (!m.text&&!m.media?.length));
  async function submit() {
    if(lock.current || !list.length)return;
    lock.current=true;
    wait(true);
    warn('');
    try {
      if(forwarding) {
        if(!dest?.destination || unsupported)return;
        const target=dest.destination;
        const user=dest.scope==='user';
        const blocks=list.flatMap((item,index)=>{
          const parts=[
            ...(item.text?[{type:'text',text:merged?(index?'\n':'')+item.name+' · '+new Date(item.at).toLocaleString()+'\n'+item.text:item.text}]:[]),
            ...(item.media||[]).map(file=>({type:'image',image:file.asset}))
          ];
          if(index && !merged)Object.assign(parts[0],{newBubble:true});
          return parts;
        });
        const intent=await sendIntent(sessionId,[bot.key,target,'forward',selected,merged],blocks);
        const result=await admin<{state:string}>(sessionId,'social','',{
          bot:bot.key,op:user?'sendUser':'sendGroup',requestId:intent.requestId,source:'chat',confirm:true,
          [user?'user':'group']:target.id,channel:target.scope==='channel',directSession:target.scope==='direct',
          guildId:target.guildId,topic:target.topic,blocks
        });
        if(!['confirmed','pending','scheduled','sending'].includes(result.state)) {
          warn('平台未确认全部消息，请先核对目标会话回执，避免重复发送');
          return;
        }
        intent.resolved();
        done([],result.state==='confirmed'?'转发已确认':'转发已提交');
      }else{
        await admin(sessionId,'chat-state','',{platform:bot.Platform,botId:String(bot.BotId),room,mode,keys:selected,confirm:true,text});
        done(selected,mode==='edit'?text.trim():'');
      }
    }catch(e){warn(String(e));}
    finally{wait(false);lock.current=false;}
  }
  return <Dialog title={titles[mode]} close={()=>{if(!busy)close();}}>
    <div className="chat-action-body">
    {forwarding && <>
      <input aria-label="查找转发目标" placeholder="搜索会话、好友或群聊" value={query} disabled={busy} onInput={e=>{pick('');search(e.currentTarget.value);}}/>
      {partial && <small>部分通讯录暂不可用</small>}
      <select aria-label="转发给"  disabled={busy} value={recipient} onChange={e=>pick(e.currentTarget.value)}>
        <option value="">选择会话</option>
        {choices.filter(row=>identity(row)===recipient||matches.includes(row)||[row.name,row.id].join(' ').toLowerCase().includes(query.toLowerCase())).map(row=>
          <option value={identity(row)}>{row.scope==='user'?'私聊':'群聊'} · {row.name} ({row.id})</option>)}
      </select>
      <label><input type="checkbox" disabled={busy} checked={merged} onChange={e=>combine(e.currentTarget.checked)}/> 合并为一条消息并附发送者和时间</label>
    </>}
    {mode==='erase'&&<p>将删除所有控制台用户共享的本地记录，平台原消息仍保留。发送任务记录单独保留。</p>}
    {mode==='edit'?<textarea maxLength={4000} rows={5} aria-label="修改消息" value={text} disabled={busy} onInput={e=>input(e.currentTarget.value)}/>:
      <div style={{maxHeight:'35dvh',overflowY:'auto'}}>
        {(mode==='recall'?[initial]:items).map(item=><label key={item.key} className="flex gap-2 p-2">
          {mode!=='recall'&&<input type="checkbox" checked={selected.includes(item.key)} disabled={busy||!selected.includes(item.key)&&selected.length>=50}
            onChange={e=>select(e.currentTarget.checked?[...selected,item.key]:selected.filter(id=>id!==item.key))}/>}
          <span className="truncate">{item.name} · {item.text||'[附件]'}</span>
        </label>)}
      </div>}
    {forwarding && unsupported && <p>所选消息包含已撤回内容或无法复用的外部附件，请取消勾选。</p>}
    {error && <p role="alert">{error}</p>}
    </div>
    <div className="flex justify-end gap-2">
      <Button variant="ghost" disabled={busy} onClick={close}>取消</Button>
      <Button disabled={busy||!list.length||(forwarding&&(!dest||unsupported))||(mode==='edit'&&!text.trim())} onClick={submit}>确认{titles[mode]}（{list.length}）</Button>
    </div>
  </Dialog>;
}
