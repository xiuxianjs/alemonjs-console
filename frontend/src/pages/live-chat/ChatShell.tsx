import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { useListPosition } from '@/lib/workspaceState';
import { WindowRows, More } from '@/components/ui/continuous';
import { ImageSource, inlineFile, inlineImage } from '../InlineImage';
import { invalidateRoomPreview } from '@/api/viewReads';
import { Loading } from '@/components/ui/skeleton';
import { identity, preferences, readMarks, mutedRooms, aliases, pinnedRooms, stars, draftCache, positions } from './roomState';
import { ReachInfo, type ChatDraft } from '../Delivery';
import { lazy, Suspense } from 'preact/compat';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Info, BellOff, Users, UserRound, Hash, Scissors, Plus, MoreHorizontal, Settings2, BookImage, Pin, Star, AtSign, ListFilter, ArrowLeft, Send, Layers, Search, History, RefreshCw, Smile, ClipboardPaste, Copy, Quote, X, ArrowDown, Image as ImageIcon } from 'lucide-preact';
import { admin } from '@/api/console';
import type { Bot, Row } from '@/api/contacts';
import { Button } from '@/components/ui/button';
import { useConsole, Picture, Upload, Dialog } from '../shared';
import { Avatar } from '@/components/ui/avatar';
import { FacePanel } from './FacePanel';
import { contacts, type Snapshot } from '@/api/contacts';
import { ManagementLinks, RoomPanel, PersonProfile } from './RoomPanel';
import { HistoryWindow, type Category } from './HistoryWindow';
import './chat.css';
import { useDraft } from '../drafts';
import { pushNotice } from '../PushHistory';

type Attachment = { label: string; url?: string; asset?: string };
export type Message = { avatar?: string; media?: Attachment[]; key: string; at: number; name: string; sender: string; text: string; mine: boolean };
type HistoryPage = { items: Message[]; more: boolean };
type Props = {
  rail: RailControls;
  room: Row;
  bot: Bot;
  rows: Row[];
  previews: Row[];
  page: number;
  total: number;
  changePage: (page: number) => void;
  choose: (room: Row) => void;
  back: () => void;
  compose: (paste?: boolean, draft?:ChatDraft) => void;
  offline: boolean;
  enabled: boolean;
};
const day = (at: number) => new Date(at).toLocaleDateString('zh-CN');
function shortTime(at: number) {
  return new Date(at).toLocaleString('zh-CN', day(at) === day(Date.now())
    ? { hour:'2-digit', minute:'2-digit' } : { month:'numeric',day:'numeric' });
}
const visits = new Map<string,Row[]>();
type Member = { id: string; name: string };
const mentionDrafts = new Map<string, Member>();

