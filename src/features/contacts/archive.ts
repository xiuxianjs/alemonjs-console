import { historyDays } from '../../app/config.js';
import { check } from 'alemonjs/panel';
import { Op } from 'sequelize';
import { sql, write } from '../../infrastructure/sql.js';
import { account, owner, type Account } from '../../infrastructure/storage.js';
import type { Address } from './chat.js';

type Gap = { start:number; end?:number; reason:string };
type Health = {
  online?:boolean; lastSuccess?:number; failedAt?:number; failures:number;
  degraded?:boolean; gaps:Gap[]; repaired?:number; pending:string[]; unstable?:number;
};
const fallback=new Map<string,Health>();
const retention=()=>historyDays('chatDays')*86400000;

async function readHealth(id:string):Promise<Health> {
  const current=fallback.get(id);
  if(current && !current.degraded) return current;
  const row=await (await sql()).chatHealth.findByPk(id);
  const saved:Health=row ? JSON.parse(String(row.get('payload'))) : {failures:0,gaps:[],pending:[]};
  if(current) {
    saved.pending=[...new Set([...saved.pending,...current.pending])];
    saved.failures+=current.failures;
    saved.failedAt=current.failedAt;
    saved.gaps.push(...current.gaps);
    fallback.set(id,saved);
  }
  return saved;
}
async function persist(id:string,state:Health) {
  fallback.set(id,state);
  if(state.degraded) return;
  await (await sql()).chatHealth.upsert({id,payload:JSON.stringify(state)});
  fallback.delete(id);
}
export async function captured(a:Account,stable:boolean,transaction:import('sequelize').Transaction) {
  const id=owner(a);
  const state=await readHealth(id);
  const next={...state,lastSuccess:Date.now()};
  if(next.pending.length) next.pending=next.pending.filter(data=>{
    const {observed}=JSON.parse(data);
    if(observed>=Date.now()-retention()) return true;
    next.gaps.push({start:observed,end:Date.now(),reason:'待补记录已过期'});
    return false;
  });
  if(!stable) next.unstable=(state.unstable||0)+1;
  next.gaps=next.gaps.filter(gap=>!gap.end || gap.end>Date.now()-retention()).slice(-100);
  await (await sql()).chatHealth.upsert({id,payload:JSON.stringify(next)},{transaction});
  if(fallback.has(id)) fallback.set(id,next);
}
export async function failed(a:Account,data:string) {
  const id=owner(a);
  let state:Health;
  try {state=await readHealth(id);}
  catch {state=fallback.get(id) || {degraded:true,failures:0,gaps:[],pending:[]};}
  state.failures++;
  state.failedAt=Date.now();
  if(state.pending.length<50 && data.length<100000 && !state.pending.includes(data)) state.pending.push(data);
  else if(!state.pending.includes(data)) state.gaps.push({start:Date.now(),end:Date.now(),reason:'写入失败且缓存已满'});
  state.gaps=state.gaps.slice(-100);
  await persist(id,state);
}
const connected=new Map<string,boolean>();
export function forgetConnections() { connected.clear(); }
export function connection(a:Account,ready:boolean) {
  const id=owner(a);
  if(connected.get(id)===ready)return;
  connected.set(id,ready);

  void write(async()=>{
    const state=await readHealth(id);
    if(ready && state.online===true && state.lastSuccess && !state.gaps.some(x=>!x.end)) {
      state.gaps.push({start:state.lastSuccess,reason:'采集进程重新启动，期间覆盖情况未知'});
    }
    state.online=ready;
    if(!ready && !state.gaps.some(x=>!x.end)) state.gaps.push({start:Date.now(),reason:'连接中断，平台未提供历史补拉'});
    if(ready) for(const gap of state.gaps) if(!gap.end) gap.end=Date.now();
    state.gaps=state.gaps.filter(x=>!x.end || x.end>Date.now()-retention()).slice(-100);
    await persist(id,state);
  }).then(()=>ready ? repair(a) : undefined).catch(()=>connected.delete(id));
}
export async function repair(a:Account) {
  const id=owner(a);
  const { replay }=await import('./chat.js');
  return write(async()=>{
    const state=await readHealth(id);
    for(const data of [...state.pending]) {
      if(JSON.parse(data).observed<Date.now()-retention()) {
        state.gaps.push({start:JSON.parse(data).observed,end:Date.now(),reason:'待补记录已过期'});
      } else {
        try { await replay(data); } catch {break;}
      }
      const current=await readHealth(id);
      state.lastSuccess=current.lastSuccess;
      state.pending.shift();
      state.repaired=Date.now();
      await persist(id,state);
    }
  });
}
type Search={filter?:string;platform?:string;botId?:string;retry?:boolean;query?:string;cursor?:string};
export async function archive(input:Search,authorize:()=>void,preferences?:import('./continuity.js').Archive) {
  authorize();
  const a=account(input);
  const id=owner(a);
  if(input.retry) {authorize(); await repair(a);}
  const {chatRooms,chatMessages,chatIncoming}=await sql();
  const {pending,...health}=await readHealth(id);
  const since=Date.now()-retention();
  const rooms=await chatRooms.findAll({where:{account:id,updated:{[Op.gte]:since}}});
  const addresses=new Map(rooms.map(row=>[String(row.get('id')),JSON.parse(String(row.get('address'))) as Address]));
  // Legacy rows only have a digest. Reconstruct known addresses without guessing the target.
  const {read}=await import('../../infrastructure/storage.js');
  const {roomKey}=await import('./chat.js');
  const names=new Map<string,string>();
  for(const kind of ['recent','friends','groups'] as const) {
    authorize();
    for(const item of (await read(a,kind)).items) {
      const scope=item.scope || (kind==='friends'?'user':kind==='groups'?'group':undefined);
      if(!scope)continue;
      const room={...a,scope,id:item.id,destination:item.destination};
      const key=roomKey(room);
      if(!addresses.has(key))addresses.set(key,room);
      if(item.name)names.set(key,item.name);
    }
  }
  const filter=input.filter||'all';
  const selected=new Set<string>();
  if(filter==='stars'||filter==='later') {
    for(const row of Object.values(preferences?.rows||{})) for(const key of row[filter]||[])selected.add(key);
  }
  const results=[];
  check(!input.query || (typeof input.query==='string' && input.query.length<=128),'搜索词最多 128 字');
  const term=String(input.query||'').trim().toLowerCase();
  let cursor=String(input.cursor||'');
  check(!cursor || /^\d{13}-[a-f0-9]{64}$/.test(cursor),'无效检索位置');
  let more=!!addresses.size;
  for(let page=0;page<10 && more;page++) {
    authorize();
    const [at,key]=cursor.split('-');
    const rows=await chatMessages.findAll({
      where:{room:[...addresses.keys()],at:{[Op.gte]:since},...(cursor && {
        [Op.or]:[{at:{[Op.lt]:Number(at)}},{at:Number(at),id:{[Op.lt]:key}}]
      })},order:[['at','DESC'],['id','DESC']],limit:101
    });
    more=rows.length>100;
    const mentions=filter==='mentions' ? new Set((await chatIncoming.findAll({
      where:{room:[...addresses.keys()],id:rows.map(r=>r.get('id')),mentioned:1},attributes:['id']
    })).map(r=>String(r.get('id')))) : undefined;
    for(const row of rows.slice(0,100)) {
      const address=addresses.get(String(row.get('room')))!;
      const data=JSON.parse(String(row.get('body')));
      cursor=row.get('at')+'-'+row.get('id');
      const name=names.get(String(row.get("room")))||address.id;
      if((filter==='stars'||filter==='later')&&!selected.has(cursor))continue;
      if(mentions&&!mentions.has(String(row.get('id'))))continue;
      if(filter==='media'&&!data.media?.length)continue;
      if(filter==='links'&&!/https?:\/\/[^\s]+/i.test(data.text))continue;
      if(![address.id,name,data.text,data.name,data.sender].some(x=>String(x).toLowerCase().includes(term)))continue;
      results.push({room:{scope:address.scope,id:address.id,name,destination:address.destination,note:''},
        media:filter==='media'?data.media:undefined,key:cursor,at:Number(row.get('at')),name:data.name,text:data.text.slice(0,filter==='links'?16000:160)});
      if(results.length===30) {more=true;break;}
    }
    if(results.length===30) break;
  }
  authorize();
  return {days:historyDays('chatDays'),health:{...health,pending:pending.length},results,cursor:more?cursor:''};
}
