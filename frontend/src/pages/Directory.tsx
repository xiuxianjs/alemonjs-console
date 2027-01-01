import { Archive,type Hit } from './live-chat/Archive';
import { storeLocal, localKey, saveLast, rowFromId, remoteRooms, activityEvent } from './live-chat/roomState';
import { useWorkspaceValue } from '@/lib/workspaceState';
import { Loading } from '@/components/ui/skeleton';
import {recentOverview,viewRead} from '@/api/viewReads';
import {useAccount} from './Client';

import { Avatar } from '@/components/ui/avatar';
import { useState, useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { Card } from '@/components/ui/card';


import { Empty } from '@/components/ui/empty';
import { contacts, type Snapshot } from '@/api/contacts';
import { useConsole } from './shared';
import { useDelivery } from './Delivery';

import { ChatShell, RoomList } from './live-chat/ChatShell';
import { identity, lastRoom, roomStorage, pinnedRooms, aliases } from './live-chat/roomState';
import type { Row } from '@/api/contacts';

export default function Recent({ initial }: { initial?: {key:string;room:Row} }) {
  const {account:key,current:bot,refresh}=useAccount();
  const [room, choose] = useState<Row | undefined>(initial?.room);
  const [temporary, setTemporary] = useState<Row[]>([]);
  const sessions = useRef(temporary);
  sessions.current = temporary;
  const previous=useRef(key);
  useLayoutEffect(()=>{
    if(previous.current===key)return;
    previous.current=key;
    setTemporary([]);
    choose(initial?.key===key ? initial.room : undefined);
    show(undefined);
    shouldOpen.current=initial?.key!==key;
  },[key]);
  const [deliveryStatus, reportDelivery] = useState('');
  const [roomFilter, setRoomFilter] = useWorkspaceValue<string>('rooms.filter','all', !initial);
  const [categories, expandCategories] = useState(false);
  const [accountRevision, updateAccounts] = useState(0);
  const firstRead = useRef(true);
  const shouldOpen = useRef(!initial);
  const kind = 'recent';
  const { sessionId, can } = useConsole();
  const [query, search] = useWorkspaceValue<string>('rooms.query','', !initial),
    [page, go] = useWorkspaceValue<number>('rooms.depth',0,!initial),
    [data, show] = useState<Snapshot>();
  const [busy, wait] = useState(false),
    [loading, load] = useState(true),

    [message, notify] = useState(''),
    [version, reload] = useState(0);
  const [ready, restored] = useState(false);
  const visited=useRef(new Map<string,Row>());
  const chatAccess = can('view.chat') && can('view.recent');
  const workspace = JSON.stringify([sessionId,key,chatAccess,bot?.key]);
  const [synced, sync] = useState('');
  const [syncIssue, warn] = useState('');
  useEffect(()=>{
    if (!chatAccess) { restored(true); return; }
    if (!sessionId || !bot || !chatAccess || !key || bot.key!==key) return;
    let active = true;
    const restore = async () => {
      try {
        await roomStorage(sessionId,bot);
        if (active) warn('');
      } catch {
        if (active) warn('暂时无法同步会话，请重连后核对草稿');
      } finally {
        if (active) { sync(workspace); restored(true); }
      }
    };
    const onFailure = (e:Event) => {
      const data=(e as CustomEvent).detail;
      if(data.error) warn('会话修改还未同步 · '+data.error);
      if(data.conflict) reload(n=>n+1);
    };
    void restore();
    window.addEventListener(activityEvent,onFailure);
    window.addEventListener('online',restore);
    return ()=>{active=false;window.removeEventListener(activityEvent,onFailure);window.removeEventListener('online',restore);};
  },[workspace]);
  useEffect(()=>{
    if(room && !room.temporary && bot && bot.key===key && key && synced===workspace && chatAccess) {
      visited.current.set(key,room);
      saveLast(sessionId,bot,room);
    }
  },[sessionId,key,room && identity(room),room?.temporary,synced,workspace]);
  const scope = roomFilter==='group' || roomFilter==='user' ? roomFilter : undefined;

  useEffect(() => {
    if (!ready || (chatAccess && synced!==workspace) || !bot || !can('view.' + kind)) {
      load(false);
      return;
    }
    let active = true;
    let timer: number;
    let polling=false;
    let lastSnapshot: Snapshot | undefined;
    async function update() {
      try {
        if (document.visibilityState !== 'hidden') {
          const account=JSON.stringify([sessionId,key]);
          const prefix=account.slice(0,-1)+',';
          const saved=lastRoom.get(account);
          const pinned=new Set(Array.from(pinnedRooms).filter(id=>id.startsWith(prefix)).map(id=>JSON.parse(id)[2]));
          const matchAlias=query && Array.from(aliases).some(([id,name])=>id.startsWith(prefix) && name.toLowerCase().includes(query.trim().toLowerCase()));
          const scanAll=roomFilter==='unread' || !!matchAlias;
          const batch=scanAll ? 150 : 30;
          const fetchPage=(index:number)=>viewRead(sessionId,
            ['recent-stream',key,kind,scope,roomFilter,query,!!matchAlias,index,batch,chatAccess,version,accountRevision],
            ()=>!index && reuse && bot ? recentOverview(sessionId, bot, chatAccess, true) : contacts<Snapshot>(sessionId,kind,bot,false,matchAlias?'':query,index*batch/30,'',false,chatAccess,scope,batch), 9000
          ).load(polling);
          const reuse = firstRead.current && !version && !accountRevision && !query && !page && roomFilter === 'all';
          firstRead.current = false;
          const first = await fetchPage(0);
          const snapshot = { ...first, items: [...first.items] };
          const sameHead = polling && lastSnapshot && lastSnapshot.total===first.total &&
            first.items.every((r,i)=>lastSnapshot?.items[i] && identity(lastSnapshot.items[i])===identity(r));
          if (sameHead && lastSnapshot && !scanAll) {
            snapshot.items.push(...lastSnapshot.items.slice(batch));
            snapshot.previews=[...(first.previews??[]),...(lastSnapshot.previews??[]).slice(batch)];
          }
          const end=Math.ceil(snapshot.total/batch);
          const pages=scanAll ? end : Math.min(Math.ceil((page+1)*30/batch),end);
          const needed=new Set<string>(!query && !scope ? pinned : []);
          if(saved && shouldOpen.current && !query && !scope) needed.add(saved);
          for(const row of snapshot.items) needed.delete(identity(row));
          for(let i=1;i<end && active && (!sameHead || scanAll) && (i<pages || needed.size);i++){
            const next=await fetchPage(i);
            for(const row of next.items) needed.delete(identity(row));
            snapshot.items.push(...next.items);
            snapshot.previews=[...(snapshot.previews||[]),...(next.previews||[])];
          }
          snapshot.items=Array.from(new Map(snapshot.items.map(r=>[identity(r),r])).values());
          if(!scanAll) snapshot.items=snapshot.items.filter((row,i)=>i<(page+1)*30 || pinned.has(identity(row)) || identity(row)===saved);
          if(matchAlias){
            const needle=query.trim().toLowerCase();
            snapshot.items=snapshot.items.filter(row=>[row.id,row.name,row.note,row.destination?.topic,aliases.get(JSON.stringify([sessionId,key,identity(row)]))].join(' ').toLowerCase().includes(needle));
            snapshot.total=snapshot.items.length;
          }
          if (!active) return;
          if (page && page*30 >= snapshot.total) {
            go(Math.max(0,Math.ceil(snapshot.total/30)-1));
            return;
          }
          notify('');
          lastSnapshot=snapshot;
          polling=true;
          show(snapshot);
          // Keep the current target while browsing pages, but honor refreshed reachability.
          const observed = new Map(snapshot.items.map(item=>[identity(item),item]));
          setTemporary(list=>{
            if(!list.some(row=>observed.has(identity(row)))) return list;
            return list.filter(row=>!observed.has(identity(row)));
          });
          choose(current=>current && (observed.get(identity(current)) ?? current));
          if (shouldOpen.current && chatAccess && (snapshot.items.length || saved) && !query) {
            shouldOpen.current = false;
            const last = saved && remoteRooms.get(JSON.stringify([sessionId,key,saved]));
            const first=snapshot.items.find(x=>identity(x)===saved) ?? (saved && last ? rowFromId(saved,last.name) : undefined) ?? visited.current.get(key) ?? snapshot.items.find(x=>!!x.destination) ?? snapshot.items[0];
            if(!first)return;
            const preview = snapshot.previews?.find(row => identity(row) === identity(first))?.preview;
            choose({ ...first, preview });
          }
        }
      } catch (error) {
        if (active) notify(String(error));
      } finally {
        if (active) {
          load(false);
          timer = window.setTimeout(update,roomFilter==='unread'?30000:8000);
        }
      }
    }
    load(true);
    const resume=()=>{if(!document.hidden) reload(n=>n+1);};
    window.addEventListener('online',resume);
    document.addEventListener('visibilitychange',resume);
    timer = window.setTimeout(update,query ? 180 : 0);
    return () => {active = false; clearTimeout(timer);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);};
  },[ready,synced,workspace,bot,chatAccess,sessionId,page,query,version,scope,roomFilter]);
  const offline = !bot || bot.routingBlocked || !['ready', 'observed'].includes(bot.state);

  const focusThread = useRef(false);
  useLayoutEffect(() => {
    if (!focusThread.current || !room) return;
    focusThread.current = false;
    document.querySelector<HTMLElement>('.live-chat-card .chat-title')?.focus({preventScroll:true});
  }, [room]);
  const [archive,inspect]=useState(false);
  const [hit,jump]=useState<Hit>();
  useEffect(()=>{
    inspect(false);
    jump(undefined);
    const revoke=()=>{setTemporary([]);inspect(false);jump(undefined);choose(undefined);show(undefined);restored(false);sync('');visited.current.clear();};
    window.addEventListener('console-clear-chat',revoke);
    return ()=>{
      window.removeEventListener('console-clear-chat',revoke);
      if(bot) for (const row of sessions.current) storeLocal(localKey(sessionId,bot,row));
    };
  },[workspace]);
  function enter(row:Row) {
    if(row.temporary) {
      const roomKey=identity(row);
      const known=data?.items.find(x=>identity(x)===roomKey);
      if(known) row=known;
      else {
        const pending=row;
        setTemporary(list=>[pending,...list.filter(x=>identity(x)!==roomKey)]);
      }
      go(0);
      search('');
      setRoomFilter('all');
    }
    jump(undefined);
    focusThread.current = true;
    shouldOpen.current = false;
    choose(row);
  }
  function leave() {
    shouldOpen.current = false;
    if(!room?.temporary) {
      visited.current.delete(key);
      lastRoom.delete(JSON.stringify([sessionId,key]));
    }
    if (bot && chatAccess && !room?.temporary) saveLast(sessionId,bot);
    choose(undefined);
    reload(n=>n+1);
  }
  const delivery = useDelivery({ bot, kind, query, pageRows: [], busy, wait, message:deliveryStatus, notify:reportDelivery });
  const rail = {
    closeTemporary:(row:Row)=>{
      if(!bot || !row.temporary || busy)return;
      storeLocal(localKey(sessionId,bot,row));
      setTemporary(list=>list.filter(item=>identity(item)!==identity(row)));
      if(room && identity(room)===identity(row)) leave();
    },
    openArchive:chatAccess ? ()=>inspect(true) : undefined,
    anchor:hit?.key,
    query, roomFilter, categories, expandCategories, loading,
    setRoomFilter: (next:string)=>{ setRoomFilter(next); go(0); },
    find: (value:string)=>{go(0);search(value);},
    refreshRows: ()=>{ notify(''); refresh(); updateAccounts(n=>n+1); },
    direct: delivery.sendRecent,
    updated:data?.updatedAt || 0,
    partial:!!data?.partial
  };
  useEffect(()=>{
    if (!initial || !data || room?.id !== initial.room.id) return;
    document.querySelector<HTMLTextAreaElement>('.chat-editor [aria-label="消息内容"]')?.focus({preventScroll:true});
  },[!!data]);
  const recentRows = data?.items ?? [];
  // Keep an unsent contact visible until the server returns its first message.
  const showTarget = initial?.key === key && room && identity(room) === identity(initial.room) && !page && !query && roomFilter === 'all' &&
    !recentRows.some(row => identity(row)===identity(room));
  const listed=showTarget && room ? [room,...recentRows] : recentRows;
  const listedIds = new Set(listed.map(identity));
  const local = temporary.filter(item=>!listedIds.has(identity(item)));
  const directory = bot && {
    bot, rows:[...local,...listed],previews:data?.previews || [], total:data?.total || 0,
    page,changePage:go,offline,enabled:data?.recentEnabled ?? true
  };
  return (
    <Card className="live-chat-card">
      {message && <p className="qq-directory-status" role="status">{message}</p>}
      {syncIssue && <p className="qq-directory-status" role="status">{syncIssue}<button onClick={()=>warn('')} aria-label="关闭同步提示">×</button></p>}
      {deliveryStatus && <p className="qq-directory-status" role="status">{deliveryStatus}
        <button type="button" aria-label="关闭发送提示" onClick={()=>reportDelivery('')}>×</button>
      </p>}
      {!bot && loading && <Loading>正在读取账号…</Loading>}
      {!bot && !loading && <Empty>暂无账号，请连接机器人。</Empty>}
      {directory && (room && chatAccess && data ?
        <ChatShell key={JSON.stringify([sessionId,key])}
          {...directory} room={room} rail={rail} choose={enter} back={leave}
          compose={(paste,draft)=>delivery.sendRecent(room,paste,draft)} />
        : <div className="qq-live-shell" data-rail="true">
          <RoomList key={key} {...directory} {...rail} sending={busy} switchRoom={enter}/>
          <section className="qq-welcome">
            <Avatar name={bot?.Platform || '机器人'} />
            <h3>{loading && !data ? '正在读取会话…' : data?.items.length ? '选择左侧会话' : '暂无会话'}</h3>
            <small>{chatAccess ? '通过搜索查找联系人或群聊' : '选择会话查看详情'}</small>
          </section>
        </div>)}
      {bot && chatAccess && <Archive key={workspace} bot={bot} open={archive} close={()=>inspect(false)} go={result=>{
        enter(result.room);
        jump(result);
        inspect(false);
      }}/>}
      {delivery.dialogs}
    </Card>
  );
}
