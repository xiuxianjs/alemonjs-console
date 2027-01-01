import { useEffect, useRef, useState } from 'preact/hooks';
import { RefreshCw, ArrowRight, Database, ArchiveRestore, CalendarDays } from 'lucide-preact';
import { admin } from '@/api/console';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Dialog } from './shared';
import type { StorageOverview, StoragePreview } from '../../../src/app/storage-manager';
import './storage-manager.css';

const actions = {
  chat: '清理聊天记录', workflows: '清理执行记录', assets: '移入回收站',
  trash: '永久删除过期素材', restore: '还原全部素材'
};
const units = {chat:'条',workflows:'条',assets:'张',trash:'张',restore:'张'};
function bytes(size: number){
  if (size<1024) return size+' B';
  const power=Math.min(4,Math.floor(Math.log2(size)/10));
  return (size/1024**power).toLocaleString('zh-CN',{maximumFractionDigits:1})+' '+['B','KiB','MiB','GiB','TiB'][power];
}
const number=(n:number)=>n.toLocaleString('zh-CN');
const date=(time:number)=>new Date(time).toLocaleString('zh-CN',{hour12:false});
type Policy = { chatDays: number; workflowDays: number };
type Props={sessionId:string; draft:Policy; update:(patch:Partial<Policy>)=>void; dirty:boolean; overviewKey:string; settings:()=>void};
type Action = StoragePreview['action'];