const formatTime = (at: number) => day(at) === day(Date.now()) ? shortTime(at) : new Date(at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

const GroupConsole = lazy(() => import('../GroupAdmin'));

type RailControls = {
  query: string;
  find: (value:string) => void;
  roomFilter: string;
  setRoomFilter: (value:string) => void;
  categories:boolean;
  expandCategories:(value:boolean)=>void;
  direct: (row:Row)=>void;
  loading:boolean;
  updated:number;
  refreshRows:()=>void;
  partial:boolean;
};
export type RailProps = { syncFlags?:()=>void; hiddenThread?:boolean } &  Omit<Props,'rail'|'compose'|'room'|'choose'|'back'> & RailControls & {
  room?:Row;
  sending:boolean;
  switchRoom:(row:Row)=>void;
  compose?:()=>void;
};
const mediaIcons: Record<string,string> = {
  图片:'🖼️', 照片:'🖼️', 文件:'📎', 视频:'🎬', 语音:'🎤', 动画表情:'🙂', 表情:'🙂'
};

function scopeName(row:Row) {
  return row.destination?.scope==='direct' ? '频道私信' : row.destination?.scope==='channel' ? '文字频道' : row.scope==='user' ? '私聊' : '群聊';
}

function RoomInfo({row, title, close, send, updated, total, partial, sending}:{
  row:Row; title:string; close:()=>void; send?:(()=>void);
  updated:number; total:number; partial:boolean; sending:boolean;
}) {
  return <Dialog title={title} close={close}>
    <section className="qq-session-info">
      <strong>{row.name || row.id}</strong>
      <p>{scopeName(row)} · {row.id}</p>
      {row.note && <p>备注 · {row.note}</p>}
      {row.destination?.topic && <p>话题 · {row.destination.topic}</p>}
      <p>最近记录 {row.lastSeen ? new Date(row.lastSeen).toLocaleString() : '暂无'} · {row.count ?? 0} 次</p>
      <ReachInfo row={row} privateChat={row.scope==='user'}/>
      {!row.destination && <p>缺少明确的发送目标，仅供查看</p>}
      <small>列表更新时间 {updated ? new Date(updated).toLocaleString() : '未知'} · {total} 条{partial ? ' · 本地名单可能包含历史或手动条目' : ''}</small>
      {send && <Button disabled={sending} onClick={()=>{close();send();}}>发送消息</Button>}
    </section>
  </Dialog>;
}

export function RoomList({syncFlags,hiddenThread,room,bot,rows,previews,page,total,changePage,offline,enabled,sending,switchRoom,compose,
  query,find,roomFilter,setRoomFilter,categories,expandCategories,direct,loading,updated,partial,refreshRows}:RailProps) {
  const {sessionId,can} = useConsole();
  const [menu,openMenu]=useState<Row>();
  const hold=useRef(0);
  const held=useRef(false);
  const cancelHold=()=>window.clearTimeout(hold.current);
  useEffect(()=>cancelHold,[]);
  const [inspected,inspectRow] = useState<Row>();
  const info = inspected && (rows.find(row=>identity(row)===identity(inspected)) ?? inspected);
  function canSend(row:Row) {
    return !offline && !!row.scope && !!row.destination && !row.server && !row.reach?.blockedReason &&
      can('push.createPush') && bot.features.includes(row.scope==='user'?'sendUser':'sendGroup');
  }
  const activate = (row: Row) => {
    if (can('view.chat') && can('view.recent')) switchRoom(row);
    else inspectRow(row);
  };

  const [adding, setAdding] = useState(false);
  const [directoryOpen, openDirectory] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const region=scroll.current;
    if (!region) return;
    const active=region.querySelector<HTMLElement>('.chat-room[aria-pressed="true"]');
    if (!active) region.scrollTop=0;
    else {
      const bounds=region.getBoundingClientRect(), row=active.getBoundingClientRect();
      if (row.top < bounds.top) region.scrollTop += row.top - bounds.top;
      else if (row.bottom > bounds.bottom) region.scrollTop += row.bottom - bounds.bottom;
    }
  },[roomFilter,query,room && identity(room)]);
  useListPosition(scroll,'rooms.'+roomFilter,!!rows.length && !query);
  const [found, results] = useState<Row[]>([]);
  const [lookupError, lookupFailed] = useState('');
  const [lookupBusy, looking] = useState(false);
  const searchBox = useRef<HTMLDivElement>(null);
  const recentTag = JSON.stringify([sessionId,bot.key]);
  const [lastRooms, rememberRooms] = useState(() => visits.get(recentTag) || []);
  const match = query.trim();
  useEffect(()=>{
    if (!directoryOpen && !adding) return;
    const close = (e:Event) => {
      if (e.target instanceof Node && !searchBox.current?.contains(e.target)) { openDirectory(false); setAdding(false); }
    };
    document.addEventListener('pointerdown',close);
    return ()=>document.removeEventListener('pointerdown',close);
  },[directoryOpen,adding]);
  useEffect(()=>{
    if (!directoryOpen || !match) {
      lookupFailed('');
      looking(false);
      return;
    }
    let active=true;
    results([]);
    lookupFailed('');
    looking(true);
    const timer=setTimeout(()=>{
      const sources = roomFilter==='user' ? ['friends'] : roomFilter==='group' ? ['groups'] : ['friends','groups'];
      const scopes = ['recent', ...sources.filter(k=>can('view.'+k))];
      void Promise.allSettled(scopes.map(k=>contacts<Snapshot>(sessionId,k,bot,false,match,0,'',false,false,k==='recent' && (roomFilter==='user'||roomFilter==='group') ? roomFilter : undefined)))
      .then(pages=>{
        if (!active) return;
        const unique=new Map<string,Row>();
        for(const row of rows){
          const name=aliases.get(JSON.stringify([sessionId,bot.key,identity(row)]));
          if(name?.toLowerCase().includes(match.toLowerCase())) unique.set(identity(row),row);
        }
        for (const [i,part] of pages.entries()) {
          if (part.status!=='fulfilled') continue;
          for (const item of part.value.items) {
            const scope = item.scope || (scopes[i]==='friends' ? 'user' : 'group');
            if (['group','user'].includes(roomFilter) && roomFilter!==scope) continue;
            if (scopes[i] !== 'recent' && (!item.destination || item.server)) continue;
            const row={...item,scope} as Row;
            if(!unique.has(identity(row))) unique.set(identity(row),row);
          }
        }
        results([...unique.values()]);
        if (pages.some(p=>p.status==='rejected')) lookupFailed('部分搜索来源暂时不可用');
        looking(false);
      });
    },220);
    return () => { active=false; clearTimeout(timer); };
  },[match,directoryOpen,sessionId,bot.key,roomFilter]);
  const suggestions = match ? found : lastRooms.filter(row=>!['group','user'].includes(roomFilter) || roomFilter===row.scope);
  function startRoom(scope:string) {
    setAdding(false);
    expandCategories(true);
    setRoomFilter(scope);
    find('');
    searchBox.current?.querySelector('input')?.focus();
  }
  const [highlight, selectResult] = useState(0);
  useEffect(() => selectResult(0), [match, directoryOpen]);
  useEffect(() => {
    if (directoryOpen) searchBox.current?.querySelector('.qq-result.is-current')?.scrollIntoView({block:'nearest'});
  }, [highlight, directoryOpen]);
  function openResult(row:Row) {
    const recent = [row,...lastRooms.filter(x=>identity(x)!==identity(row))].slice(0,8);
    visits.set(recentTag,recent);
    rememberRooms(recent);
    openDirectory(false);
    find('');
    activate(row);
  }

  useEffect(() => {
    for (const row of previews) {
      const id = JSON.stringify([sessionId, bot.key, identity(row)]);
      if (row.preview && !readMarks.has(id)) readMarks.set(id,row.preview.key);
    }
    if(enabled && can('view.chat')) for(const row of rows){
      const id=JSON.stringify([sessionId,bot.key,identity(row)]);
      if(!readMarks.has(id))readMarks.set(id,row.preview?.key || '');
    }
    while (readMarks.size > 5000) readMarks.delete(readMarks.keys().next().value!);
  }, [sessionId, bot.key, previews,rows,enabled]);
  const byId = new Map(previews.map(row => [identity(row),row.preview]));
  const selected = room && identity(room);
  const roomId = JSON.stringify([sessionId,bot.key,selected]);
  const entries = rows.map(row => {
    const id = identity(row);
    const key = JSON.stringify([sessionId, bot.key, id]);
    const preview = enabled ? byId.get(id) ?? row.preview : undefined;
    const prior = readMarks.get(key);
    return { ...row, alias: aliases.get(key), muted: mutedRooms.has(key), preview, pinned: pinnedRooms.has(key), draft: key !== roomId && (draftCache.get(key) || mentionDrafts.get(key)?.name),
      changed: (hiddenThread || selected!==id) && prior!==undefined && preview && !preview.mine && prior < preview.key };
  });
  const unreadCount = entries.filter(x=>x.changed).length;
  const list = entries.filter(row => roomFilter === 'all' || row.scope === roomFilter || (roomFilter === 'unread' && row.changed))
    .filter(row => !match || [row.alias,row.name,row.note,row.id,row.destination?.topic,row.preview?.text].join(' ').toLowerCase().includes(match.toLowerCase()))
    .sort((a,b) => Number(b.pinned) - Number(a.pinned) || (b.preview?.at || b.lastSeen || 0) - (a.preview?.at || a.lastSeen || 0));

  useEffect(()=>{
    function escape(e:KeyboardEvent){
      if(e.key==='Escape' && !document.querySelector('dialog[open]')){setAdding(false);openDirectory(false);}
    }
    document.addEventListener('keydown',escape);
    return ()=>document.removeEventListener('keydown',escape);
  },[]);
  return (
      <aside className="qq-live-sidebar" aria-label="当前页会话" aria-busy={loading}>
        <div className="qq-directory-head" ref={searchBox}>
          <button data-filtered={roomFilter!=="all"} aria-label="展开会话分类" className="room-filter-button" title="筛选会话" aria-expanded={categories} onClick={() => { setAdding(false); openDirectory(false); expandCategories(!categories); }}><ListFilter size={15} /></button>
          <label className="chat-search"><Search size={16} />
          <input type="search" aria-label="搜索会话" placeholder={roomFilter==='group'?'搜索群名或群号':roomFilter==='user'?'搜索好友或账号':'搜索会话、备注或 ID'} value={query} maxLength={128}
            onFocus={() => { setAdding(false); openDirectory(true); }} onClick={()=>openDirectory(true)}
            onKeyDown={e=>{
              if(e.key==='Escape'){ e.preventDefault(); openDirectory(false); e.currentTarget.blur(); }
              if (e.isComposing) return;
              if ((e.key==='ArrowDown' || e.key==='ArrowUp') && suggestions.length) {
                e.preventDefault();
                openDirectory(true);
                selectResult((highlight + (e.key==='ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length);
              }
              if(e.key==='Enter' && directoryOpen && suggestions.length && (!match || !lookupBusy)){
                e.preventDefault(); openResult(suggestions[highlight] || suggestions[0]);
              }
            }}
            onInput={e => { find(e.currentTarget.value); results([]); openDirectory(true); }} />
          </label>
          <button className="qq-add" aria-label="会话快捷操作" aria-expanded={adding} title="更多操作" disabled={sending}
            onClick={() => { openDirectory(false); setAdding(!adding); }}><Plus size={17}/></button>
          {adding && <div className="qq-room-tools qq-actions">
            <button onClick={()=>{setAdding(false);expandCategories(true);setRoomFilter('all');find('');}}><Layers size={16}/>全部会话</button>
            <button onClick={()=>startRoom('user')}><UserRound size={16}/>发起私聊</button>
            <button onClick={()=>startRoom('group')}><Users size={16}/>查找群聊</button>
            {room && compose && canSend(room) && <button onClick={()=>{ setAdding(false); compose(); }}><Send size={16}/>气泡设计器</button>}
          </div>}
          {directoryOpen && <div className="qq-lookup" onKeyDown={event=>{ if(event.key==='Escape') openDirectory(false); }}>
            <header>{match ? '匹配会话' : '最近搜索'}
              {!match && !!lastRooms.length && <button aria-label="清空最近搜索" onClick={()=>{ visits.delete(recentTag);rememberRooms([]); }}>清空</button>}
            </header>
            {match && lookupBusy && <small>正在搜索…</small>}
            {match && lookupError && <small>{lookupError}</small>}
            {suggestions.map((row,index)=><button key={identity(row)} className={index===highlight ? 'qq-result is-current' : 'qq-result'} disabled={sending} onClick={()=>openResult(row)}>
              <Avatar name={row.name || row.id} groupId={row.scope==='group' ? row.id : undefined} />
              <span className="truncate">{aliases.get(JSON.stringify([sessionId,bot.key,identity(row)])) || row.name || row.id}</span>
            </button>)}
            {!match && !suggestions.length && <small>选择搜索结果后显示在这里</small>}
            {match && !lookupBusy && !found.length && <small>没有匹配的会话</small>}
            <button className="qq-result" onClick={()=>{openDirectory(false); expandCategories(true);setRoomFilter('all');}} disabled={sending}>
              <i><Search size={17}/></i><span>查看全部匹配会话<small>按名称、备注或 ID 搜索，向下滚动加载更多</small></span>
            </button>
          </div>}
        </div>
        <div hidden={!categories && roomFilter === "all"} className="room-filters" role="group" aria-label="会话分类">
          {[['all','全部'],['group','群聊'],['user','私聊'],['unread','未读']].map(([key,label]) =>
            <button key={key} aria-pressed={roomFilter === key} onClick={() => setRoomFilter(key)}>{label}{key==='unread' && unreadCount>0 ? ' '+unreadCount : ''}</button>
          )}
        </div>
        {!enabled && <small className="qq-recent-off">会话记录已关闭，可在插件配置中开启最近会话。</small>}
        <div className="room-sync">
          <span>{bot.routingBlocked ? '仅查看' : offline ? '离线' : bot.state === 'observed' ? '收到事件' : '在线'}</span>
          <small>{!enabled && '记录暂停 · '}{updated ? '最近同步 ' + new Date(updated).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}) : '暂未同步'}</small>
          <Button variant="ghost" aria-label="刷新账号和会话" title="刷新账号和会话" disabled={sending || loading} onClick={refreshRows}><RefreshCw size={15}/></Button>
        </div>
        <div className="chat-rooms" ref={scroll}>
          {<WindowRows scope={"live-chat/ChatShelllist:"+(roomFilter)} estimate={62} rows={list} render={row => {
            const id = identity(row);
            const name = row.alias || row.name || row.id;
            const summary = row.preview?.text || row.note || row.destination?.topic ||
              (row.destination ? scopeName(row) + ' · ' + row.id : '仅查看 · ' + row.id);
            const preview = summary.replace(/^([^：]{1,60}：)?\[(图片|照片|文件|视频|语音|动画表情|表情)\]/,
              (_,sender:string,kind:string)=>(sender || '')+mediaIcons[kind]+' ');
            const last = row.preview?.at || row.lastSeen;
            return (
              <div key={id} className="qq-room-entry" data-current={selected === id}>
              <button className="chat-room" aria-pressed={selected === id} disabled={sending}
                onContextMenu={e=>{e.preventDefault();cancelHold();openMenu(row);}}
                onPointerDown={e=>{
                  held.current=false;
                  if(e.pointerType==='touch') hold.current=window.setTimeout(()=>{held.current=true;openMenu(row);},500);
                }}
                onPointerMove={cancelHold} onPointerCancel={cancelHold} onPointerUp={cancelHold}
                onClick={()=>{if(!held.current) activate(row);held.current=false;}} title={name+" · "+scopeName(row)+" · "+row.id}>
                <Avatar name={name} groupId={row.scope === 'group' ? row.id : undefined}
                  appId={bot.Platform === 'qq-bot' ? String(bot.BotId) : undefined}
                  openId={row.scope === 'user' ? row.id : undefined} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1">
                    {row.pinned && <Pin size={13} aria-label="已置顶" />}
                    <span className="qq-scope" aria-label={scopeName(row)} title={scopeName(row)}>
                      {row.scope==='user' ? <UserRound size={12}/> : row.destination?.scope==='channel' ? <Hash size={12}/> : <Users size={12}/>}
                    </span>
                    <b className="min-w-0 flex-1 truncate" title={name}>{name}</b>
                    {!!last && <time title={new Date(last).toLocaleString()}>{shortTime(last)}</time>}
                  </span>
                  <span className="flex min-w-0 items-center gap-1">
                    <small className="truncate" title={summary}>{row.draft ? <span className="text-destructive">[草稿] {row.draft}</span> :
                      preview}</small>
                    {row.muted && <BellOff size={13} aria-label="消息免打扰" />}
                    {row.changed && !row.muted && <i aria-label="有新消息" className="ml-auto size-2 shrink-0 rounded-full bg-primary" />}
                  </span>
                </span>
              </button>
              <div className="qq-row-shortcuts">
                <button aria-label={'更多操作 · '+name} title="更多操作" onClick={()=>openMenu(row)}><MoreHorizontal size={16}/></button>
              </div>
              </div>
            );
          }}/>}
          {!list.length && loading && <Loading>正在读取会话…</Loading>}
          {!list.length && !loading && <div className="p-3 text-sm text-muted-foreground">
            <p>{match?'没有匹配的会话':roomFilter==='unread'?'暂无未读会话':'暂无会话'}</p>
            {(match || roomFilter!=='all') && <Button variant="ghost" onClick={() => {
              find(''); setRoomFilter('all'); expandCategories(false); openDirectory(false);
            }}>查看全部会话</Button>}
          </div>}
          {roomFilter!=='unread' && (page+1)*30<total && <More token={page} paused={loading} load={()=>changePage(page+1)}/>}
          {partial && <small>仅显示已同步的会话</small>}
        </div>
        {menu && <Dialog title={menu.name || menu.id} close={()=>openMenu(undefined)}>
          <div className="room-options">
            {([['置顶会话','取消置顶',pinnedRooms],['消息免打扰','恢复消息提醒',mutedRooms]] as const).map(([label,undo,set])=>{
              const key=JSON.stringify([sessionId,bot.key,identity(menu)]);
              return <Button variant="ghost" key={label} onClick={()=>{
                if(set.has(key)) set.delete(key); else set.add(key);
                syncFlags?.(); openMenu(undefined);
              }}>{set.has(key)?undo:label}</Button>
            })}
            {menu.preview && <Button variant="ghost" onClick={()=>{
              readMarks.set(JSON.stringify([sessionId,bot.key,identity(menu)]),menu.preview!.key);
              openMenu(undefined);
            }}>标记为已读</Button>}
            <Button variant="ghost" aria-label={'会话详情 · '+menu.name} onClick={()=>{inspectRow(menu);openMenu(undefined);}}>会话详情</Button>
            {canSend(menu) && <Button aria-label={'发送消息 · '+menu.name} disabled={sending} onClick={()=>{openMenu(undefined);direct(menu);}}>快捷发送</Button>}
          </div>
        </Dialog>}
        {info && <RoomInfo row={info} title="会话详情" close={()=>inspectRow(undefined)}
          {...{updated,total,partial,sending}} send={canSend(info) ? ()=>direct(info) : undefined} />}
      </aside>
  );
}

