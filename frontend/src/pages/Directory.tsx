import { Loading } from '@/components/ui/skeleton';
import {readBots, readProfile, recentOverview, savedAccounts} from '@/api/viewReads';
import {BotAvatar, useAccount} from './Client';
import { ChevronDown, RefreshCw } from 'lucide-preact';
import { Avatar } from '@/components/ui/avatar';
import { useState, useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Empty } from '@/components/ui/empty';
import { contacts, type Bot, type Snapshot } from '@/api/contacts';
import { useConsole } from './shared';
import { useDelivery } from './Delivery';

import { ChatShell, RoomList } from './live-chat/ChatShell';
import { identity, lastRoom, roomStorage, pinnedRooms, aliases } from './live-chat/roomState';
import type { Row } from '@/api/contacts';

export default function Recent({ allow, initial }: { initial?: {key:string;room:Row}; allow: (title: string) => boolean | Promise<boolean> }) {
  const {account,setAccount}=useAccount();
  const [room, choose] = useState<Row | undefined>(initial?.room);
  const [deliveryStatus, reportDelivery] = useState('');
  const [roomFilter, setRoomFilter] = useState('all');
  const [categories, expandCategories] = useState(false);
  const [accountRevision, updateAccounts] = useState(0);
  const firstRead = useRef(true);
  const shouldOpen = useRef(!initial);
  const kind = 'recent';
  const { sessionId, can } = useConsole();
  const [bots, setBots] = useState<Bot[]>([]),
    [key, select] = useState(initial?.key || '');
  const [query, search] = useState(''),
    [page, go] = useState(0),
    [data, show] = useState<Snapshot>();
  const [busy, wait] = useState(false),
    [loading, load] = useState(true),
    [accountError, warnAccount] = useState(''),
    [message, notify] = useState(''),
    [version, reload] = useState(0);
  const [ready, restored] = useState(false);
  const visited=useRef(new Map<string,Row>());
  useEffect(()=>{
    let active=true, save:(()=>void)|undefined;
    const flush=()=>save?.();
    void roomStorage(sessionId).catch(()=>undefined).then(write=>{
      if(active){save=write;restored(true);}
    });
    window.addEventListener('pagehide',flush);
    return ()=>{active=false;flush();window.removeEventListener('pagehide',flush);};
  },[sessionId]);
  useEffect(()=>{
    if(room && key){
      visited.current.set(key,room);
      lastRoom.set(JSON.stringify([sessionId,key]),identity(room));
    }
  },[sessionId,key,room]);
  useEffect(()=>{if(key)setAccount(key)},[key]);
  const bot = bots.find(b => b.key === key);
  useEffect(() => {
    let alive = true;
    warnAccount('');
    void Promise.allSettled([
      readBots(sessionId, accountRevision > 0),
      savedAccounts(sessionId, accountRevision > 0)
    ]).then(([live, saved]) => {
      if (!alive) return;
      const all: Bot[] = live.status === 'fulfilled' ? [...live.value] : [];
      if (saved.status === 'fulfilled')
        for (const a of saved.value) {
          if (!all.some(b => b.Platform === a.platform && String(b.BotId) === a.botId))
            all.push({ Platform: a.platform, BotId: a.botId, key: JSON.stringify([a.platform, a.botId]), features: [], state: 'offline' });
        }
      if (live.status==='rejected' && accountRevision>0) {
        warnAccount('账号状态刷新失败，保留当前账号和会话');
        return;
      }
      // Retain the selected account and its draft if the adapter disappears mid-session.
      setBots(previous=>all.concat(previous.filter(b=>!all.some(x=>x.key===b.key))
        .map(b=>({...b,state:'offline',features:[]}))));
      select(current => current || all.find(b=>b.key===account)?.key || all[0]?.key || '');
      load(false);
      if (live.status === 'rejected' || saved.status === 'rejected') warnAccount('部分账号加载失败，请检查服务连接和存储配置');
    });
    return () => {
      alive = false;
    };
  }, [sessionId,accountRevision]);
  const scope = roomFilter==='group' || roomFilter==='user' ? roomFilter : undefined;
  const chatAccess = can('view.chat') && can('view.recent');
  useEffect(() => {
    if (!ready || !bot || !can('view.' + kind)) {
      load(false);
      return;
    }
    let active = true;
    let timer: number;
    async function update() {
      try {
        if (document.visibilityState !== 'hidden') {
          const account=JSON.stringify([sessionId,key]);
          const prefix=account.slice(0,-1)+',';
          const saved=lastRoom.get(account);
          const pinned=new Set(Array.from(pinnedRooms).filter(id=>id.startsWith(prefix)).map(id=>JSON.parse(id)[2]));
          const matchAlias=query && Array.from(aliases).some(([id,name])=>id.startsWith(prefix) && name.toLowerCase().includes(query.trim().toLowerCase()));
          const scanAll=roomFilter==='unread' || !!matchAlias;
          const batch=scanAll ? 150 : Math.min(150,(page+1)*30);
          const fetchPage=(index:number)=>contacts<Snapshot>(sessionId,kind,bot,false,matchAlias?'':query,index*batch/30,'',false,chatAccess,scope,batch);
          const reuse = firstRead.current && !version && !accountRevision && !query && !page && roomFilter === 'all';
          firstRead.current = false;
          const first = await (reuse && bot ? recentOverview(sessionId, bot, chatAccess, true) : fetchPage(0));
          const snapshot = { ...first, items: [...first.items] };
          const end=Math.ceil(snapshot.total/batch);
          const pages=scanAll ? end : Math.min(Math.ceil((page+1)*30/batch),end);
          const needed=new Set<string>(!query && !scope ? pinned : []);
          if(saved && shouldOpen.current && !query && !scope) needed.add(saved);
          for(const row of snapshot.items) needed.delete(identity(row));
          for(let i=1;i<end && active && (i<pages || needed.size);i++){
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
          show(snapshot);
          // Keep the current target while browsing pages, but honor refreshed reachability.
          choose(current=>current && (snapshot.items.find(row=>row.id===current.id && row.scope===current.scope &&
            JSON.stringify(row.destination)===JSON.stringify(current.destination)) || current));
          if (shouldOpen.current && chatAccess && snapshot.items.length && !query) {
            shouldOpen.current = false;
            const first=snapshot.items.find(x=>identity(x)===saved) ?? visited.current.get(key) ?? snapshot.items.find(x=>!!x.destination) ?? snapshot.items[0];
            choose(first);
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
  },[ready,bot,chatAccess,sessionId,page,query,version,scope,roomFilter]);
  const reset = () => {
    shouldOpen.current = true;
    setRoomFilter('all');
    expandCategories(false);
    choose(undefined);
    go(0);
    search('');
    notify('');
    reportDelivery('');
    show(undefined);
  };
  const offline = !bot || bot.routingBlocked || !['ready', 'observed'].includes(bot.state);

  const focusThread = useRef(false);
  useLayoutEffect(() => {
    if (!focusThread.current || !room) return;
    focusThread.current = false;
    document.querySelector<HTMLElement>('.live-chat-card .chat-title')?.focus({preventScroll:true});
  }, [room]);
  const [profile,identify]=useState<{name?:string;avatar?:string}>();
  useEffect(()=>{
    let current=true;
    identify(undefined);
    if(bot && !offline) void readProfile(sessionId, key, accountRevision > 0)
      .then(rows=>{if(current) identify(rows[0]);}).catch(()=>{});
    return ()=>{current=false;};
  },[sessionId,key,offline,accountRevision]);

  function enter(row:Row) {
    focusThread.current = true;
    shouldOpen.current = false;
    choose(row);
  }
  function leave() {
    shouldOpen.current = false;
    visited.current.delete(key);
    lastRoom.delete(JSON.stringify([sessionId,key]));
    choose(undefined);
    reload(n=>n+1);
  }
  const delivery = useDelivery({ bot, kind, query, pageRows: [], busy, wait, message:deliveryStatus, notify:reportDelivery });
  const rail = {
    query, roomFilter, categories, expandCategories, loading,
    setRoomFilter: (next:string)=>{ setRoomFilter(next); go(0); },
    find: (value:string)=>{go(0);search(value);},
    refreshRows: ()=>{ notify(''); updateAccounts(n=>n+1); },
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
  const showTarget = initial?.key === key && room && room.id === initial?.room.id &&
    room.scope === initial.room.scope && !page && !query && roomFilter === 'all' &&
    !recentRows.some(row => identity(row)===identity(room));
  const directory = bot && {
    bot, rows:showTarget && room ? [room,...recentRows] : recentRows,previews:data?.previews || [], total:data?.total || 0,
    page,changePage:go,offline,enabled:data?.recentEnabled ?? true
  };
  async function switchAccount(next:string){
    if(next===key||busy||!(await allow('切换机器人')))return;
    reset();
    select(next);
  }
  return (
    <Card className="live-chat-card">
      <div className='row toolbar'>
        {bot ? <>
          <details className="room-account-switch" key={key}
            onFocusOut={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))e.currentTarget.open=false}}
            onKeyDown={e=>{if(e.key==='Escape')e.currentTarget.open=false}}>
          <summary aria-label="切换机器人" title="切换机器人">
            <BotAvatar account={key} id={bot.BotId} profile={profile} />
            <b>{profile?.name || bot.BotId}</b><ChevronDown size={15}/>
          </summary>
          <div className="client-popup">
            <small>切换机器人</small>
            {bots.map(row=><button type="button" key={row.key} className="account-option"
              disabled={busy} aria-pressed={row.key===key} onClick={e=>{
                e.currentTarget.closest('details')?.removeAttribute('open');
                void switchAccount(row.key);
              }}>
              <Avatar name={row.Platform} groupId={row.key}/><span>{row.BotId}<small>{row.Platform}</small></span>
              <small>{row.key===key?'当前':row.state==='offline'?'离线':''}</small>
            </button>)}
          </div>
          </details>
        </> : <h2>聊天室</h2>}
        <NativeSelect
          aria-label='选择机器人'
          disabled={busy || !bots.length}
          value={key}
          onChange={async e => {
            const next = e.currentTarget.value;
            if (key === next) return;
            e.currentTarget.value = key;
            await switchAccount(next);
          }}
        >
          {bots.map(b => (
            <option key={b.key} value={b.key}>
              {b.key===key && profile?.name ? profile.name+' · ' : ''}{b.Platform==='onebot'?'QQ · OneBot':b.Platform} · {b.BotId}
              {['offline', 'stopped'].includes(b.state) ? '（离线）' : ''}
            </option>
          ))}
        </NativeSelect>
      </div>
      {!bot && <Button variant="ghost" disabled={busy || loading} onClick={rail.refreshRows}>
        <RefreshCw size={16}/> 刷新账号和会话
      </Button>}
      {accountError && <p className='qq-directory-status' role='alert'>{accountError}</p>}
      {message && <p className="qq-directory-status" role="status">{message}</p>}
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
      {delivery.dialogs}
    </Card>
  );
}