function effect(p:StoragePreview){
  const cutoff=date(p.cutoff);
  if(p.action==='chat')return '删除 '+cutoff+' 之前的聊天正文，并清理 '+number(p.linked)+' 条过期的收件、提及和去重记录。保留会话设置、草稿与推送任务。';
  if(p.action==='workflows')return '删除 '+cutoff+' 之前的工作流执行记录。保留工作流配置和定时计划。';
  if(p.action==='restore')return '将回收站中的图片放回素材库，保留原素材编号。';
  if(p.action==='trash')return '仅永久删除移入回收站满 7 天且依然没有引用的素材。'+(p.linked?'已保护 '+number(p.linked)+' 张有关联的图片。':'');
  return '已保护 '+number(p.linked)+' 张被引用的图片。浏览器本地草稿或外部插件可能仍使用其余素材，移入后可还原，满 7 天才可永久删除。';
}
export function StorageManager({sessionId,draft,update,dirty,overviewKey,settings}:Props) {
  const [info,display]=useState<StorageOverview>();
  const [busy,setBusy]=useState('');
  const [error,fail]=useState('');
  const [feedback,report]=useState('');
  const [preview,review]=useState<StoragePreview>();
  const [policy,edit]=useState<Policy>();
  const ask=useConfirm();
  const generation=useRef(0);
  const request=<T,>(data:object)=>admin<T>(sessionId,'storage','',data);
  async function reload(){
    const ticket=++generation.current;
    setBusy('统计中');
    fail('');
    try{
      const result=await request<StorageOverview>({op:'overview'});
      if(ticket===generation.current)display(result);
    }catch(e){if(ticket===generation.current)fail(e instanceof Error?e.message:'读取存储失败');}
    finally{if(ticket===generation.current)setBusy('');}
  }
  useEffect(()=>{
    void reload();
    return ()=>{generation.current++};
  },[sessionId,overviewKey]);
  const [windowDays,chooseDays]=useState('');
  async function inspect(action:Action,days?:number){
    if(busy||dirty)return;
    const version=generation.current;
    report('');
    fail('');
    setBusy('正在核对记录和引用…');
    try{
      const data=await request<StoragePreview>({op:'preview',action,days});
      if(version===generation.current){
        chooseDays(String(data.days));
        review(data);
      }
    }catch(e){fail(e instanceof Error?e.message:'预览失败');}
    finally{if(version===generation.current)setBusy('');}
  }
  async function apply(plan:StoragePreview){
    if(busy||dirty||Number(windowDays)!==plan.days)return;
    review(undefined);
    const name=actions[plan.action];
    const summary=number(plan.rows)+' '+units[plan.action]+' · '+bytes(plan.bytes);
    const version=generation.current;
    if(!await ask({title:'确认'+name,description:summary+'\n'+effect(plan)+(plan.action==='chat'||plan.action==='trash'||plan.action==='workflows'?'\n此操作无法撤销。':''),action:'确认'+name,destructive:!['assets','restore'].includes(plan.action)}))return;
    if(version!==generation.current)return;
    setBusy('正在执行…');
    fail('');
    try{
      const result=await request<{rows:number;bytes:number}>({op:'apply',action:plan.action,token:plan.token,confirm:true});
      if(version!==generation.current)return;
      report(name+'完成，共 '+number(result.rows)+' '+units[plan.action]+'。');
    }catch(e){fail(e instanceof Error?e.message:'处理失败，请重新核对');}
    finally{if(version===generation.current)setBusy('');}
    if(version===generation.current) {
      const status=await request<StorageOverview>({op:'overview'}).catch(()=>undefined);
      if(version===generation.current&&status)display(status);
    }
  }
  const disabled=!!busy||dirty||!!error||!!info?.pendingSwitch;
  const total=(info?.rows??[]).filter(r=>r.kind!=='assets'&&r.kind!=='trash').reduce((sum,r)=>sum+r.bytes,0);
  const rows=info?.rows??[];
  const images=rows.find(r=>r.kind==='assets');
  const bin=rows.find(r=>r.kind==='trash');
  const valid=policy&&[policy.chatDays,policy.workflowDays].every(n=>Number.isInteger(n)&&n>=1&&n<=3650);
  return <section className="storage-panel" aria-busy={!!busy} aria-label="存储用量">
    <div className="storage-summary">
      <div><small>数据库 · {info?.database||'读取中'}</small><b>{info?bytes(info.fileBytes??total):'—'}</b></div>
      <div><small>图片素材</small><b>{images?bytes(images.bytes):'—'}</b></div>
      <div><small>回收站</small><b>{bin?bytes(bin.bytes):'—'}</b></div>
    </div>
    <div className="storage-toolbar">
      <Button variant="ghost" disabled={!!busy} onClick={()=>{report('');void reload()}}><RefreshCw size={15}/>刷新用量</Button>
      <Button variant="ghost" onClick={()=>edit({chatDays:draft.chatDays,workflowDays:draft.workflowDays})}><CalendarDays size={15}/>保留期限</Button>
      <Button variant="ghost" onClick={settings}><Database size={15}/>数据库连接<ArrowRight size={14}/></Button>
    </div>
    {info?.pendingSwitch&&<p role="alert">数据库配置已变更，重启服务后才能清理。</p>}
    {dirty&&<p role="status">请先保存或撤销配置修改，再预览清理范围。</p>}
    {error&&<p role="alert">{error}</p>}
    {(busy||feedback)&&<p role="status">{busy||feedback}</p>}
    <div className="storage-rows">
      {rows.map(row=>{
        const {kind,bytes:size,rows:count,label}=row;
        const unit=kind==='assets'||kind==='trash'?'张':'条';
        const hint=kind==='chat'?'正文保留 '+info!.chatDays+' 天':kind==='workflows'?'保留 '+info!.workflowDays+' 天':kind==='assets'?'清理前检查引用':kind==='trash'?'满 7 天可永久删除':kind==='jobs'?'保留任务、回执和草稿':'仅统计';
        return <div className="storage-line" key={kind}>
          <div><strong>{label}</strong><small>{number(count)} {unit} · {hint}</small></div>
          <span>{bytes(size)}</span>
          <div className="storage-actions">
            {kind==='trash'&&<Button size="sm" variant="ghost" disabled={disabled||!count} onClick={()=>inspect('restore')}><ArchiveRestore size={14}/>还原</Button>}
            {(kind==='chat'||kind==='workflows'||kind==='assets'||kind==='trash')&&
              <Button size="sm" disabled={disabled||!count} aria-label={label+'清理预览'} onClick={()=>inspect(kind)}>清理预览</Button>}
          </div>
        </div>;
      })}
    </div>
    {info&&<small>{info.owned?'数据库显示 SQLite 文件及日志大小。':'使用外部数据库，仅统计此插件的表。'}分类大小按字段内容估算，图片按文件大小统计。删除记录后，SQLite 会复用空闲空间，文件大小可能保持不变。统计于 {date(info.measured)}。</small>}
    {preview&&<Dialog title={actions[preview.action]+'预览'} close={()=>review(undefined)}>
      <div className="stack">
        {(preview.action==='chat'||preview.action==='workflows')&&<div className="storage-range">
          <label>仅本次保留（天）<Input aria-label="仅本次保留天数" type="number" min={1} max={3650} value={windowDays}
            onInput={e=>chooseDays(e.currentTarget.value)} /></label>
          <Button disabled={!!busy||Number(windowDays)===preview.days ||!Number.isInteger(Number(windowDays))||Number(windowDays)<1||Number(windowDays)>3650}
            onClick={()=>inspect(preview.action,Number(windowDays))}>重新预览</Button>
        </div>}
        <strong>{number(preview.rows)} {units[preview.action]} · {bytes(preview.bytes)}</strong>
        <p>{effect(preview)}</p>
        {busy&&<p role="status">{busy}</p>}
        {error&&<p role="alert">{error}</p>}
        {preview.days>0&&preview.action!=='trash'&&<small>本次预览保留最近 {preview.days} 天，自动清理期限保持原设置。</small>}
        <small>{preview.rows?'请在 5 分钟内确认。执行前会重新核对范围。':'没有符合条件的数据。'}</small>
        <div className="flex justify-end gap-2">
          <Button onClick={()=>review(undefined)}>关闭</Button>
          {!!preview.rows&&<Button disabled={!!busy||Number(windowDays)!==preview.days} variant="default" onClick={()=>apply(preview)}>下一步</Button>}
        </div>
      </div>
    </Dialog>}
    {policy&&<Dialog title="保留期限" close={()=>edit(undefined)}>
      <div className="stack">
        {(['chatDays','workflowDays'] as const).map(k=><label key={k}>{k==='chatDays'?'聊天记录':'工作流执行记录'}保留天数
          <Input min={1} max={3650} type="number" value={policy[k]||''} onInput={e=>edit({...policy,[k]:Number(e.currentTarget.value)})}/>
        </label>)}
        <small>可设置 1–3650 天。聊天默认 30 天，执行记录默认 90 天。保存配置后，过期记录将按新期限自动清理。</small>
        <div className="flex justify-end gap-2"><Button onClick={()=>edit(undefined)}>取消</Button>
          <Button variant="default" disabled={!valid} onClick={()=>{update(policy);edit(undefined)}}>应用到草稿</Button>
        </div>
      </div>
    </Dialog>}
  </section>;
}
