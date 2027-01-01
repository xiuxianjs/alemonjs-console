import { clearIntents } from './sendIntent';
import { admin } from '@/api/console';
import type { Bot } from '@/api/contacts';
import type { Row } from '@/api/contacts';

export const identity = (row: Row) => JSON.stringify([row.scope,row.id,row.destination?.scope,row.destination?.id,row.destination?.guildId,row.destination?.topic]);
export const readMarks = new Map<string,string>();
export const pinnedRooms = new Set<string>();
export const mutedRooms = new Set<string>();
export const aliases = new Map<string,string>();
export const stars = new Map<string,Set<string>>();
export const positions = new Map<string,string>();
export const lastRoom = new Map<string,string>();
export const draftCache = new Map<string,string>();
export const preferences = new Map<string,{compact:boolean;ctrlSend:boolean}>();

type Tag = { id:string; name:string };
export type StoredDraft = { text:string; image?:string; mention?: Tag; quote?: string; timestamp?:number };
export type StoredRoom = {
  name?:string;
  pinned?:boolean;
  muted?:boolean;
  alias?:string;
  later?:string[];
  hidden?:boolean;
  stars?:string[];
  position?:string;
  draft?:StoredDraft;
  alternate?:StoredDraft;
  revision?:string;
};
type Stored = { last?:string; rows:Record<string,StoredRoom> };
export const remoteRooms = new Map<string,StoredRoom>();
export const mentionDrafts = new Map<string,Tag>();
const waiting = new Map<string,Promise<void>>();
const touched = new Map<string,number>();
const images = new Map<string,string>();
const quoteIds = new Map<string,string>();
let generation = 0;

export const activityEvent = 'console-chat-activity';

