import { lazy, Suspense } from 'preact/compat';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Scissors, Plus, MoreHorizontal, Settings2, BookImage, Pin, Star, AtSign, ListFilter, ArrowLeft, Send, Layers, Search, History, RefreshCw, Smile, Copy, Quote, X, ArrowDown, ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-preact';
import { admin } from '@/api/console';
import type { Bot, Row } from '@/api/contacts';
import { Button } from '@/components/ui/button';
import { useConsole, Picture, Upload, Dialog } from '../shared';
import { Avatar } from '@/components/ui/avatar';
import { FacePanel } from './FacePanel';
import { contacts, type Snapshot } from '@/api/contacts';
import { RoomPanel, PersonProfile } from './RoomPanel';
import { HistoryWindow, type Category } from './HistoryWindow';
import './chat.css';
import { useDraft } from '../drafts';
import { pushNotice } from '../PushHistory';

type Attachment = { label: string; url?: string; asset?: string };
export type Message = { avatar?: string; media?: Attachment[]; key: string; at: number; name: string; sender: string; text: string; mine: boolean };
type HistoryPage = { items: Message[]; more: boolean };
type Props = {
  room: Row;
  bot: Bot;
  rows: Row[];
  previews: Row[];
  page: number;
  total: number;
  changePage: (page: number) => void;
  choose: (room: Row) => void;
  back: () => void;
  compose: () => void;
  offline: boolean;
  enabled: boolean;
};
const identity = (row: Row) => JSON.stringify([row.scope, row.id, row.destination?.scope, row.destination?.id, row.destination?.guildId, row.destination?.topic]);
const day = (at: number) => new Date(at).toLocaleDateString('zh-CN');
function shortTime(at: number) {
  return new Date(at).toLocaleString('zh-CN', day(at) === day(Date.now())
    ? { hour:'2-digit', minute:'2-digit' } : { month:'numeric',day:'numeric' });
}
const visits = new Map<string,Row[]>();
const preferences = new Map<string, {compact: boolean; ctrlSend: boolean}>();
const readMarks = new Map<string, string>();
type Member = { id: string; name: string };
const mentionDrafts = new Map<string, Member>();
const mutedRooms = new Set<string>();
const aliases = new Map<string,string>();
const pinnedRooms = new Set<string>();
const stars = new Map<string, Set<string>>();
const draftCache = new Map<string, string>();