// The list belongs to the account. Only the conversation owns message history,
// attachments and its draft guard; switching conversations must not remount the list.
export function ChatShell(props: Props) {
  const {sessionId} = useConsole();
  const { bot, room, rail, rows, previews, page, total, changePage, offline, enabled, compose } = props;
  const [compact, setCompact] = useState(() => preferences.get(sessionId)?.compact ?? false);
  const [sending, wait] = useState(false);
  const [railVisible, displayRail] = useState(false);
  const [, invalidate] = useState(0);
  const syncFlags = () => invalidate(n => n + 1);
  const switchRef = useRef<(row: Row) => void>(() => {});
  return (
    <div className={compact ? "qq-live-shell chat-compact" : "qq-live-shell"} data-rail={railVisible}>
      <RoomList hiddenThread={railVisible} syncFlags={syncFlags} switchRoom={row => switchRef.current(row)}
        {...{bot,room,rows,previews,page,total,changePage,offline,enabled,sending,compose}} {...rail}/>
      <Conversation key={identity(room)} {...props} {...{compact,setCompact,sending,wait,railVisible,displayRail,syncFlags,switchRef}} />
    </div>
  );
}

type ConversationProps = Props & {
  compact: boolean;
  setCompact: (next: boolean) => void;
  sending: boolean;
  wait: (next: boolean) => void;
  railVisible: boolean;
  displayRail: (next: boolean) => void;
  syncFlags: () => void;
  switchRef: {current: (row: Row) => void};
};