export function clearRooms() {
  generation++;
  clearIntents();
  for (const item of [readMarks, pinnedRooms, mutedRooms, aliases, stars, positions, lastRoom, draftCache, preferences,
    remoteRooms, mentionDrafts, waiting, touched, images, quoteIds]) item.clear();
  try {
    for (let i=sessionStorage.length-1;i>=0;i--) {
      const key=sessionStorage.key(i);
      if (key?.startsWith('console.chat.v1.') || key?.startsWith('console.send.')) sessionStorage.removeItem(key);
    }
  } catch {}
  window.dispatchEvent(new Event('console-clear-chat'));
}
export function rowFromId(id: string, name = ''): Row {
  const [scope,target,kind,dest,guildId,topic] = JSON.parse(id);
  return { scope, id:target, name:name||target,note:'',
    destination:kind ? {scope:kind,id:dest,guildId:guildId ?? undefined,topic:topic ?? undefined} : undefined };
}
export const localKey=(session:string,bot:Bot,row:Row)=>JSON.stringify([session,bot.key,identity(row)]);
export function lookupDraft(key:string):StoredDraft {
  return {text:draftCache.get(key)||'',image:images.get(key),mention:mentionDrafts.get(key),quote:quoteIds.get(key)};
}
export function storeLocal(key:string,draft?:StoredDraft) {
  for (const map of [draftCache,images,mentionDrafts,quoteIds]) map.delete(key);
  if (draft?.text) draftCache.set(key,draft.text);
  if (draft?.mention) mentionDrafts.set(key,draft.mention);
  if (draft?.image) images.set(key,draft.image);
  if (draft?.quote) quoteIds.set(key,draft.quote);
}
export function hasDraft(d:StoredDraft) {
  return !!(d.text || d.image || d.mention || d.quote);
}
function account(bot:Bot) {
  return {platform:bot.Platform,botId:String(bot.BotId)};
}
async function request<T>(session:string, data:unknown) {
  const token = generation;
  const result=await admin<T>(session,'chat-state','',data).catch(err=>{
    if(token===generation && [401,403].includes(err.status)) window.dispatchEvent(new Event('console-chat-denied'));
    throw err;
  });
  if (token!==generation) throw new Error('登录状态已切换');
  return result;
}
function apply(key:string, value:StoredRoom) {
  remoteRooms.set(key,value);
  if(value.alias) aliases.set(key,value.alias); else aliases.delete(key);
  if(value.pinned) pinnedRooms.add(key); else pinnedRooms.delete(key);
  if(value.muted) mutedRooms.add(key); else mutedRooms.delete(key);
  if(value.stars?.length) stars.set(key,new Set(value.stars)); else stars.delete(key);
  if(value.position) positions.set(key,value.position); else positions.delete(key);
  storeLocal(key,value.draft);
}
export async function roomStorage(session:string, bot:Bot) {
  const actor = JSON.stringify([session,bot.key]);
  const result=await request<Stored>(session,{ ...account(bot), mode:'load' });
  if (!touched.has(actor)) lastRoom.set(actor,result.last||'');
  for(const key of remoteRooms.keys()) {
    const [login,robot,id]=JSON.parse(key);
    if(login===session && robot===bot.key && !touched.has(key) && !result.rows[id]) apply(key,{});
  }
  for (const [id,row] of Object.entries(result.rows)) {
    const key = JSON.stringify([session,bot.key,id]);
    if (!touched.has(key)) apply(key,row);
  }
  return result;
}
function enqueue(session:string,bot:Bot,room:Row|undefined,mode:string,patch:Record<string,unknown>) {
  if(room?.temporary) return Promise.resolve();
  const key=room ? localKey(session,bot,room) : JSON.stringify([session,bot.key]);
  const seq=(touched.get(key) || 0)+1;
  touched.set(key,seq);
  const epoch=generation;
  const prior=waiting.get(key);
  const work=(prior ?? Promise.resolve()).catch(()=>{}).then(async()=>{
    if(epoch!==generation)return;
    const conflict=remoteRooms.get(key)?.alternate;
    if(mode==='draft' && conflict && !patch.resolve) {
      window.dispatchEvent(new CustomEvent(activityEvent,{detail:{key,conflict:true}}));
      return;
    }
    if (mode==='draft' && patch.serial) patch.base=remoteRooms.get(key)?.revision || patch.base;
    const current=await request<StoredRoom>(session,{...account(bot),room:room && {
      id:room.id,scope:room.scope,destination:room.destination,name:room.name
    },mode,patch});
    if(epoch!==generation || !room) return;
    if(mode==='draft') remoteRooms.set(key,current);
    else if(mode==='flags') {
      remoteRooms.set(key,{...remoteRooms.get(key),name:current.name,hidden:current.hidden,later:current.later});
      if(current.pinned)pinnedRooms.add(key);else pinnedRooms.delete(key);
      if(current.muted)mutedRooms.add(key);else mutedRooms.delete(key);
    }
    if(mode==='draft' && current.alternate) {
      window.dispatchEvent(new CustomEvent(activityEvent,{detail:{key,conflict:true}}));
    }
  });
  waiting.set(key,work);
  work.catch(e=>{
    if(epoch!==generation) return;
    window.dispatchEvent(new CustomEvent(activityEvent,{detail:{key,error:String(e)}}));
  }).finally(()=>{
    if(waiting.get(key)===work) waiting.delete(key);
    if(touched.get(key)===seq && epoch===generation) void work.then(()=>touched.delete(key),()=>{});
  });
  return work;
}
export function saveFlags(session:string,bot:Bot,room:Row,patch:Record<string,unknown>) {
  return enqueue(session,bot,room,'flags',patch);
}
export function saveLast(session:string,bot:Bot,room?:Row) {
  if(room?.temporary)return;
  const key=JSON.stringify([session,bot.key]);
  if(room) lastRoom.set(key,identity(room)); else lastRoom.delete(key);
  if(!room || room.scope) void enqueue(session,bot,room,'last',{});
}
export function draftRevision(key:string) { return remoteRooms.get(key)?.revision || ''; }
export function putDraft(session:string,bot:Bot,room:Row,draft:StoredDraft,resolve=false) {
  const key=localKey(session,bot,room);
  const base=draftRevision(key);
  storeLocal(key,draft);
  const patch={draft:hasDraft(draft) ? draft : null,base,resolve,serial:waiting.has(key) && !resolve};
  return enqueue(session,bot,room,'draft',patch);
}
