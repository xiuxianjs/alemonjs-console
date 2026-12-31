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

// Keep text and attachments in memory only. Never put a session credential in storage.
export async function roomStorage(session:string) {
  if (!globalThis.crypto?.subtle || !session) return;
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(session));
  const storageKey='console.chat.v1.'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  const local=(key:string)=>JSON.parse(key).slice(1);
  const scoped=(ids:string[])=>JSON.stringify([session,...ids]);
  const owned=(key:string)=>JSON.parse(key)[0]===session;
  const maps=[readMarks,aliases,positions,lastRoom];
  const sets=[pinnedRooms,mutedRooms];
  try {
    const data=JSON.parse(sessionStorage.getItem(storageKey)||'null');
    if (data) {
      maps.forEach((map,i)=>{ for(const [ids,value] of data.maps[i]) if(!map.has(scoped(ids))) map.set(scoped(ids),value); });
      sets.forEach((set,i)=>{ for(const ids of data.sets[i]) set.add(scoped(ids)); });
      for(const [ids,values] of data.stars) stars.set(scoped(ids),new Set(values));
      if(data.preferences) preferences.set(session,data.preferences);
    }
  } catch { /* Private browsing may restrict storage. */ }
  return ()=>{
    try {
      sessionStorage.setItem(storageKey,JSON.stringify({
        maps:maps.map(m=>[...m].filter(([k])=>owned(k)).slice(-3000).map(([k,v])=>[local(k),v])),
        sets:sets.map(s=>[...s].filter(owned).map(local)),
        stars:[...stars].filter(([k])=>owned(k)).map(([k,v])=>[local(k),[...v]]),
        preferences:preferences.get(session)
      }));
    } catch { /* Continue with in-memory state. */ }
  };
}