const formatTime = (at: number) => day(at) === day(Date.now()) ? shortTime(at) : new Date(at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

const GroupConsole = lazy(() => import('../GroupAdmin'));

export function ChatShell({ room, bot, rows, previews, page, total, changePage, choose, back, compose, offline, enabled }: Props) {
  const { sessionId, can } = useConsole();
  const [messages, setMessages] = useState<Message[]>([]);
  const [more, setMore] = useState(false);
  const [error, report] = useState('');
  const [loading, load] = useState(true);
  const roomId = JSON.stringify([sessionId, bot.key, identity(room)]);
  const [text, setText] = useState(() => draftCache.get(roomId) || '');
  const [mention, tag] = useState<Member | undefined>(() => mentionDrafts.get(roomId));
  const [categories, expandCategories] = useState(false);
  const [card, showCard] = useState(false);
  const [details, detail] = useState(false);
  const [toolsOpen, toggleTools] = useState(false);
  const [focusKey, locate] = useState('');

  const currentHeader = useRef<HTMLDivElement>(null);
  const [album, openAlbum] = useState(false);
  const [compact, setCompact] = useState(() => preferences.get(sessionId)?.compact ?? false);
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
  const [roomFilter, setRoomFilter] = useState('all');
  const [muted, mute] = useState(mutedRooms.has(roomId));
  const [alias, renameLocal] = useState(aliases.get(roomId) || '');
  const [pinned, pin] = useState(pinnedRooms.has(roomId));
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
  const [context, setContext] = useState('');
  const searching = !!context;
  const [sender, filterSender] = useState('');
  const [cursor, setCursor] = useState('');
  const [unread, countNew] = useState(0);
  const newest = useRef('');
  const [connected, setConnected] = useState(navigator.onLine);
  const [paused, pause] = useState(document.hidden);
  const editor = useRef<HTMLTextAreaElement>(null);

  const [directoryQuery, find] = useState('');
  const [adding, setAdding] = useState(false);
  const [directoryOpen, openDirectory] = useState(false);
  const [found, results] = useState<Row[]>([]);
  const [lookupError, lookupFailed] = useState('');
  const [lookupBusy, looking] = useState(false);
  const searchBox = useRef<HTMLDivElement>(null);
  const recentTag = JSON.stringify([sessionId,bot.key]);
  const [lastRooms, rememberRooms] = useState(() => visits.get(recentTag) || []);
  const match = directoryQuery.trim();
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
      const scopes=['recent',...['friends','groups'].filter(k=>can('view.'+k))];
      void Promise.allSettled(scopes.map(k=>contacts<Snapshot>(sessionId,k,bot,false,match)))
      .then(pages=>{
        if (!active) return;
        const unique=new Map<string,Row>();
        for (const [i,part] of pages.entries()) {
          if (part.status!=='fulfilled') continue;
          for (const item of part.value.items) {
            const scope = item.scope || (scopes[i]==='friends' ? 'user' : 'group');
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
  },[match,directoryOpen,sessionId,bot.key]);
  const suggestions = match ? found : lastRooms;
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
    if(identity(row)!==identity(room)) switchRoom(row);
  }

  useEffect(() => {
    for (const row of previews) {
      const id = JSON.stringify([sessionId, bot.key, identity(row)]);
      if (row.preview && !readMarks.has(id)) readMarks.set(id,row.preview.key);
    }
    while (readMarks.size > 1000) readMarks.delete(readMarks.keys().next().value!);
  }, [sessionId, bot.key, previews]);
  const byId = new Map(previews.map(row => [identity(row),row.preview]));
  const selected = identity(room);
  const list = rows.map(row => {
    const id = identity(row);
    const key = JSON.stringify([sessionId, bot.key, id]);
    const preview = byId.get(id);
    const prior = readMarks.get(key);
    return { ...row, alias: aliases.get(key), muted: mutedRooms.has(key), preview, pinned: pinnedRooms.has(key), draft: key !== roomId && (draftCache.get(key) || mentionDrafts.get(key)?.name),
      changed: prior && preview && !preview.mine && prior !== preview.key };
  }).filter(row => roomFilter === 'all' || row.scope === roomFilter || (roomFilter === 'unread' && row.changed))
    .filter(row => [row.alias,row.name,row.id,row.destination?.topic,row.preview?.text].join(' ').toLowerCase().includes(directoryQuery.trim().toLowerCase()))
    .sort((a,b) => Number(b.pinned) - Number(a.pinned) || (b.preview?.at || b.lastSeen || 0) - (a.preview?.at || a.lastSeen || 0));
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
  const switchRoom = (row: Row) => {
    if (sending || selected === identity(row)) return;
    if (image) void guard(() => choose(row))();
    else choose(row);
  };
  const bottom = () => {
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
      if (e.key === 'Escape' && adding) { setAdding(false); return; }
      if (e.key === 'Escape' && toolsOpen) { toggleTools(false); return; }
      if(e.key==='Escape' && directoryOpen){ openDirectory(false);return; }
      if (e.isComposing || document.querySelector('dialog[open],[role="dialog"],[role="alertdialog"]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        showSaved(false);
        toggleSearch(true);

      } else if (e.key === 'Escape' && (searchOpen || savedOnly) && !document.querySelector('.chat-emoji')) closeSearch();
    }
    document.addEventListener('keydown',keydown);
    return () => document.removeEventListener('keydown',keydown);
  },[searchOpen,savedOnly,toolsOpen,directoryOpen,adding]);
  const [sending, wait] = useState(false);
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
  const members = [...participants.values()].filter(person =>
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
    pin(!pinned);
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
          if (stick.current) readMarks.set(roomId,last);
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
    if (!el) return;
    if (focusKey && messages.length) {
      stick.current = false;
      el.querySelector<HTMLElement>('[data-chat-id="'+focusKey+'"]')?.scrollIntoView({block:'center'});
      locate('');
    } else if (previousHeight.current) el.scrollTop += el.scrollHeight - previousHeight.current;
    else if (stick.current) el.scrollTop = el.scrollHeight;
    previousHeight.current = 0;
  }, [messages]);
  async function send() {
    if (!target || !writable || sending || (!text.trim() && !image)) return;
    if (mention && privateChat) return;
    wait(true);
    inform('');
    try {
      const result = await admin<{ state: string }>(sessionId, 'social', '', {
        bot: bot.key, op, confirm: true, [privateChat ? 'user' : 'group']: target.id,
        channel: target.scope === 'channel', directSession: target.scope === 'direct',
        guildId: target.guildId, topic: target.topic, blocks: [
          ...(mention ? [{ type: 'mention', userId: mention.id }] : []),
          ...(image ? [{ type: 'image', image }] : []),
          ...(text.trim() ? [{ type: 'text', text }] : [])
        ]
      });
      inform(pushNotice(result));
      if (['confirmed','pending','scheduled'].includes(result.state)) {
        setText('');
        setImage('');
        setContext('');
        tag(undefined);
        mentionDrafts.delete(roomId);
        showSaved(false);
        filterSender('');
        toggleSearch(false);
      }
      stick.current = true;
      refresh(x => x + 1);
    } catch (e) {
      inform(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className={compact ? "qq-live-shell chat-compact" : "qq-live-shell"}>
      <aside className="qq-live-sidebar" aria-label="当前页会话">
        <div className="qq-directory-head" ref={searchBox}>
          <button aria-label="展开会话分类" className="room-filter-button" title="筛选会话" aria-expanded={categories} onClick={() => { setAdding(false); openDirectory(false); expandCategories(!categories); }}><ListFilter size={15} /></button>
          <label className="chat-search"><Search size={16} />
          <input type="search" aria-label="搜索当前页会话" placeholder="搜索" value={directoryQuery} maxLength={128}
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
            <button onClick={guard(back)}><Layers size={16}/>选择会话</button>
            <button onClick={()=>{ setAdding(false); searchBox.current?.querySelector('input')?.focus(); }}><Search size={16}/>查找会话</button>
            {writable && <button onClick={()=>{ setAdding(false); compose(); }}><Send size={16}/>气泡设计器</button>}
          </div>}
          {directoryOpen && <div className="qq-lookup" onKeyDown={event=>{ if(event.key==='Escape') openDirectory(false); }}>
            <header>{match ? '匹配会话' : '最近搜索'}
              {!match && !!lastRooms.length && <button aria-label="清空最近搜索" onClick={()=>{ visits.delete(recentTag);rememberRooms([]); }}>清空</button>}
            </header>
            {match && lookupBusy && <small>正在搜索…</small>}
            {match && lookupError && <small>{lookupError}</small>}
            {suggestions.map((row,index)=><button key={identity(row)} className={index===highlight ? 'qq-result is-current' : 'qq-result'} disabled={sending} onClick={()=>openResult(row)}>
              <Avatar name={row.name || row.id} groupId={row.scope==='group' ? row.id : undefined} />
              <span className="truncate">{row.name || row.id}</span>
            </button>)}
            {!match && !lastRooms.length && <small>选择搜索结果后显示在这里</small>}
            {match && !lookupBusy && !found.length && <small>没有匹配的会话</small>}
            <button className="qq-result" onClick={guard(back)} disabled={sending}>
              <i><Search size={17}/></i><span>进入综合搜索<small>按名称、备注或 ID 查找会话</small></span>
            </button>
          </div>}
        </div>
        <div hidden={!categories} className="room-filters" role="group" aria-label="会话分类">
          {[['all','全部'],['group','群聊'],['user','私聊'],['unread','未读']].map(([key,label]) =>
            <button key={key} aria-pressed={roomFilter === key} onClick={() => setRoomFilter(key)}>{label}</button>
          )}
        </div>
        <div className="chat-rooms">
          {list.map(row => {
            const id = identity(row);
            const name = row.alias || row.name || row.id;
            const last = row.preview?.at || row.lastSeen;
            return (
              <button key={id} className="chat-room" aria-pressed={selected === id} disabled={sending} onClick={() => switchRoom(row)}>
                <Avatar name={name} groupId={row.scope === 'group' ? row.id : undefined}
                  appId={bot.Platform === 'qq-bot' ? String(bot.BotId) : undefined}
                  openId={row.scope === 'user' ? row.id : undefined} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1">
                    {row.pinned && <Pin size={13} aria-label="已置顶" />}
                    <b className="min-w-0 flex-1 truncate" title={name}>{name}</b>
                    {!!last && <time>{shortTime(last)}</time>}
                  </span>
                  <span className="flex min-w-0 items-center gap-1">
                    <small className="truncate">{row.draft ? <span className="text-destructive">[草稿] {row.draft}</span> : row.preview?.text || (row.scope === 'user' ? '私聊' : '群聊') + ' · ' + (row.destination?.topic || row.id)}</small>
                    {row.muted && <small aria-label="消息免打扰">静音</small>}
                    {row.changed && !row.muted && <i aria-label="有新消息" className="ml-auto size-2 shrink-0 rounded-full bg-primary" />}
                  </span>
                </span>
              </button>
            );
          })}
          {!list.length && <p className="p-3 text-sm text-muted-foreground">当前页无匹配会话</p>}
        </div>
        {total > 30 && <div className="flex items-center justify-between border-t">
          <Button variant="ghost" aria-label="上一页会话" disabled={!page || sending} onClick={() => changePage(page-1)}><ChevronLeft /></Button>
          <small>{page+1} / {Math.ceil(total/30)}</small>
          <Button variant="ghost" aria-label="下一页会话" disabled={(page+1)*30 >= total || sending} onClick={() => changePage(page+1)}><ChevronRight /></Button>
        </div>}
      </aside>
      <section className="chat-thread">
        <header ref={currentHeader} className="chat-heading">
          <Button variant="ghost" disabled={sending} onClick={guard(back)} aria-label="返回会话"><ArrowLeft /><span>返回会话</span></Button>
          <button className="chat-title min-w-0 flex-1" title="查看会话资料" onClick={() => showCard(true)}>
            <b className="block truncate">{alias || room.name || room.id}{!privateChat && target?.scope==='group' && room.id && <span className="qq-group-id">{headCount ? ' (' + headCount + ')' : ' · ' + room.id}</span>}</b>
            <small className="block truncate qq-room-meta">{privateChat ? '私聊' : target?.scope === 'channel' ? '频道' : '群聊'} · {target?.topic || room.id}
            </small>
            <small className="qq-chat-status">{!connected ? '网络中断' : !enabled ? '记录已暂停' : offline ? '机器人离线' : ''}</small>
          </button>
          <Button variant="ghost" title="刷新消息" aria-label="刷新消息" onClick={() => refresh(x => x+1)}><RefreshCw /></Button>
          <Button variant="ghost" title="聊天记录" aria-label="聊天记录" onClick={() => { showSaved(false); toggleSearch(true); }}><History /></Button>
          <Button variant="ghost" title="会话工具" aria-label="会话工具" aria-expanded={toolsOpen} onClick={() => toggleTools(!toolsOpen)}><Layers /></Button>
          <Button variant="ghost" title="会话资料" aria-label="会话资料" onClick={() => detail(true)}><MoreHorizontal /></Button>
          {toolsOpen && <div className="qq-room-tools">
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
        {allowManagement && management !== undefined && <Suspense fallback={<p role="status">正在加载群管理…</p>}>
          <GroupConsole initialGroup={{platform:bot.Platform,botId:String(bot.BotId),groupId:room.id}}
            initialTab={management.tab} initialUser={management.user} chatClose={()=>manage(undefined)} />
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
          {allowManagement && <section className="qq-management">
            <h3>群管理</h3>
            <button className="room-next" onClick={()=>openManagement(9)}>群管中心<ChevronRight size={16}/></button>
            {can('groups.getGroupRules') && <button className="room-next" onClick={()=>openManagement(0)}>群管理设置<ChevronRight size={16}/></button>}
            {can('groups.listJoinRequests') && <button className="room-next" onClick={()=>openManagement(1)}>入群申请<ChevronRight size={16}/></button>}
            {can('groups.listGuardLogs') && <button className="room-next" onClick={()=>openManagement(3)}>处置记录<ChevronRight size={16}/></button>}
          </section>}
          <div className="room-options">
            <Button variant="outline" aria-pressed={pinned} onClick={togglePin}><Pin />{pinned ? '取消置顶' : '置顶会话'}</Button>
            <Button variant="outline" onClick={() => { detail(false); showSaved(true); filterSender(''); toggleSearch(false); }}><Star />本会话收藏 · {favorites.size}</Button>
            <Button variant="outline" onClick={() => { detail(false); toggleSearch(true); }}><History />查找聊天记录</Button>
            <Button variant="outline" onClick={() => void (navigator.clipboard?.writeText(room.id) ?? Promise.reject()).then(() => { detail(false); inform('已复制会话 ID'); }, () => { detail(false); inform('复制失败，请手动复制会话 ID'); })}><Copy />复制会话 ID</Button>
          </div>
          <h3 className="room-settings-title"><Settings2 size={16} />聊天设置</h3>
          <label className="room-check"><input type="checkbox" checked={compact} onChange={e => setCompact(e.currentTarget.checked)} />紧凑显示消息</label>
          <label className="room-check"><input type="checkbox" checked={ctrlSend} onChange={e => changeShortcut(e.currentTarget.checked)} />用 Ctrl / ⌘ + Enter 发送，Enter 换行</label>
          <label className="room-check">消息免打扰<input type="checkbox" checked={muted} onChange={e=>{
            const checked = e.currentTarget.checked;
            if (checked) mutedRooms.add(roomId);
            else mutedRooms.delete(roomId);
            mute(checked);
          }}/></label>
          <label className="qq-room-alias">会话备注
            <input value={alias} placeholder={room.name || room.id} maxLength={48} onInput={e=>{
              const next = e.currentTarget.value;
              renameLocal(next);
              if (next.trim()) aliases.set(roomId,next.trim());
              else aliases.delete(roomId);
            }}/>
          </label>
          <small>备注和免打扰仅在本次网页会话内生效。免打扰隐藏新消息圆点，消息仍会记录。</small>
          <small>置顶和收藏在本次网页会话内有效。收藏只标记消息，随原消息过期。</small>
          </>} />}
        {member && <Dialog title="成员操作" close={() => selectMember(undefined)}>
          <PersonProfile room={room} bot={bot} person={{id:member.sender, name:member.name}} moderate={groupRoom && !member.mine && member.sender !== String(bot.BotId) && !offline} />
          {allowManagement && !member.mine && member.sender && member.sender !== String(bot.BotId) && <Button className="w-full" variant="outline"
            onClick={()=>openManagement(9,member.sender)}>带入成员 ID 打开群管中心</Button>}
          <div className="room-options">
            {writable && !privateChat && !member.mine && <Button variant="outline" disabled={sending} onClick={() => setMention({ id:member.sender, name:member.name || member.sender })}><AtSign />提及成员</Button>}
            <Button variant="outline" onClick={() => { filterSender(member.sender); toggleSearch(true); showSaved(false); detail(false); selectMember(undefined); }}><ListFilter />查看该成员发言</Button>
            <Button variant="outline" onClick={() => void (navigator.clipboard?.writeText(member.sender) ?? Promise.reject()).then(() => { selectMember(undefined); inform('已复制成员 ID'); }, () => { selectMember(undefined); inform('复制失败，请手动复制成员 ID'); })}><Copy />复制成员 ID</Button>
            {rows.some(row => row.scope === 'user' && row.id === member.sender && row.destination?.scope === 'user' && identity(row) !== selected) &&
              <Button variant="outline" onClick={() => {
                const direct = rows.find(row => row.scope === 'user' && row.id === member.sender && row.destination?.scope === 'user');
                selectMember(undefined);
                if (direct) switchRoom(direct);
              }}>打开私聊</Button>}
          </div>
        </Dialog>}
        {memberPicker && <Dialog title="提及成员" close={() => pick(false)}>
          <label className="chat-search"><Search size={16}/>
            <input aria-label="筛选发言成员" type="search" placeholder="搜索已加载消息中的成员" value={memberQuery} onInput={e => searchMembers(e.currentTarget.value)}/>
          </label>
          <div className="room-members">
            {members.map(person => <button key={person.id} onClick={() => setMention(person)}>
              <Avatar name={person.name} groupId={person.id} />{person.name}<small>{person.id}</small>
            </button>)}
            {!members.length && <p>当前记录中没有匹配成员</p>}
          </div>
        </Dialog>}
        {savedOnly && <div className="chat-filter-tag"><Star size={15}/>本会话收藏 · {visibleMessages.length}
          <Button variant="ghost" onClick={() => { showSaved(false); stick.current = true; refresh(x=>x+1); }}>回到最新消息</Button>
        </div>}
        {searchOpen && <HistoryWindow initialKind={historyTab} address={address} name={room.name || room.id} sender={sender} close={closeSearch} jump={jump} photo={inspect} />}
        {context && <div className="chat-filter-tag">原消息上下文<Button variant="ghost" onClick={() => { setContext(''); stick.current=true; }}>返回最新</Button></div>}
        <div ref={log} role="log" className="min-h-0 flex-1 overflow-auto bg-muted/40 p-4"
          onScroll={e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
            if (stick.current && !searching) {
              countNew(0);
              if (newest.current) readMarks.set(roomId,newest.current);
            } }}>
          {more && cursor && <Button variant="ghost" disabled={loading} onClick={() => {
            load(true);
            stick.current = false;
            paginate(cursor);
          }}>查看更早消息</Button>}
          {loading && <p>正在读取消息…</p>}
          {error && <p role="alert">{error}</p>}
          {!loading && !error && !messages.length && <p className="text-center text-muted-foreground">{searching ? more ? '本页未找到匹配项，可继续查看更早消息' : '未找到匹配的消息' : '近 30 天暂无消息记录'}</p>}
          {visibleMessages.map((event,index) => <QQ9Message key={event.key} event={event} previous={visibleMessages[index-1]}
            openMember={() => selectMember(event)} starred={favorites.has(event.key)} star={() => toggleStar(event.key)}
            inspect={inspect} keyword="" filter={() => { showSaved(false); toggleSearch(true); filterSender(event.sender); }}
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
          records={() => browseHistory('全部')} {...{text, setText, send, sending, compose, image, setImage, editor}} /> :
          <p className="p-3 text-sm text-muted-foreground">{offline ? '机器人离线' : room.reach?.blockedReason || '当前会话仅供查看'}</p>}
        {preview && <Dialog title="查看图片" close={() => inspect('')}><div className="chat-preview"><Picture id={preview} /></div></Dialog>}
      </section>
    </div>
  );
}

 // 复用 ALemonX ChatMessage 和 ChatComposer 的消息布局、输入框及发送操作。
function QQ9Message({ event, previous, inspect, keyword, filter, quote, copy, openMember, starred, star }: {
  openMember: () => void;
  starred: boolean;
  star: () => void;
  event: Message;
  previous?: Message;
  inspect: (url: string) => void;
  keyword: string;
  filter: () => void;
  quote?: () => void;
  copy: () => void;
}) {
  const name = event.mine ? '我' : event.name || event.sender || '匿名成员';
  const split = !previous || day(event.at) !== day(previous.at) || event.at - previous.at >= 300000;
  const pos = keyword ? event.text.toLowerCase().indexOf(keyword.toLowerCase()) : -1;
  return (
    <>
      {split && <time className="chat-separator">{formatTime(event.at)}</time>}
      <article data-chat-id={event.key} className={'chat-line' + (event.mine ? ' mine' : '')}>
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
      </article>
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
  compose: () => void;
  image: string;
  setImage: (image: string) => void;
  editor: import('preact').RefObject<HTMLTextAreaElement>;
}) {
  const [emoji, openEmoji] = useState(false);
  const tools = useRef<HTMLDivElement>(null);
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
  const [upload, openUpload] = useState(false);
  const {can, save, busy} = useConsole();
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
    <footer className="chat-editor">
      <div className="chat-tools" ref={tools}>
        <Button variant="ghost" title="表情" aria-label="表情" aria-expanded={emoji} disabled={sending} onClick={() => openEmoji(!emoji)}><Smile /></Button>
        {mention && <Button variant="ghost" aria-label="提及成员" title="提及成员" disabled={sending} onClick={mention}><AtSign /></Button>}
        {can('upload') && can('view.assets') && typeof navigator.mediaDevices?.getDisplayMedia==='function' &&
          <Button variant="ghost" title="选择窗口或屏幕截图，预览后上传" aria-label="截图" disabled={sending || busy || capturing} onClick={takeSnapshot}><Scissors /></Button>}
        {can('upload') && can('view.assets') && <Button variant="ghost" title="添加图片" aria-label="添加图片" disabled={sending} onClick={() => openUpload(true)}><ImageIcon /></Button>}
        <Button variant="ghost" title="气泡设计器" aria-label="气泡设计器" disabled={sending} onClick={compose}><Layers /></Button>
        <Button variant="ghost" className="ml-auto" aria-label="查看聊天记录" title="查看聊天记录" onClick={records}><History /></Button>
      </div>
      {upload && <Dialog title="添加图片" close={() => openUpload(false)}><Upload choose={id => { setImage(id); openUpload(false); }} /></Dialog>}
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
        const file = e.clipboardData?.files[0];
        if (!file || !file.type.startsWith('image/')) return;
        e.preventDefault();
        previewImage(file);
      }} ref={editor} className="qq9-text-input" aria-label="消息内容" placeholder="" value={text} readOnly={sending} aria-busy={sending}
        onInput={event => setText(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.isComposing || event.keyCode === 229) return;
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