function Conversation({ rail, room, bot, rows, total, choose, back, compose, offline, enabled,
  compact, setCompact, sending, wait, railVisible, displayRail, syncFlags, switchRef }: ConversationProps) {
  const { sessionId, can } = useConsole();
  const [messages, setMessages] = useState<Message[]>([]);
  const [more, setMore] = useState(false);
  const [error, report] = useState('');
  const [loading, load] = useState(true);
  const roomId = JSON.stringify([sessionId, bot.key, identity(room)]);
  const [text, setText] = useState(() => draftCache.get(roomId) || '');
  const [mention, tag] = useState<Member | undefined>(() => mentionDrafts.get(roomId));

  const [card, showCard] = useState(false);
  const [details, detail] = useState(false);
  const [toolsOpen, toggleTools] = useState(false);
  const [focusKey, locate] = useState(()=>positions.get(roomId)||'');

  const currentHeader = useRef<HTMLDivElement>(null);
  const [album, openAlbum] = useState(false);

  const [ctrlSend, changeShortcut] = useState(() => preferences.get(sessionId)?.ctrlSend ?? false);
  useEffect(() => {
    preferences.set(sessionId,{compact,ctrlSend});
  }, [sessionId,compact,ctrlSend]);
  const photos = messages.flatMap(event => (event.media ?? []).flatMap((item, index) => {
    const source = item.url || item.asset;
    return source ? [{ key: event.key + index, source, name: event.name, at: event.at }] : [];
  }));
  useEffect(() => {
    if (!toolsOpen) return;
    const hide = (e:Event) => {
      if (e.target instanceof Node && !currentHeader.current?.contains(e.target)) toggleTools(false);
    };
    document.addEventListener('pointerdown',hide);
    return () => document.removeEventListener('pointerdown',hide);
  },[toolsOpen]);
  const [member, selectMember] = useState<Message>();
  const [memberPicker, pick] = useState(false);
  const [memberQuery, searchMembers] = useState('');

  const muted = mutedRooms.has(roomId);
  const [alias, renameLocal] = useState(aliases.get(roomId) || '');
  const pinned = pinnedRooms.has(roomId);
  const [favorites, setFavorites] = useState(() => stars.get(roomId) || new Set<string>());
  const [savedOnly, showSaved] = useState(false);
  const [image, setImage] = useState('');
  const [preview, inspect] = useState('');
  const [historyTab, setHistoryTab] = useState<Category>('全部');
  const [searchOpen, toggleSearch] = useState(false);
  function browseHistory(kind: Category) {
    toggleTools(false);
    showSaved(false);
    filterSender('');
    setHistoryTab(kind);
    toggleSearch(true);
  }
  const [context, setContext] = useState(()=>positions.get(roomId)||'');
  const searching = !!context;
  const [sender, filterSender] = useState('');
  const [cursor, setCursor] = useState('');
  const [unread, countNew] = useState(0);
  const newest = useRef('');
  const [connected, setConnected] = useState(navigator.onLine);
  const [paused, pause] = useState(document.hidden);
  const editor = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    function update() {
      setConnected(navigator.onLine);
      pause(document.hidden);
    }
    document.addEventListener('visibilitychange',update);
    window.addEventListener('online',update);
    window.addEventListener('offline',update);
    return () => {
      document.removeEventListener('visibilitychange',update);
      window.removeEventListener('online',update);
      window.removeEventListener('offline',update);
    };
  }, []);
  useEffect(() => {
    if (text) draftCache.set(roomId,text);
    else draftCache.delete(roomId);
    if (draftCache.size > 50) draftCache.delete(draftCache.keys().next().value!);
  }, [text,roomId]);
  const input = (value: string) => {
    setText(value);
    requestAnimationFrame(() => editor.current?.focus());
  };
  const [metadata, showMetadata] = useState(false);

  const returningFromList = useRef(false);
  useLayoutEffect(() => {
    const header = currentHeader.current;
    if (!header) return;
    if (railVisible) {
      returningFromList.current = true;
      const rail = header.closest('.qq-live-shell')?.querySelector('.qq-live-sidebar');
      const target = rail?.querySelector<HTMLElement>('.chat-room[aria-pressed="true"]')
        ?? rail?.querySelector<HTMLElement>('input[type="search"]');
      target?.focus();
    } else {
      const returning = returningFromList.current;
      returningFromList.current = false;
      // The previous thread can still hold focus until Preact removes it.
      queueMicrotask(() => {
        if (header.isConnected && (returning || document.activeElement === document.body)) {
          header.querySelector<HTMLElement>('.chat-title')?.focus({ preventScroll: true });
        }
      });
    }
  }, [railVisible]);
  useLayoutEffect(() => { switchRef.current = switchRoom; });
  const switchRoom = (row: Row) => {
    if (sending) return;
    if (identity(room) === identity(row)) {
      if (railVisible) displayRail(false);
      else currentHeader.current?.querySelector<HTMLElement>('.chat-title')?.focus({ preventScroll: true });
      return;
    }
    const open = () => { displayRail(false); choose(row); };
    if (image) void guard(open)();
    else open();
  };
  useEffect(()=>{
    if(!railVisible && !searching && !savedOnly && stick.current && newest.current && !document.hidden)
      readMarks.set(roomId,newest.current);
  },[railVisible,savedOnly,searching,roomId]);
  const atList=useRef(railVisible);
  const viewingSaved=useRef(savedOnly);
  viewingSaved.current=savedOnly;
  atList.current=railVisible;
  const bottom = () => {
    positions.delete(roomId);
    stick.current = true;
    countNew(0);
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
    if (newest.current) readMarks.set(roomId, newest.current);
  };
  function closeSearch() {
    setHistoryTab('全部');
    filterSender('');
    toggleSearch(false);
    showSaved(false);
  }

  useLayoutEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (e.key === 'Escape' && toolsOpen) { toggleTools(false); return; }
      if (e.isComposing || document.querySelector('dialog[open],[role="dialog"],[role="alertdialog"]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        showSaved(false);
        toggleSearch(true);

      } else if (e.key === 'Escape' && (searchOpen || savedOnly) && !document.querySelector('.chat-emoji')) closeSearch();
    }
    document.addEventListener('keydown',keydown);
    return () => document.removeEventListener('keydown',keydown);
  },[searchOpen,savedOnly,toolsOpen]);

  const [receipt, inform] = useState('');
  const guard = useDraft(!!text || !!image || !!mention || sending);
  const log = useRef<HTMLDivElement>(null);

  const stick = useRef(true);
  const previousHeight = useRef(0);
  const [headCount, updateCount] = useState<number>();
  const [management, manage] = useState<{tab:number; user?:string}>();
  const target = room.destination;
  const groupRoom = room.scope === 'group' && target?.scope === 'group' && target.id === room.id;
  const allowManagement = groupRoom && can('view.moderation');
  function openManagement(tab: number, user?: string) {
    toggleTools(false);
    detail(false);
    showCard(false);
    selectMember(undefined);
    manage({tab,user});
  }
  const privateChat = room.scope === 'user';
  const op = privateChat ? 'sendUser' : 'sendGroup';
  const writable = can('push.createPush') && !offline && bot.features.includes(op) && !!target && !room.reach?.blockedReason;
  const address = JSON.stringify({ platform: bot.Platform, botId: String(bot.BotId), scope: room.scope, id: room.id, destination: target });
  const participants = new Map<string, Member>();
  for (const message of messages) {
    if (!message.mine && message.sender) participants.set(message.sender, { id: message.sender, name: message.name || message.sender });
  }
  const [directoryMembers,fillMembers]=useState<Row[]>([]);
  useEffect(()=>{
    fillMembers([]);
    if(!memberPicker || !groupRoom || !can('view.groups') || !bot.features.includes('members')) return;
    let active=true;
    const timer=setTimeout(()=>{
      void contacts<Snapshot>(sessionId,'members',bot,false,memberQuery,0,room.id)
        .then(page=>{if(active) fillMembers(page.items);}).catch(()=>{});
    },180);
    return ()=>{active=false;clearTimeout(timer);};
  },[memberPicker,memberQuery,groupRoom,sessionId,bot,room.id]);
  const candidates=new Map(participants);
  for(const person of directoryMembers) if(person.id!==String(bot.BotId)) candidates.set(person.id,person);
  const members = [...candidates.values()].filter(person =>
    [person.id, person.name].join(' ').toLowerCase().includes(memberQuery.trim().toLowerCase()));
  const setMention = (who?: Member) => {
    if (sending) return;
    tag(who);
    if (who) {
      mentionDrafts.set(roomId,who);
      if (mentionDrafts.size > 50) mentionDrafts.delete(mentionDrafts.keys().next().value!);
    }
    else mentionDrafts.delete(roomId);
    pick(false);
    selectMember(undefined);
    detail(false);
    requestAnimationFrame(() => editor.current?.focus());
  };
  function toggleStar(key: string) {
    const next = new Set(favorites);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    if (next.size) stars.set(roomId,next);
    else stars.delete(roomId);
    setFavorites(next);
  }
  function togglePin() {
    if (pinned) pinnedRooms.delete(roomId);
    else pinnedRooms.add(roomId);
    syncFlags();
  }
  const visibleMessages = savedOnly ? messages.filter(item => favorites.has(item.key)) : messages;
  function jump(item:Message) {
    closeSearch();
    const el = log.current?.querySelector<HTMLElement>('[data-chat-id="'+item.key+'"]');
    if(el){
      el.scrollIntoView({block:'center'});
      el.classList.remove('chat-hit');
      void el.offsetWidth;
      el.classList.add('chat-hit');
      return;
    }
    setContext(item.key);
    locate(item.key);
  }
  const [before, paginate] = useState('');
  const [tick, refresh] = useState(0);
  useEffect(() => {
    stick.current = true;
    previousHeight.current = 0;
    newest.current = '';
    setMessages([]);
    setCursor('');
    countNew(0);
    setMore(false);
    load(true);
    paginate('');
  }, [context]);
  useEffect(() => {
    if (paused || !connected) {
      load(false);
      return;
    }
    const controller = new AbortController();
    let timer: number;
    async function read() {
      try {
        const params = new URLSearchParams({ kind: 'chat', address, before, around: before ? '' : context });
        const res = await fetch('./api/contacts?' + params, {
          headers: { 'X-Panel-Session': sessionId },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
        });
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) setMessages([]);
          throw Error('读取失败，请检查会话权限和登录状态');
        }
        const data: HistoryPage & {cursor:string} = (await res.json()).data;
        if (controller.signal.aborted) return;
        const last = data.items.at(-1)?.key;
        if (before || !newest.current || searching || (data.more && !data.items.some(m => m.key === newest.current))) {
          setMore(data.more);
          setCursor(data.cursor);
        }
        if (before && log.current) previousHeight.current = log.current.scrollHeight;
        if (!before && last && !searching) {
          const prior = newest.current;
          if (prior && last !== prior && !stick.current) countNew(n => n + data.items.filter(m => m.key > prior).length);
          newest.current = last;
          if (stick.current && !atList.current && !document.hidden && !viewingSaved.current) readMarks.set(roomId,last);
        }
        setMessages(old => {
          // Restart the window after a long disconnect so a missing page is reachable via the older cursor.
          if (!before && (searching || !old.length || (data.more && !data.items.some(m => m.key === old[old.length-1]?.key)))) {
            return data.items;
          }
          const byKey = new Map(old.map(m => [m.key, m]));
          for (const m of data.items) byKey.set(m.key, m);
          return Array.from(byKey.values()).filter(m => m.at >= Date.now()-30*86400000)
            .sort((a,b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
        });
        report('');
      } catch (e) {
        if (!controller.signal.aborted) report(String(e));
      } finally {
        if (!controller.signal.aborted) {
          load(false);
          if (before) paginate('');
          else if (enabled && !searching) timer = window.setTimeout(read, 2500);
        }
      }
    }
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [address, sessionId, before, tick, enabled, paused, connected, context]);
  useLayoutEffect(() => {
    const el = log.current;
    if (!el || railVisible) return;
    if (focusKey && messages.length) {
      stick.current = false;
      el.querySelector<HTMLElement>('[data-chat-id="'+focusKey+'"]')?.scrollIntoView({block:'center'});
      locate('');
    } else if (previousHeight.current) el.scrollTop += el.scrollHeight - previousHeight.current;
    else if (stick.current) el.scrollTop = el.scrollHeight;
    previousHeight.current = 0;
  }, [messages,railVisible]);
  function draftBlocks(): ChatDraft['blocks'] {
    return [
      ...(mention ? [{ type: 'mention' as const, userId: mention.id }] : []),
      ...(image ? [{ type: 'image' as const, image }] : []),
      ...(text.trim() ? [{ type: 'text' as const, text }] : [])
    ];
  }
  function clearDraft() {
    setText('');
    setImage('');
    tag(undefined);
    mentionDrafts.delete(roomId);
  }
  function openComposer(paste = false, reuseText?:string) {
    compose(paste, { reuseText, blocks:draftBlocks(), sent:()=>{
      clearDraft();
      stick.current = true;
      refresh(x => x + 1);
    } });
  }
  async function send() {
    if (!target || !writable || sending || (!text.trim() && !image)) return;
    if (mention && privateChat) return;
    wait(true);
    inform('');
    try {
      const result = await admin<{ state: string }>(sessionId, 'social', '', {
        bot: bot.key, op, confirm: true, [privateChat ? 'user' : 'group']: target.id,
        channel: target.scope === 'channel', directSession: target.scope === 'direct',
        guildId: target.guildId, topic: target.topic, blocks: draftBlocks()
      });
      inform(pushNotice(result));
      if (['confirmed','pending','scheduled'].includes(result.state)) {
        clearDraft();
        positions.delete(roomId);setContext('');
        showSaved(false);
        filterSender('');
        toggleSearch(false);
      }
      if (['confirmed','pending','scheduled'].includes(result.state)) stick.current = true;
      refresh(x => x + 1);
    } catch (e) {
      inform(String(e));
    } finally {
      wait(false);
    }
  }
  return (
      <section className="chat-thread">
        <header ref={currentHeader} className="chat-heading">
          <Button variant="ghost" disabled={sending} onClick={()=>displayRail(true)} aria-label="返回会话列表"><ArrowLeft /><span>返回会话列表</span></Button>
          <div className="thread-avatar" aria-hidden="true">
            <Avatar name={alias || room.name || room.id} groupId={privateChat ? undefined : room.id} />
          </div>
          <button className="chat-title min-w-0 flex-1" title="查看会话资料" onClick={() => showCard(true)}>
            <b className="block truncate">{alias || room.name || room.id}{!privateChat && target?.scope==='group' && room.id && <span className="qq-group-id">{headCount ? ' (' + headCount + ')' : ' · ' + room.id}</span>}</b>
            <small className="block truncate qq-room-meta">{privateChat ? '私聊' : target?.scope === 'channel' ? '频道' : '群聊'} · {target?.topic || room.id}
            </small>
            <small className="qq-chat-status">{!connected ? '网络中断' : !enabled ? '记录已暂停' : offline ? '机器人离线' : ''}</small>
          </button>
          <Button variant="ghost" title="搜索聊天记录" aria-label="聊天记录" onClick={()=>browseHistory('全部')}><Search /></Button>
          <Button variant="ghost" title="会话工具" aria-label="会话工具" aria-expanded={toolsOpen} onClick={() => toggleTools(!toolsOpen)}><Layers /></Button>
          <Button variant="ghost" title="会话资料" aria-label="会话资料" onClick={() => detail(true)}><MoreHorizontal /></Button>
          {toolsOpen && <div className="qq-room-tools">
            <button onClick={()=>{toggleTools(false);showMetadata(true);}}><Info size={16}/>当前会话详情</button>
            <button onClick={()=>{toggleTools(false);refresh(x=>x+1);}}><RefreshCw size={16}/>刷新消息</button>
            {allowManagement && <button onClick={()=>openManagement(9)}><Settings2 size={16}/>群管中心</button>}
            <button onClick={()=>browseHistory('文件')}><Layers size={16}/>会话文件</button>
            <button onClick={()=>browseHistory('图片/视频')}><History size={16}/>图片与视频</button>
            <button onClick={()=>browseHistory('链接')}><Copy size={16}/>会话链接</button>
            <button onClick={() => { toggleTools(false); openAlbum(true); }}><BookImage size={16}/>会话图片</button>
            <button onClick={() => { toggleTools(false); showSaved(true); }}><Star size={16}/>收藏消息</button>
            <button onClick={() => { toggleTools(false); togglePin(); }}><Pin size={16}/>{pinned ? '取消置顶' : '置顶会话'}</button>
            <button onClick={() => { toggleTools(false); detail(true); }}><Settings2 size={16}/>聊天设置</button>
          </div>}
        </header>
        {metadata && <RoomInfo row={room} title="当前会话详情" close={()=>showMetadata(false)}
          {...rail} total={total} sending={sending} send={writable && !room.server ? openComposer : undefined} />}
        {album && <Dialog title="会话图片" close={() => openAlbum(false)}>
          <p>当前已加载记录中的图片 · {photos.length} 张</p>
          <div className="room-album">
            {photos.map(photo => <button key={photo.key} title={photo.name + ' · ' + formatTime(photo.at)}
              onClick={() => { openAlbum(false); inspect(photo.source); }}>
              <Picture id={photo.source} thumbnail />
            </button>)}
          </div>
          {!photos.length && <small>可加载更早消息后再查看，也可以在聊天记录中搜索。</small>}
        </Dialog>}
        {allowManagement && management !== undefined && <Suspense fallback={<Loading>正在加载群管理…</Loading>}>
          <GroupConsole initialGroup={{platform:bot.Platform,botId:String(bot.BotId),groupId:room.id}}
            initialTab={management.tab} initialUser={management.user} chatClose={()=>{ invalidateRoomPreview(sessionId,bot.key,room.id); manage(undefined); }} />
        </Suspense>}
        {(details || card) && <RoomPanel updateCount={updateCount} manageProfile={allowManagement ? ()=>openManagement(9) : undefined}
          hasDraft={!!text || !!image || !!mention || sending} onLeave={back} bot={bot} room={room} compact={card}
          speakers={[...participants.values()]} close={() => { detail(false); showCard(false); }}
          onMember={person => {
            const item = messages.find(m=>m.sender === person.id);
            selectMember(item || { key:'',at:0,sender:person.id,name:person.name,text:'',mine:person.id===String(bot.BotId) });
          }}
          edit={() => {showCard(false); if (writable) editor.current?.focus();}}
          actions={<>
          {allowManagement && <ManagementLinks room={room} bot={bot} open={openManagement}/>}
          <div className="room-options">
            <Button variant="outline" aria-pressed={pinned} onClick={togglePin}><Pin />{pinned ? '取消置顶' : '置顶会话'}</Button>
            <Button variant="outline" onClick={() => { detail(false); showSaved(true); filterSender(''); toggleSearch(false); }}><Star />本会话收藏 · {favorites.size}</Button>
            <Button variant="outline" onClick={() => { detail(false); toggleSearch(true); }}><History />查找聊天记录</Button>
            <Button variant="outline" onClick={() => void (navigator.clipboard?.writeText(room.id) ?? Promise.reject()).then(() => { detail(false); inform('已复制会话 ID'); }, () => { detail(false); inform('复制失败，请手动复制会话 ID'); })}><Copy />复制会话 ID</Button>
          </div>
          <h3 className="room-settings-title"><Settings2 size={16} />个人会话设置</h3>
          <label className="room-check"><input type="checkbox" checked={compact} onChange={e => setCompact(e.currentTarget.checked)} />紧凑显示消息</label>
          <label className="room-check"><input type="checkbox" checked={ctrlSend} onChange={e => changeShortcut(e.currentTarget.checked)} />用 Ctrl / ⌘ + Enter 发送，Enter 换行</label>
          <label className="room-check">消息免打扰<input type="checkbox" checked={muted} onChange={e=>{
            const checked = e.currentTarget.checked;
            if (checked) mutedRooms.add(roomId);
            else mutedRooms.delete(roomId);
            syncFlags();
          }}/></label>
          <label className="qq-room-alias">会话备注
            <input value={alias} placeholder={room.name || room.id} maxLength={48} onInput={e=>{
              const next = e.currentTarget.value;
              renameLocal(next);
              if (next.trim()) aliases.set(roomId,next.trim());
              else aliases.delete(roomId);
              syncFlags();
            }}/>
          </label>
          <small>备注与免打扰仅在本次网页会话生效。免打扰隐藏提醒，后台继续记录。收藏随原消息过期。</small>
          </>} />}
        {member && <Dialog title="成员操作" close={() => selectMember(undefined)}>
          <PersonProfile room={room} bot={bot} person={{id:member.sender, name:member.name}} moderate={groupRoom && !member.mine && member.sender !== String(bot.BotId) && !offline} />
          {allowManagement && !member.mine && member.sender && member.sender !== String(bot.BotId) && <Button className="w-full" variant="outline"
            onClick={()=>openManagement(9,member.sender)}>带入成员 ID 打开群管中心</Button>}
          <div className="room-options">
            {writable && !privateChat && !member.mine && <Button variant="outline" disabled={sending} onClick={() => setMention({ id:member.sender, name:member.name || member.sender })}><AtSign />提及成员</Button>}
            <Button variant="outline" onClick={() => { filterSender(member.sender); toggleSearch(true); showSaved(false); detail(false); selectMember(undefined); }}><ListFilter />查看该成员发言</Button>
            <Button variant="outline" onClick={() => void (navigator.clipboard?.writeText(member.sender) ?? Promise.reject()).then(() => { selectMember(undefined); inform('已复制成员 ID'); }, () => { selectMember(undefined); inform('复制失败，请手动复制成员 ID'); })}><Copy />复制成员 ID</Button>
            {rows.some(row => row.scope === 'user' && row.id === member.sender && row.destination?.scope === 'user' && identity(row) !== identity(room)) &&
              <Button variant="outline" onClick={() => {
                const direct = rows.find(row => row.scope === 'user' && row.id === member.sender && row.destination?.scope === 'user');
                selectMember(undefined);
                if (direct) switchRoom(direct);
              }}>打开私聊</Button>}
          </div>
        </Dialog>}
        {memberPicker && <Dialog title="提及成员" close={() => pick(false)}>
          <label className="chat-search"><Search size={16}/>
            <input aria-label="筛选发言成员" type="search" placeholder="搜索群成员或近期发言人" value={memberQuery} onInput={e => searchMembers(e.currentTarget.value)}/>
          </label>
          <div className="room-members">
            {members.map(person => <button key={person.id} onClick={() => setMention(person)}>
              <Avatar name={person.name} groupId={person.id} />{person.name}<small>{person.id}</small>
            </button>)}
            {!members.length && <p>没有匹配成员</p>}
          </div>
        </Dialog>}
        {savedOnly && <div className="chat-filter-tag"><Star size={15}/>本会话收藏 · {visibleMessages.length}
          <Button variant="ghost" onClick={() => { showSaved(false); stick.current = true; refresh(x=>x+1); }}>回到最新消息</Button>
        </div>}
        {searchOpen && <HistoryWindow initialKind={historyTab} address={address} name={room.name || room.id} sender={sender} close={closeSearch} jump={jump} photo={inspect} />}
        {context && <div className="chat-filter-tag">原消息上下文<Button variant="ghost" onClick={() => { positions.delete(roomId);setContext(''); stick.current=true; }}>返回最新</Button></div>}
        <div ref={log} role="log" className="min-h-0 flex-1 overflow-auto bg-muted/40 p-4"
          onScroll={e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
            if(railVisible || savedOnly || loading) return;
            if(!stick.current){
              const top=el.getBoundingClientRect().top;
              const anchor=Array.from(el.querySelectorAll<HTMLElement>('[data-chat-id]')).find(node=>node.getBoundingClientRect().bottom>top);
              if(anchor?.dataset.chatId) positions.set(roomId,anchor.dataset.chatId);
            }
            if (stick.current && !searching) {
              positions.delete(roomId);
              countNew(0);
              if (newest.current) readMarks.set(roomId,newest.current);
            } }}>
          {more && cursor && !error && !savedOnly && !railVisible && <More token={cursor} reverse paused={loading || !!before} load={()=>{load(true);stick.current=false;paginate(cursor)}}/>}
          {loading && !messages.length && <Loading variant="messages">正在读取消息…</Loading>}
          {error && <p role="alert">{error}</p>}
          {!loading && !error && !messages.length && <p className="text-center text-muted-foreground">{searching ? more ? '正在查找更早消息…' : '未找到匹配的消息' : '近 30 天暂无消息记录'}</p>}
          {visibleMessages.map((event,index) => <QQ9Message virtual={visibleMessages.length>80} key={event.key} event={event} previous={visibleMessages[index-1]}
            openMember={() => selectMember(event)} starred={favorites.has(event.key)} star={() => toggleStar(event.key)}
            inspect={inspect} keyword="" filter={() => { showSaved(false); toggleSearch(true); filterSender(event.sender); }}
            reuse={writable && !sending && event.text ? ()=>openComposer(true,event.text) : undefined}
            quote={writable && !sending ? () => input(text + (text ? '\n' : '') + '「' + (event.mine ? '我' : event.name) + '：' + event.text.slice(0,140) + '」\n') : undefined}
            copy={() => void (navigator.clipboard?.writeText(event.text) ?? Promise.reject()).then(() => inform('已复制消息'),() => inform('请选中文字手动复制'))} />)}
        </div>
        {unread > 0 && !searching && <Button variant="secondary" onClick={bottom}><ArrowDown />{unread} 条新消息</Button>}
        {receipt && <small role="status" className="px-3">{receipt}</small>}
        {writable && mention && <div className="chat-filter-tag"><AtSign size={15} />{mention.name} · {mention.id}
          <Button variant="ghost" aria-label="取消提及" disabled={sending} onClick={() => setMention()}><X/></Button>
        </div>}
        {writable ? <QQ9Composer mention={privateChat ? undefined : () => { searchMembers(''); pick(true); }}
          ctrlSend={ctrlSend}
          records={() => browseHistory('全部')} {...{text, setText, send, sending, compose:openComposer, image, setImage, editor}} /> :
          <p className="p-3 text-sm text-muted-foreground">{offline ? '机器人离线' : room.reach?.blockedReason || '当前会话仅供查看'}</p>}
        {preview && <Dialog title="查看图片" close={() => inspect('')}><div className="chat-preview"><Picture id={preview} /></div></Dialog>}
      </section>
  );
}

 // 复用 ALemonX ChatMessage 和 ChatComposer 的消息布局、输入框及发送操作。
// Keep measured anchors for prepend, restore and history jumps. Recycle only the expensive bubble contents.
const bubbleVisibility = new WeakMap<Element, (visible: boolean) => void>();
const bubbleObservers = new WeakMap<Element, IntersectionObserver>();
function QQ9Message({ virtual, event, previous, inspect, keyword, filter, quote, reuse, copy, openMember, starred, star }: {
  virtual: boolean;
  openMember: () => void;
  starred: boolean;
  star: () => void;
  event: Message;
  previous?: Message;
  inspect: (url: string) => void;
  keyword: string;
  filter: () => void;
  quote?: () => void;
  reuse?: () => void;
  copy: () => void;
}) {
  const name = event.mine ? '我' : event.name || event.sender || '匿名成员';
  const [options,showOptions]=useState(false);
  const article = useRef<HTMLElement>(null);
  const [placeholder, reserve] = useState(0);
  useLayoutEffect(() => {
    const node = article.current;
    if (!node || !virtual || options) {
      reserve(0);
      return;
    }
    const root = node.closest('[role="log"]');
    if (!root) return;
    const observer = bubbleObservers.get(root) ?? new IntersectionObserver(entries => {
      for (const entry of entries) bubbleVisibility.get(entry.target)?.(entry.isIntersecting);
    }, { root, rootMargin: '700px 0px' });
    bubbleObservers.set(root, observer);
    bubbleVisibility.set(node, visible => {
      if (visible) reserve(0);
      else if (!node.contains(document.activeElement) && !window.getSelection()?.containsNode(node,true))
        reserve(node.getBoundingClientRect().height);
    });
    observer.observe(node);
    return () => {
      observer.unobserve(node);
      bubbleVisibility.delete(node);
    };
  }, [virtual, options]);
  const continuation=!!previous && !!event.sender && previous.sender===event.sender && previous.mine===event.mine &&
    day(previous.at)===day(event.at) && event.at-previous.at<90000;
  const split = !previous || day(event.at) !== day(previous.at) || event.at - previous.at >= 300000;
  const pos = keyword ? event.text.toLowerCase().indexOf(keyword.toLowerCase()) : -1;
  return (
    <>
      {split && <time className="chat-separator">{formatTime(event.at)}</time>}
      <article ref={article} style={virtual && placeholder ? {height:placeholder, flexShrink:0} : undefined} onContextMenu={e=>{
        if(window.getSelection()?.toString()) return;
        e.preventDefault();showOptions(true);
      }} title={new Date(event.at).toLocaleString()} data-chat-id={event.key} data-continuation={continuation} className={'chat-line' + (event.mine ? ' mine' : '')}>
        {(!virtual || !placeholder) && <>
        <button title={'成员操作 · ' + event.sender} disabled={!event.sender} onClick={openMember} aria-label={name + " 的成员操作"}>
          <Avatar name={name} groupId={event.sender || name} />
          {event.avatar && <img alt="" src={event.avatar} loading="lazy" referrerPolicy="no-referrer" className="chat-face"
            onError={e => { e.currentTarget.hidden = true; }} />}
        </button>
        <div className="chat-message">
          <header>
            <button className="truncate" disabled={!event.sender} title={event.sender} onClick={filter}>{name}</button>
            <time className="qq-inline-clock" title={new Date(event.at).toLocaleString()}>{shortTime(event.at)}</time>
          </header>
          <div className="chat-bubble">
            {event.text && <div>{pos < 0 ? event.text : <>{event.text.slice(0,pos)}<mark>{event.text.slice(pos,pos+keyword.length)}</mark>{event.text.slice(pos+keyword.length)}</>}</div>}
            {event.media?.map((file, i) => {
              const source = file.asset || file.url;
              return source ? <button key={i} className="chat-photo" aria-label="查看原图" onClick={() => inspect(source)}>
                <Picture id={source} thumbnail />
              </button> : <span key={i}>[{file.label}]</span>;
            })}
            {!event.text && !event.media?.length && '（非文本消息）'}
          </div>
          <div className="chat-actions" data-starred={starred}>
            <button title={starred ? '取消收藏' : '收藏消息'} aria-label={starred ? '取消收藏' : '收藏消息'} onClick={star}><Star size={14} fill={starred ? 'currentColor' : 'none'} /></button>
            {event.text && <>
            <button title="复制消息" aria-label="复制消息" onClick={copy}><Copy size={14} /></button>
            {quote && <button title="引用为文字" aria-label="引用为文字" onClick={quote}><Quote size={14} /></button>}
            </>}
          </div>
        </div>
        </>}
      </article>
      {options && <Dialog title={name+' · '+formatTime(event.at)} close={()=>showOptions(false)}>
        <div className="room-options" onClick={()=>showOptions(false)}>
          {event.text && <Button variant="ghost" onClick={copy}>复制消息</Button>}
          {reuse && <Button variant="ghost" onClick={reuse}>复用文字气泡</Button>}
          {event.text && quote && <Button variant="ghost" onClick={quote}>引用为文字</Button>}
          <Button variant="ghost" onClick={star}>{starred?'取消收藏':'收藏消息'}</Button>
          {event.sender && <Button variant="ghost" onClick={filter}>查看发言记录</Button>}
          {event.sender && <Button variant="ghost" onClick={openMember}>查看成员资料</Button>}
        </div>
      </Dialog>}
    </>
  );
}

function QQ9Composer({ text, setText, send, sending, compose, image, setImage, editor, mention, records, ctrlSend }: {
  ctrlSend: boolean;
  mention?: () => void;
  records: () => void;
  text: string;
  setText: (text: string) => void;
  send: () => Promise<void>;
  sending: boolean;
  compose: (paste?: boolean) => void;
  image: string;
  setImage: (image: string) => void;
  editor: import('preact').RefObject<HTMLTextAreaElement>;
}) {
  const resize=useRef<{y:number;height:number}>();
  const [height,setHeight]=useState<number>();
  const adjust=(px:number)=>setHeight(Math.max(124,Math.min(px,window.innerHeight*.42)));
  const [emoji, openEmoji] = useState(false);
  const {can, save, busy, state} = useConsole();
  const tools = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState(Infinity);
  const canCapture = can('upload') && can('view.assets') && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  const hasAssets = can('view.assets');
  const canAttach = hasAssets && can('upload');
  // Reserve space for the overflow menu first, even beside the landscape keyboard.
  const primary = 3 + Number(!!mention) + Number(canAttach);
  const compact = slots < primary + 1 + Number(hasAssets) + Number(canCapture);
  const showMention = slots >= 4;
  const showImage = slots >= primary;
  const showPaste = slots > primary;
  useLayoutEffect(() => {
    const row = tools.current!;
    const media = matchMedia('(max-width: 960px)');
    const measure = () => {
      if (row.clientWidth) setSlots(Math.floor((row.clientWidth + 2) / (media.matches ? 46 : 34)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    media.addEventListener('change', measure);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', measure);
    };
  }, []);
  useEffect(() => {
    if (!emoji) return;
    const dismiss = (e: Event) => {
      if (!(e.target instanceof Element && (tools.current?.contains(e.target) || e.target.closest('.chat-emoji')))) openEmoji(false);
    };
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openEmoji(false);
    };
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('keydown',close);
    return () => {
      document.removeEventListener('pointerdown',dismiss);
      document.removeEventListener('keydown',close);
    };
  },[emoji]);
  const [library,openLibrary]=useState(false);
  const [assetLimit,showAssets]=useState(24);
  const [upload, openUpload] = useState(false);
  const [pasted, stage] = useState<File>();
  const [pasteError, rejectPaste] = useState('');
  const [thumbnail, displayPreview] = useState('');
  useEffect(()=>{
    if (!pasted || pasteError) { displayPreview(''); return; }
    const url = URL.createObjectURL(pasted);
    displayPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[pasted,pasteError]);
  const [capturing, capture] = useState(false);
  const [captureWarning, warnCapture] = useState('');
  const activeCapture = useRef<HTMLVideoElement>();
  useEffect(()=>()=> {
    const video = activeCapture.current;
    if (video?.srcObject instanceof MediaStream) video.srcObject.getTracks().forEach(track=>track.stop());
    activeCapture.current = undefined;
  },[]);
  function previewImage(file:File) {
    rejectPaste(!file.size || file.size > 5242880 || !['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)
      ? '请选择不超过 5 MiB 的 PNG、JPEG、WebP 或 GIF 图片。' : '');
    stage(file);
  }
  async function takeSnapshot() {
    if (activeCapture.current || busy || sending) return;
    const video = document.createElement('video');
    activeCapture.current = video;
    video.muted = true;
    video.playsInline = true;
    capture(true);
    warnCapture('');
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
      if (activeCapture.current !== video) return;
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx || !canvas.width || !canvas.height) throw Error('未取得画面');
      ctx.drawImage(video,0,0);
      stream.getTracks().forEach(track=>track.stop());
      const blob = await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
      if (!blob) throw Error('生成截图失败');
      if (activeCapture.current===video) previewImage(new File([blob],'截图.png',{type:blob.type}));
    } catch (error) {
      if (activeCapture.current === video && !(error instanceof DOMException && error.name==='NotAllowedError'))
        warnCapture('未能截取画面，可使用系统截图后粘贴到输入框。');
    } finally {
      stream?.getTracks().forEach(track=>track.stop());
      video.srcObject = null;
      if (activeCapture.current === video) {
        activeCapture.current = undefined;
        capture(false);
      }
    }
  }
  async function attachClipboard() {
    if (!pasted || busy || sending || !can('upload') || !can('view.assets')) return;
    const result = await save('upload', pasted);
    if (result?.uploaded) {
      setImage(result.uploaded);
      stage(undefined);
      editor.current?.focus();
    } else rejectPaste('上传未完成，请检查素材库或重新选择图片。');
  }
  function insert(value: string) {
    const el = editor.current;
    if (!el || sending) return;
    const start = el.selectionStart;
    setText(text.slice(0,start) + value + text.slice(el.selectionEnd));
    openEmoji(false);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start+value.length,start+value.length);
    });
  }
  return (
    <footer className="chat-editor" style={height ? {'--composer-height':height+'px'}:undefined} onDragOver={e=>{if(can('upload') && can('view.assets')) e.preventDefault();}}
      onDrop={e=>{
        const file=e.dataTransfer?.files[0];
        if(!file)return;
        e.preventDefault();
        if(!sending && !busy && can('upload') && can('view.assets') && file.type.startsWith('image/'))previewImage(file);
      }}>
      <div className="composer-resize" role="separator" aria-label="调整输入区高度" title="拖动调整高度，双击恢复" tabIndex={0}
        onDblClick={()=>setHeight(undefined)}
        onKeyDown={e=>{
          if(e.key==='ArrowUp'||e.key==='ArrowDown'){
            e.preventDefault();adjust(e.currentTarget.parentElement!.offsetHeight+(e.key==='ArrowUp'?12:-12));
          }
        }}
        onPointerDown={e=>{
          e.currentTarget.setPointerCapture(e.pointerId);
          resize.current={y:e.clientY,height:e.currentTarget.parentElement!.offsetHeight};
        }}
        onPointerMove={e=>{if(resize.current)adjust(resize.current.height+resize.current.y-e.clientY);}}
        onLostPointerCapture={()=>{resize.current=undefined;}}/>
      <div className="chat-tools" ref={tools}>
        {slots >= 2 && <Button variant="ghost" title="表情" aria-label="表情" aria-expanded={emoji} disabled={sending} onClick={() => openEmoji(!emoji)}><Smile /></Button>}
        {mention && showMention && <Button variant="ghost" aria-label="提及成员" title="提及成员" disabled={sending} onClick={mention}><AtSign /></Button>}
        {!compact && canCapture &&
          <Button variant="ghost" title="选择窗口或屏幕截图，预览后上传" aria-label="截图" disabled={sending || busy || capturing} onClick={takeSnapshot}><Scissors /></Button>}
        {canAttach && showImage && <Button variant="ghost" title="添加图片" aria-label="添加图片" disabled={sending} onClick={() => openUpload(true)}><ImageIcon /></Button>}
        {compact ? <DropdownMenu label="更多消息工具" disabled={sending} items={[
          ...(slots < 2 ? [{label: '表情', onSelect: () => openEmoji(true)}] : []),
          ...(mention && !showMention ? [{label: '提及成员', onSelect: mention}] : []),
          ...(canAttach && !showImage ? [{label: '添加图片', onSelect: () => openUpload(true)}] : []),
          ...(slots < 3 ? [{label: '查看聊天记录', onSelect: records}] : []),
          {label: '气泡设计器', onSelect: () => compose()},
          ...(!showPaste ? [{label: '粘贴配置', onSelect: () => compose(true)}] : []),
          ...(can('view.assets') ? [{label: '素材库', onSelect: () => openLibrary(true)}] : []),
          ...(canCapture ? [{label: '截图', onSelect: takeSnapshot, disabled: busy || capturing}] : [])
        ]}/> : <>
          {can('view.assets') && <Button variant="ghost" title="素材库" aria-label="素材库" disabled={sending} onClick={()=>openLibrary(true)}><BookImage /></Button>}
          <Button variant="ghost" title="气泡设计器" aria-label="气泡设计器" disabled={sending} onClick={()=>compose()}><Layers /></Button>
        </>}
        {showPaste && <Button variant="ghost" title="粘贴配置、选择模板或历史消息" aria-label="粘贴配置" disabled={sending} onClick={()=>compose(true)}><ClipboardPaste /></Button>}
        {slots >= 3 && <Button variant="ghost" className="ml-auto" aria-label="查看聊天记录" title="查看聊天记录" onClick={records}><History /></Button>}
      </div>
      {library && <Dialog title="选择图片素材" close={()=>openLibrary(false)}>
        <div className="room-album">{state.assets.slice(0,assetLimit).map(id=><button key={id} title={id} onClick={()=>{setImage(id);openLibrary(false);}}>
          <Picture id={id} thumbnail/>
        </button>)}</div>
        {state.assets.length>assetLimit && <More token={assetLimit} load={()=>showAssets(n=>n+24)}/>}
        {!state.assets.length && <p>暂无图片素材</p>}
      </Dialog>}
      {upload && <Dialog title="添加图片" close={() => openUpload(false)}><ImageSource assetOnly aria-label="粘贴图片数据" choose={id=>{setImage(id);openUpload(false)}}/><Upload choose={id => { setImage(id); openUpload(false); }} /></Dialog>}
      {emoji && <FacePanel insert={insert} close={() => openEmoji(false)} upload={()=>{openEmoji(false);openUpload(true);}}
        select={id => {setImage(id);openEmoji(false);editor.current?.focus()}} />}
      {image && <div className="chat-attached"><Picture id={image} thumbnail /><Button disabled={sending} variant="ghost" onClick={() => setImage('')} aria-label="移除图片"><X /></Button></div>}
      {captureWarning && <small role="status">{captureWarning}</small>}
      {pasted && <Dialog title={pasted.name==='截图.png'?'截图预览':'粘贴图片'} close={()=>{if(!busy) stage(undefined)}}>
        {thumbnail && <img className="mx-auto max-h-[38dvh] max-w-full object-contain" src={thumbnail} alt="待上传图片预览"/>}
        <p>{pasteError || '确认后图片将上传至 Console 素材库并附加到草稿。'}</p>
        {!pasteError && <Button disabled={busy || sending} onClick={attachClipboard}>上传并附加</Button>}
      </Dialog>}
      <textarea onPaste={e=>{
        if (sending || busy || !can('upload') || !can('view.assets')) return;
        const raw=e.clipboardData?.getData('text/plain');
        if (inlineImage(raw)) {
          e.preventDefault();
          void inlineFile(raw).then(previewImage).catch(e=>warnCapture(e instanceof Error?e.message:'图片导入失败'));
          return;
        }
        const file = e.clipboardData?.files[0];
        if (!file || !file.type.startsWith('image/')) return;
        e.preventDefault();
        previewImage(file);
      }} ref={editor} className="qq9-text-input" aria-label="消息内容" placeholder="输入消息…" value={text} readOnly={sending} aria-busy={sending}
        onInput={event => setText(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.isComposing || event.keyCode === 229) return;
          if(event.key==='@' && mention && !sending && /(?:^|\s)$/.test(text.slice(0,event.currentTarget.selectionStart))){
            event.preventDefault();mention();return;
          }
          if (event.key === 'Enter' && !event.shiftKey && (!ctrlSend || event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            if (!event.repeat && !sending) void send();
          }
        }} />
      <div className="flex items-center justify-between gap-2">
        <small>{ctrlSend ? 'Ctrl / ⌘ + Enter 发送 · Enter 换行' : 'Enter 发送 · Shift + Enter 换行'}</small>
        <Button disabled={sending || (!text.trim() && !image)} onClick={() => void send()} aria-label="发送消息">
          <Send />{sending ? '发送中…' : '发送'}
        </Button>
      </div>
    </footer>
  );
}
