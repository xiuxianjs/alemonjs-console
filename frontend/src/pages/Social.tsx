import { useTask } from './PushTask';
import { readBots, readProfile, savedAccounts } from '@/api/viewReads';
import {ChevronDown} from 'lucide-preact';
import {BotAvatar, useAccount} from './Client';
import { DialogHost } from '@/components/ui/dialog';
import { ContactBook } from './ContactBook';
import { useDelivery, ReachStatus } from './Delivery';
import SyncPolicyButton from './ContactSyncPolicy';
import { pushNotice } from './PushHistory';
import { lazy, Suspense } from 'preact/compat';
import type { ReplyBlock } from '@/api/console';
import { Item as ListItem, ItemContent, ItemActions } from '@/components/ui/item';
import { DropdownMenu, type MenuAction } from '@/components/ui/dropdown-menu';
import { Sheet } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { useDraft } from './drafts';
import { Empty } from '@/components/ui/empty';
import { SearchInput } from '@/components/ui/input-group';
import { Pagination } from '@/components/ui/pagination';
import { Avatar } from '@/components/ui/avatar';
import { Loading } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { contacts, type Snapshot } from '@/api/contacts';
import { admin } from '../api/console';
import ContactProfileEditor, { ContactDifferences } from './ContactProfileEditor';
import type { ContactProfileQuery } from '../../../src/features/contacts/profile';
import ContactTransfer from './ContactTransfer';
import { ContactImport } from './ContactImport';
import { AudienceDialog } from './PushAudience';
import { useConsole, Dialog } from './shared';
const DirectMessage = lazy(() => import('./DirectMessage'));
type Bot = { requiresMemberRole?: boolean; routingBlocked?: boolean; Platform: string; BotId: string; key: string; features: string[]; state: string; seen: number };
type Item = {
  destination?: import('@/api/contacts').Row['destination'];
  requestKind?: 'friend' | 'invitation';
  reach?: import('@/api/contacts').Row['reach'];
  state?: string;
  localName?: boolean;
  localNote?: boolean;
  server?: boolean;
  manual?: boolean;
  lastSeen?: number;
  role?: string;
  protected?: boolean;
  id: string;
  name: string;
  note: string;
};
const names: Record<string, string> = {
  friends: '好友',
  groups: '群聊',
  members: '成员',
  requests: '申请',
  sendUser: '发送私信',
  sendGroup: '发送群消息',
  deleteFriend: '删除好友',
  rename: '修改群名',
  leave: '退出群聊',
  kick: '移出群聊',
  card: '修改名片',
  mute: '禁言',
  admin: '设为管理员',
  decide: '同意申请'
};
function GroupPreview({ bot, id }: { bot: Bot; id: string }) {
  const { sessionId, can } = useConsole();
  const [info, update] = useState<{ name:string; description:string; memberCount:number; ownerId:string }>();
  const [members, show] = useState<Snapshot>();
  const [error, fail] = useState('');
  const [pending, wait] = useState(false);
  useEffect(() => {
    let live = true;
    if (can('view.groups') && bot.features.includes('members')) {
      void contacts<Snapshot>(sessionId,'members',bot,false,'',0,id).then(data=>{
        if(live) show(data);
      }).catch(e=>{ if(live) fail(String(e)); });
    }
    return () => {live=false;};
  },[sessionId,bot.key,id]);
  async function read() {
    wait(true);
    fail('');
    try {
      const res = await fetch('./api/groups/getGroupInfo',{
        method:'POST', headers:{'X-Panel-Session':sessionId,'Content-Type':'application/json'},
        body:JSON.stringify({platform:bot.Platform,botId:String(bot.BotId),groupId:id}),
        signal:AbortSignal.timeout(15000)
      });
      const result=await res.json();
      if (!res.ok) throw Error(result.message || '未获取到群资料');
      update(result.data);
    } catch(e) { fail(String(e)); }
    finally { wait(false); }
  }
  return <>
    {can('groups.getGroupInfo') && bot.features.includes('groups') && <div>
      <span>群资料</span><Button variant="ghost" disabled={pending} onClick={read}>{pending?'读取中…':info?'刷新群资料':'读取群资料'}</Button>
    </div>}
    {error && <p role="alert">{error}</p>}
    {info && <>
      <div><span>群介绍</span><span>{info.description || '暂无介绍'}</span></div>
      {info.ownerId && <div><span>群主</span><span>{info.ownerId}</span></div>}
      {info.memberCount >= 0 && <div><span>平台成员数</span><span>{info.memberCount} 人</span></div>}
    </>}
    {!!members?.items.length && <div><span>已同步成员</span><span className="flex flex-wrap gap-1">
      {members.items.slice(0,8).map(m=><span key={m.id} title={(m.name||m.id)+' · '+m.id}><Avatar name={m.name||m.id}/></span>)}
    </span></div>}
  </>;
}
export default function Social({
  openChat, pushPicker, startNew, onOpen, changeKind, onSubmitPush, invitationsOnly,
  showRequests, returnDirectory, embedded,
  joinInbox,
  tabs: renderTabs,
  mode,
  account,
  group,
  manageGroup,
  views
}: {
  joinInbox?: (platform: string, botId: string) => import('preact').ComponentChildren;
  openChat?: (key:string,room:import('@/api/contacts').Row)=>void;
  pushPicker?: boolean;
  startNew?: number;
  onOpen?: () => void;
  changeKind?: (kind: 'friends' | 'groups') => void;
  onSubmitPush?: (id:string) => void;
  invitationsOnly?: boolean;
  showRequests?: boolean;
  returnDirectory?: () => void;
  embedded?: boolean;
  tabs?: (total?: number) => import('preact').ComponentChildren;
  manageGroup?: (group?: { platform: string; botId: string; groupId: string }) => void;
  views?: Map<string, { bot: string; query: string; page: number; focusId?: string }>;
  mode: string;
  account?: Bot;
  group?: Item;
}) {
  const { sessionId, can } = useConsole();
  const choice=useAccount();
  const task=useTask();
  const [snapshot, storeSnapshot] = useState<Snapshot>();
  const [requestError, setRequestError] = useState('');
  const [groupVersion, refreshGroups] = useState(0);
  const [history, showHistory] = useState(false);
  const [profile, openProfile] = useState<ContactProfileQuery>();
  const [differences, compare] = useState(false);
  const [importing, toggleImport] = useState(false);
  const [managing, manage] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const refreshList = useRef<HTMLButtonElement>(null);
  const requestStatus = useRef<HTMLParagraphElement>(null);
  const firstAction = useRef<HTMLDivElement>(null);
  const previous = useRef(views?.get(mode));
  const [profileSlot, connectProfile] = useState<HTMLDivElement | null>(null);

  const [accountError, setAccountError] = useState(false);
  const [bots, setBots] = useState<Bot[]>(account ? [account] : []),
    [key, select] = useState(account?.key ?? ''),
    [members, enter] = useState<Item>(),
    [items, set] = useState<Item[]>([]),
    [busy, wait] = useState(false),
    [message, notify] = useState(''),
    [q, search] = useState(''),
    [page, go] = useState(0);
  const [edit, open] = useState<{ op: string; target: Item; title: string; value?: boolean | number }>(),
    [text, type] = useState('');
  const bot = bots.find((x) => x.key === key),
    kind = group ? 'members' : mode;
  const [bookVersion, refreshBook] = useState(0);
  useEffect(() => focusContact(''), [key,q,page]);
  const [focusId, focusContact] = useState('');
  const directory = kind === 'friends' || kind === 'groups';
  const readable = !directory || can('view.' + kind);
  const call = <T,>(op: string, extra: object = {}) => admin<T>(sessionId, 'social', '', { bot: key, op, group: group?.id, ...extra });
  async function run(task: () => Promise<void>) {
    wait(true);
    notify('');
    try {
      await task();
    } catch (e) {
      notify(String(e));
    } finally {
      wait(false);
    }
  }
  const [identity, identify] = useState<{name?:string;avatar?:string}>();
  const [menuOpen, toggleMenu] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let live = true;
    identify(undefined);
    toggleMenu(false);
    if (key && !pushPicker && !embedded && !group && bot && bot.state !== 'offline') {
      void readProfile(sessionId, key).then(list=>{
        if(live) identify(list[0]);
      }).catch(()=>{});
    }
    return ()=>{live=false};
  }, [key, sessionId, bot?.state]);
  useLayoutEffect(()=>{
    if(!menuOpen)return;
    const outside = (e:Event)=>{
      if(!menu.current?.contains(e.target as Node) && !trigger.current?.contains(e.target as Node))toggleMenu(false);
    };
    const escape = (e:KeyboardEvent)=>{
      if(e.key==='Escape'){toggleMenu(false);trigger.current?.focus()}
    };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('keydown',escape);
    };
  },[menuOpen]);
  const botTitle = identity?.name || (bot ? bot.Platform + ' · ' + bot.BotId : '暂无账号');
  async function accounts(refresh = false) {
    await run(async () => {
      const [live, stored] = await Promise.allSettled([
        readBots(sessionId, refresh, true),
        mode === 'requests' && !joinInbox ? contacts<{ platform: string; botId: string; features?: string[] }[]>(sessionId, 'requestAccounts') : savedAccounts(sessionId, refresh)
      ]);
      const unavailable = live.status === 'rejected' && stored.status === 'rejected';
      setAccountError(unavailable);
      if (unavailable) throw Error('无法读取在线账号和本地名单，请检查服务连接后点击「刷新账号」。');
      let result = live.status === 'fulfilled' ? [...live.value] : [];
      if (live.status === 'rejected' || stored.status === 'rejected') notify('部分账号加载失败，请检查服务连接和存储配置');
      if (stored.status === 'fulfilled') {
        const saved = stored.value;
        for (const a of saved)
          if (!result.some((b) => b.Platform === a.platform && String(b.BotId) === a.botId)) {
            result.push({
              Platform: a.platform,
              BotId: a.botId,
              key: JSON.stringify([a.platform, a.botId]),
              features: mode === 'requests' ? ['requests'] : a.features ?? [],
              seen: 0,
              state: 'offline'
            });
          }
      }
      if (mode === 'requests' && !joinInbox) {
        const records = new Set(stored.status === 'fulfilled' ? stored.value.map(a => JSON.stringify([a.platform, a.botId])) : []);
        result = result.map(b =>
          b.features.includes('requests') || !records.has(b.key) ? b : { ...b, features: [...b.features, 'requests'], routingBlocked: true });
      }
      setBots(result);
      select(
        result.find((x) => x.key === (key || task?.initial?.bot || (!pushPicker && !group && !embedded && choice.account) || previous.current?.bot))?.key ||
          result.find((x) => x.features.includes(mode))?.key ||
          result[0]?.key ||
          ''
      );
    });
  }
  useEffect(() => {
    if (!account) void accounts();
  }, []);
  function load(restorePage = 0, refresh = false, notice = '') {
    if (!readable || joinInbox) return;
    if (bot && (bot.features.includes(kind) || kind === 'friends' || kind === 'groups'))
      void run(async () => {
        if (kind === 'requests') {
          setRequestError('');
          const all = new Map<string, Item>();
          for (let offset = 0; ; offset += 200) {
            const page = await call<Item[]>(kind, { history, offset }).catch(error => {
              setRequestError(error instanceof Error ? error.message : String(error));
              return undefined;
            });
            if (!page) return;
            const size = all.size;
            for (const x of page) all.set(x.id, x);
            if (page.length < 200 || all.size === size) break;
          }
          set([...all.values()]);
          notify('');
        } else {
          const get = (force: boolean) => contacts<Snapshot>(sessionId, kind, bot, force, '', 0, group?.id, true);
          let snapshot = await get(refresh);
          if (
            kind === 'members' &&
            bot.features.includes(kind) &&
            can('contacts.sync') &&
            !refresh &&
            !snapshot.updatedAt &&
            !['offline', 'stopped', 'connecting', 'reconnecting', 'idle', 'failed'].includes(bot.state)
          )
            snapshot = await get(true);
          storeSnapshot(snapshot);
          set(snapshot.items);
          notify(notice);
        }
        go(restorePage);
      });
  }
  useEffect(() => {
    showManual(false);
    setMulti(false);
    showDirectoryPush(false);
    set([]);
    storeSnapshot(undefined);
    openProfile(undefined);
    compare(false);
    if (!key) return;
    const restore = previous.current?.bot === key ? previous.current : undefined;
    previous.current = undefined;

    focusContact(restore?.focusId ?? '');
    search(restore?.query ?? '');
    go(0);
    load(restore?.page);
  }, [key, kind, history]);
  const disabled = busy || !bot || !!bot.routingBlocked || !['ready', 'observed'].includes(bot.state);
  function operation(x: Item, op: string, title = names[op], value?: boolean | number): MenuAction {
    return {
      label: title,
      danger: ['deleteFriend', 'leave', 'kick'].includes(op) || (op === 'decide' && value === false),
      onSelect: () => {
        notify('');
        type(op === 'mute' ? '600' : '');
        open({ op, target: x, title, value });
      }
    };
  }
  const allowedAction = (op: string) => can(op === 'sendUser' || op === 'sendGroup' ? 'push.createPush' : 'social.' + op);
  function action(x: Item, op: string, title?: string, value?: boolean | number) {
    if ((op === 'sendUser' || op === 'sendGroup') && x.reach?.blockedReason) return null;
    if (!allowedAction(op) || !bot?.features.includes(op)) return null;
    const channelServer = op === 'sendGroup' && !x.manual && !x.reach && ['discord', 'kook', 'qq-bot'].includes(bot.Platform);
    if (openChat && !channelServer && !x.server && (op==='sendUser' || op==='sendGroup')) {
      const scope = op==='sendUser' ? 'user' : 'group';
      return <Button disabled={disabled} onClick={()=>openChat(bot.key,{
        ...x, scope, destination:x.destination ?? {scope,id:x.id}
      })}>发消息</Button>;
    }
    const item = operation(x, op, title, value);
    return (
      <Button
        aria-label={kind === 'requests' ? item.label + ' · ' + x.name + ' · ' + x.note : undefined}
        variant={item.danger ? 'destructive' : 'outline'}
        disabled={disabled}
        onClick={item.onSelect}
      >
        {item.label}
      </Button>
    );
  }
  function more(x: Item, choices: [string, string?, (boolean | number)?][]) {
    const actions = choices.filter(([op]) => allowedAction(op) && bot?.features.includes(op)).map((args) => operation(x, ...args));
    return actions.length ? <DropdownMenu label={x.name + ' 更多操作'} disabled={disabled} items={actions} /> : null;
  }
  function memberActions(x: Item) {
    if (!bot) return null;
    if (x.id === String(bot.BotId)) return <small>当前机器人</small>;
    if (x.protected) return <small>受保护成员</small>;
    const role = x.role?.toLowerCase();
    if (role === 'owner' || role === '群主') return <small>群主</small>;
    const managesRoles = bot.requiresMemberRole ?? bot.features.includes('admin');
    if (managesRoles && ['admin', 'administrator', '管理员'].includes(role ?? ''))
      return action(x, 'admin', '取消管理员', false) ?? <small>管理员</small>;
    if (managesRoles && !['member', 'normal', 'ordinary', '成员'].includes(role ?? ''))
      return <small>身份未确认，请刷新成员列表</small>;
    return (
      <>
        {action(x, 'card')}
        {more(x, [
          ['mute'],
          ['mute', '解除禁言', 0],
          ['admin', '设为管理员', true],
          ['kick']
        ])}
      </>
    );
  }
  const input = edit && edit.value === undefined && ['rename', 'card', 'mute'].includes(edit.op);
  const guard = useDraft(!!input && text !== (edit?.op === 'mute' ? '600' : ''));
  async function submit(blocks?: ReplyBlock[], route?: Record<string, unknown>) {
    if (!edit) return;
    const { op, target, value } = edit;
    await run(async () => {
      const result = await call<{ state: string }>(op, {
        confirm: true,
        group: group?.id || (kind === 'groups' ? target.id : undefined),
        user: kind === 'friends' || group ? target.id : undefined,
        id: target.id,
        ...(blocks ? { blocks, ...route } : { value: value ?? (op === 'mute' ? Number(text) : text) })
      }).catch((error) => {
        if (op === 'decide') {
          open(undefined);
          requestAnimationFrame(() => requestStatus.current?.focus());
          set(items.map((x) => (x.id === target.id ? { ...x, state: 'unknown', note: x.note + ' · 请刷新列表并核对结果' } : x)));
          const reason = error instanceof Error ? error.message : String(error);
          throw Error(target.name + ' · ' + edit.title + '结果未确认，请刷新列表并在平台核对。' + reason);
        }
        throw error;
      });
      open(undefined);
      notify(blocks ? pushNotice(result) : target.name + (op === 'decide' ? ' · ' + target.note : '') + ' · ' + edit.title + '成功');
      if (op === 'decide') {
        const index = rows.findIndex((row) => row.id === target.id) % 30;
        requestAnimationFrame(() => {
          const buttons = firstAction.current?.querySelectorAll<HTMLButtonElement>('[data-request] button:first-child');
          const fallback = heading.current?.getClientRects().length ? heading.current : refreshList.current;
          (buttons?.[index] ?? buttons?.[index - 1] ?? fallback)?.focus();
        });
      }
      if (op === 'decide' && history) {
        set(
          items.map((x) =>
            x.id === target.id ? { ...x, state: result.state ?? 'completed', note: x.note + (value ? ' · 已同意' : ' · 已拒绝') } : x
          )
        );
      } else if (['kick', 'leave', 'deleteFriend', 'decide'].includes(op)) {
        const remaining = items.filter(x => x.id !== target.id || x.server !== target.server);
        set(remaining);
        if (directory && snapshot) storeSnapshot({ ...snapshot, items: remaining, total: remaining.length, stats: undefined });
      }
      if (op === 'admin') {
        const role = value ? 'admin' : 'member';
        set(items.map(x => x.id === target.id ? { ...x, role, note: value ? '管理员' : '普通成员' } : x));
      }
      if (['rename', 'card'].includes(op)) set(items.map((x) => (x.id === target.id && !x.localName ? { ...x, name: text } : x)));
    });
  }
  const scope =
    bot && (kind === 'friends' || kind === 'groups') && can('view.' + kind) && can('contacts.import') && can('push.manageLists')
      ? { platform: bot.Platform, botId: String(bot.BotId), kind: kind as ContactProfileQuery['kind'] }
      : undefined;
  const [labelSelection,setLabelSelection] = useState<string[]>([]);
  const [multi, setMulti] = useState(false);
  const [manualTarget, showManual] = useState(false);
  const [directoryPush, showDirectoryPush] = useState(false);
  const pushHeading = useRef<HTMLHeadingElement>(null);
  const [inviteTab, showInvites] = useState(false);
  const invites = invitationsOnly || (inviteTab && (!can('view.moderation') || !!joinInbox));
  useEffect(() => showInvites(false), [!!joinInbox, key]);
  const rows = items.filter(x => kind !== 'requests' || (x.requestKind ?? (x.name === '群邀请' ? 'invitation' : 'friend')) === (invites ? 'invitation' : 'friend')).filter((x) => (x.name + x.id + x.note).toLowerCase().includes(q.trim().toLowerCase()));


  const layout = directory && readable && !!bot;
  const inbox = kind === 'requests';
  const shell = directory || inbox;
  useEffect(()=>{if(key && shell && !account && !pushPicker && !group && !embedded)choice.setAccount(key)},[key]);
  const activeContact = layout ? rows.find(x=>x.id===focusId) ?? rows[0] : undefined;
  const selectContact = (id: string) => {
    if (showRequests) returnDirectory?.();
    focusContact(id);

  };
  const pageCount = Math.ceil(rows.length / 30);
  const current = Math.min(page, Math.max(0, pageCount - 1));
  const pageRows = rows.slice(current * 30, current * 30 + 30);
  const tabs = renderTabs?.(layout ? snapshot?.stats?.total ?? snapshot?.items.length : undefined);
  const delivery = useDelivery({ inline: pushPicker, startNew, onOpen, onSubmitPush, bot, kind, data: snapshot, pageRows, query: q, busy, wait, message, notify });
  useLayoutEffect(() => {
    if (page !== current) go(current);
    if (!joinInbox && key && !busy) views?.set(mode, { bot: key, query: q, page: current, focusId });
  }, [current, page, q, key, busy, mode, views, focusId]);
  const searchControl = (
                <SearchInput
                  placeholder={embedded && inbox ? '搜索申请人或 ID' : '搜索名称或 ID'}
                  value={q}
                  onValueChange={(value) => {
                    search(value);
                    go(0);
                  }}
                />
  );
  useEffect(() => {
    if (!pushPicker || !startNew) return;
    setMulti(false);
    showManual(false);
    const frame = requestAnimationFrame(()=>document.querySelector<HTMLElement>('.push-address input[type=search],.push-address textarea,.push-address .search-field input')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [startNew]);
  const pushAllowed = layout && can('view.push') && (delivery.canSend || can('push.manageRate'));
  const pushTitle = kind === 'friends' ? '好友推送' : '群聊推送';
  if (pushPicker) {
    const byId = manualTarget || !readable || !snapshot?.items.length || !delivery.reviewIds;
    return <div className="push-picker" data-writing={delivery.editing}>
      <aside className="push-address">
        <div className="task-picker-head"><h3>选择发送对象</h3><small>单击直接编写，选择「多选」可跨页群发</small></div>
        <div className="push-account">
          <NativeSelect aria-label="发送账号" value={key} disabled={busy} onChange={e=>select(e.currentTarget.value)}>
            {bots.map(b=><option key={b.key} value={b.key}>{b.Platform} · {b.BotId}</option>)}
          </NativeSelect>
          <Button variant="ghost" disabled={busy} onClick={()=>accounts(true)}>刷新账号</Button>
        </div>
        <div className="push-kind">
          {(['friends','groups'] as const).map(k => <button key={k} type="button" disabled={busy} aria-label={k==='friends'?'指定好友':'指定群聊'}
            aria-pressed={kind === k} onClick={() => changeKind?.(k)}>{k === 'friends' ? '好友' : '群聊'}</button>)}
          {delivery.reviewIds && !!snapshot?.items.length && !manualTarget && <button type="button" aria-pressed={multi} disabled={busy}
            onClick={()=>{ if(multi) delivery.clearSelection(); setMulti(!multi); }}>{multi ? '取消多选' : '多选'}</button>}
          {delivery.canSend && readable && !!snapshot?.items.length && delivery.reviewIds && <button type="button" disabled={busy} aria-pressed={manualTarget}
            onClick={()=>showManual(!manualTarget)}>{manualTarget ? '从名单选择' : '指定 ID 发送'}</button>}
        </div>
        {task?.initial && !task.initial.recipients.length && <small>已复用正文，请重新选择收件人。发送时间和重试设置已重置。</small>}
        {task?.initial && key && key!==task.initial.bot && <p role="alert">原发送账号不可用，请核对后重新选择。</p>}
        {busy && !bot && <Loading>正在读取名单…</Loading>}
        {!delivery.editing && message && <p role="status">{message}</p>}
        {bot && <>
          {delivery.warnings}
          {byId ? delivery.toolbar : <>
            {searchControl}
            <div className="push-targets" role="region" aria-label="推送候选名单">
              {!pageRows.length && !busy && <Empty>没有匹配的联系人</Empty>}
              {pageRows.map(x=><div className="book-line" key={x.id} data-active={delivery.activeId===x.id}>
                {multi && delivery.checkbox(x)}
                <button className="push-person" disabled={busy || !delivery.canTarget(x)} onClick={()=>multi ? delivery.toggleTarget(x) : delivery.openTarget(x)}>
                  <Avatar name={x.name || x.id} groupId={x.id}/>
                  <span><b>{x.name || x.id}</b><small>{x.note ? x.note+' · ' : ''}{x.id}</small>{(x.reach?.blockedReason || x.reach?.relation === 'removed' || x.reach?.proactive === 'no') && <ReachStatus row={x} privateChat={kind==='friends'}/>}</span>
                </button>
              </div>)}
            </div>
            <Pagination page={current} pages={pageCount} onChange={go} start={heading}/>
            {multi ? delivery.actions : delivery.rate}
          </>}
        </>}
      </aside>
      {!delivery.editing && <div className="push-idle"><span>选择好友或群聊，开始发送消息</span></div>}
      {bot && delivery.dialogs}
    </div>;
  }
  const picker = directoryPush && pushAllowed && (
    <section className="push-picker stack">
      <h3>发送对象</h3>
      <h3 ref={pushHeading} tabIndex={-1} className="break-all text-sm">
        发送账号 · {bot?.Platform} · {bot?.BotId}
      </h3>
      {message && <p role="status">{message}</p>}
      {busy && !bot && <Loading>正在读取名单…</Loading>}
      {bot && <>
        {delivery.warnings}
        {delivery.canSend && readable && <Button variant="outline" aria-pressed={manualTarget}
          onClick={()=>showManual(!manualTarget)}>{manualTarget ? '从名单选择' : '指定 ID 发送'}</Button>}
        {(manualTarget || !readable || !snapshot || !delivery.canSend) && delivery.toolbar}
        {!manualTarget && readable && searchControl}
        {!manualTarget && delivery.actions}
        {!manualTarget && readable && <div className="push-targets" role="region" aria-label="推送候选名单">
          {!busy && readable && !pageRows.length && <Empty>{q ? '没有匹配的联系人' : '暂无可选对象'}</Empty>}
          {pageRows.map(x=><div className="book-line" key={x.id}>
            {delivery.checkbox(x)}<Avatar name={x.name || x.id}/>
            <div className="min-w-0"><b>{x.name || x.id}</b><small>{x.note} · {x.id}</small></div>
            <ReachStatus row={x} privateChat={kind === 'friends'} />
          </div>)}
        </div>}
        {!manualTarget && <Pagination page={current} pages={pageCount} onChange={go} start={pushHeading}/>}
        {delivery.dialogs}
      </>}
    </section>
  );

  return (
    <Card className={embedded ? 'inbox-content' : shell ? 'contact-layout' + (inbox ? ' request-inbox' : !readable ? ' with-tools' : '') : ''}>
      {pushAllowed && !directoryPush && delivery.dialogs}
      {directoryPush && pushAllowed && <Dialog title={pushTitle} close={() => {
        showDirectoryPush(false);
        showManual(false);
        delivery.clearSelection();
      }}>{picker}</Dialog>}
      {!shell && tabs}
      {!embedded && <>
        <div className={shell ? 'contact-account' : 'row contact-controls'}>
        <div className="contact-identity" title={botTitle}>
          <BotAvatar account={key} id={bot?.BotId} profile={identity} />
          <strong>{identity?.name || bot?.BotId || '选择机器人'}</strong>
          {!account && <ChevronDown aria-hidden="true" size={15}/>}
        {!account && (
          <div className='actions max-w-full'>
            <NativeSelect
              className='max-w-full'
              aria-label='选择机器人'
              disabled={busy}
              value={key}
              onChange={(e) => {
                enter(undefined);
                select(e.currentTarget.value);
              }}
            >
              {inbox && !bots.length && <option value="">暂无可用账号</option>}
              {bots.map((b) => (
                <option value={b.key}>
                  {b.Platform} · {b.BotId}
                  {b.state === 'offline' ? '（离线）' : ''}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}

        </div>
        </div>
        <div className="row contact-controls">
        <h2 tabIndex={-1} ref={heading}>
          {kind === 'friends' && ['wechat-official', 'line'].includes(bot?.Platform || '')
            ? '关注者'
            : kind === 'friends' && ['slack', 'mattermost', 'zulip'].includes(bot?.Platform || '')
            ? '工作区通讯录'
            : inbox || showRequests ? joinInbox ? '新群聊' : '新朋友' : names[kind]}{' '}
          {!showRequests && !joinInbox && readable && bot && (q ? '· 匹配 ' : '· ') + rows.length}
        </h2>
        {accountError && !account && <Button disabled={busy} onClick={() => void accounts(true)}>刷新账号</Button>}
        {inbox && !joinInbox && <Button ref={refreshList} disabled={busy || !bot?.features.includes('requests')} onClick={() => load(current, true)}>刷新列表</Button>}
        <Button ref={trigger} style={{marginLeft:"auto"}} className="contact-menu-trigger" aria-expanded={menuOpen}
          onClick={()=>toggleMenu(!menuOpen)}>{directory ? (kind === 'friends' ? '好友操作' : '群聊操作') : '操作'} ▾</Button>
        <div ref={menu} className="contact-menu" hidden={!menuOpen}
          onClick={e=>{
            const action = (e.target as Element).closest('button:not([data-keep-menu])');
            if (action && menu.current?.contains(action)) {
              trigger.current?.focus();
              toggleMenu(false);
            }
          }}>
          <DialogHost.Provider value={document.body}>
          {bot && !inbox && <details className="contact-status">
            <summary>账号状态与同步详情</summary>
            <div className='actions'>
            <Badge variant={!bot.routingBlocked && bot.state === 'ready' ? 'success' : 'secondary'}>
              {bot.routingBlocked ? '账号无法唯一定位，仅可读取本地记录' : bot.state === 'ready' ? '在线' : bot.state === 'observed' ? '已收到事件，连接状态未知' : bot.state}
            </Badge>
            {(kind === 'friends' || kind === 'groups') && <small>{bot.features.includes(kind) ? '支持平台同步' : '无远程列表'}</small>}
            {bot.seen > 0 ? <small>最近记录 · {new Date(bot.seen).toLocaleString()}</small> : <small>离线快照 · 只读</small>}
          </div>
          </details>}
          {!account && !accountError && <Button disabled={busy} onClick={() => void accounts(true)}>刷新账号</Button>}
        {manageGroup && (!readable || (!busy && !items.length)) && (
          <Button variant='outline' disabled={busy} onClick={() => manageGroup()}>选择已知群聊</Button>
        )}
        {showRequests && !joinInbox && <Button disabled={busy} onClick={()=>refreshGroups(n=>n+1)}>刷新申请</Button>}
        {joinInbox && <Button disabled={busy} onClick={()=>refreshGroups(n=>n+1)}>刷新列表</Button>}
        {showRequests && directory && <div className="directory-menu-label">{names[kind]}操作</div>}
        {((bot && directory && readable && bot.features.includes(kind) && can('contacts.sync'))) &&
          <Button ref={refreshList} disabled={inbox ? busy || !bot?.features.includes('requests') : disabled} onClick={() => load(current, true)}>{showRequests ? '刷新'+names[kind]+'列表' : '刷新列表'}</Button>}
        <div className={layout ? 'book-tools' : 'contents'}>

        {bot && directory && readable && <SyncPolicyButton snapshot={snapshot} key={key + kind} scope={{ platform: bot.Platform, botId: String(bot.BotId), kind }} />}
        {scope && (
          <>
            <Button variant='outline' disabled={busy} onClick={() => compare(true)}>
              同步差异
            </Button>
            {differences && !profile && (
              <ContactDifferences saved={() => load(current)} scope={scope} close={() => compare(false)} open={openProfile} />
            )}
            {profile && (
              <ContactProfileEditor
                query={profile}
                close={() => openProfile(undefined)}
                saved={() => {
                  openProfile(undefined);
                  refreshBook(n=>n+1);
                  load(current);
                }}
              />
            )}
          </>
        )}
        {bot && ['friends', 'groups'].includes(kind) && can('contacts.import') && can('view.friends') && can('view.groups') && (
          <>
            {importing && (
              <ContactImport
                account={{ platform: bot.Platform, botId: String(bot.BotId) }}
                initial={delivery.manual}
                close={() => toggleImport(false)}
                saved={msg => {
                  toggleImport(false);
                  delivery.clearManual();
                  search('');
                  load(0, false, msg);
                }}
              />
            )}
          </>
        )}
        {bot && ['friends', 'groups'].includes(kind) && can('push.manageLists') && can('view.' + kind) && (
          <>
            {managing && (
              <AudienceDialog
                account={{ platform: bot.Platform, botId: String(bot.BotId) }}
                kind={kind}
                selected={labelSelection}
                directory={items}
                close={() => {manage(false);refreshBook(n=>n+1)}}
              />
            )}
          </>
        )}
        </div>
        </DialogHost.Provider>
        </div>
      </div></>}
      <div className={shell && !embedded ? 'contact-workspace' : 'contents'}>
                {!embedded && (layout && bot ? <ContactBook key={key+kind} tabs={tabs}
                  pushChecked={pushAllowed && delivery.reviewIds ? ids => {
                    if (!delivery.reviewIds?.(ids)) return false;
                    showManual(false);
                    showDirectoryPush(true);
                    return true;
                  } : undefined}
                  managerTools={<>
        {bot && directory && readable && (
          <ContactTransfer
            key={bot.key + kind}
            scope={{ platform: bot.Platform, botId: String(bot.BotId), kind }}
            busy={busy}
            saved={msg => {
              search('');
              refreshBook(n=>n+1);
              load(0, false, msg);
            }}
          />
        )}
                    {can('contacts.import') && can('view.friends') && can('view.groups') &&
            <Button variant='outline' disabled={busy} onClick={() => toggleImport(true)}>
              批量识别 ID
            </Button>
                    }
                  </>}
                  controls={<><div className="contact-finder">
                    {!directoryPush && searchControl}
                    {pushAllowed && <Button size="sm" variant="outline" disabled={busy} onClick={()=>showDirectoryPush(true)}>
                      {delivery.canSend ? pushTitle : '推送频率'}
                    </Button>}
                  </div>
                    {bot.routingBlocked && delivery.warnings}
                    <Pagination page={current} pages={pageCount} onChange={go} start={heading} /></>}
                  scope={{platform:bot.Platform,botId:String(bot.BotId),kind}}
                  loading={busy && !snapshot} profileSlot={profileSlot || undefined} rows={rows} selected={activeContact?.id || ''} choose={selectContact} version={bookVersion} labels={can('push.manageLists') ? ids => {setLabelSelection(ids);manage(true)} : undefined}/> :
          <aside className="contact-book"><div className="contact-finder">{searchControl}</div>{tabs}</aside>)}

        {showRequests && <div className="contact-content" key={'inbox'+key+groupVersion}>
          {joinInbox && can('view.requests') && <div className="actions px-4 pt-3">
            <Button variant="ghost" aria-pressed={!invites} onClick={()=>showInvites(false)}>入群申请</Button>
            <Button variant="ghost" aria-pressed={!!invites} onClick={()=>showInvites(true)}>群邀请</Button>
          </div>}
          {!bot ? <Empty>暂无可用账号</Empty> : joinInbox && !invites
            ? joinInbox(bot.Platform,String(bot.BotId))
            : <Social key={joinInbox ? 'invite' : 'friend'} mode="requests" embedded account={bot} invitationsOnly={!!joinInbox}/>}
        </div>}
        <div hidden={!!showRequests} className={embedded ? 'inbox-body' : shell ? 'contact-content' : 'contents'}>
      {inbox && joinInbox ? bot ? <div key={groupVersion}>{joinInbox(bot.Platform,String(bot.BotId))}</div> : <Empty>暂无可用账号</Empty> : <>
      {inbox && !invitationsOnly && (!can('view.moderation') || !embedded) && <div className="actions px-4 pt-3">
        <Button variant="ghost" aria-pressed={!invites} onClick={()=>{showInvites(false);go(0)}}>好友申请</Button>
        <Button variant="ghost" aria-pressed={invites} onClick={()=>{showInvites(true);go(0)}}>群邀请</Button>
      </div>}
      {accountError && bot && !busy && <p role='alert'>刷新失败，当前仍显示上一次的账号信息。</p>}
      {!directoryPush && message && <p ref={requestStatus} tabIndex={-1} role='status' className='break-all'>{message}</p>}
      {busy && !bot && <Loading>正在与适配器通信…</Loading>}
      {!bot && !busy && !accountError && <Empty>{inbox ? '暂无支持申请的账号或近期申请记录' : '未发现机器人。请等待平台连接或收到首条事件后刷新账号。'}</Empty>}
      {bot && (
        <>
          {!readable ? <p>当前账号无名单读取权限。</p> : !bot.features.includes(kind) && !directory ? (
            <Empty>{inbox ? (invites ? '该账号未开放群邀请' : '该账号未开放好友申请') : '当前适配器未开放此功能'}</Empty>
          ) : (
            <>
              {kind === 'requests' && (
                <>
                  <small>保留 24 小时</small>
                  {(bot.routingBlocked || bot.state === 'offline') && <p>当前账号仅可查看记录</p>}
                  <label>
                    <input type='checkbox' disabled={busy} checked={history} onChange={(e) => showHistory(e.currentTarget.checked)} />{' '}
                    显示已处理申请
                  </label>
                </>
              )}
              <div className='row toolbar mt-4 contact-refresh'>
                {(!shell || embedded) && searchControl}
                {((embedded && inbox) || (!shell && bot.features.includes(kind) && can('contacts.sync'))) && (
                  <Button ref={refreshList} disabled={kind === 'requests' ? busy : disabled} onClick={() => load(current, true)}>
                    刷新列表
                  </Button>
                )}
              </div>
              {kind === 'requests' && requestError && <p role='alert' className='warn break-all'>
                读取申请失败，请点击「刷新列表」重试。{items.length > 0 && '当前保留上次记录，审批已暂停。'}{requestError}
              </p>}
              {busy && !items.length && !snapshot && !requestError && <Loading>正在读取名单…</Loading>}
              {!busy && !rows.length && !requestError && (
                <Empty>{q ? '没有匹配记录，请调整搜索条件' : kind === 'requests' ? history ? '暂无申请记录' : '暂无待处理申请' : '暂无' + names[kind] + '记录'}</Empty>
              )}
              <div ref={firstAction} className='min-w-0'>
                <div className={activeContact ? 'contact-detail min-w-0' : 'min-w-0'}>
                  {activeContact && <h2 className="profile-title">{kind==='groups'?'群聊资料':'好友资料'}</h2>}

                {(activeContact ? [activeContact] : pageRows).map((x) => (
                  <ListItem key={JSON.stringify([x.id, x.server])}>

                    <ItemContent className={'flex items-center gap-3'+(activeContact?' profile-banner':'')}>
                      <Avatar name={x.name || x.id} openId={x.id}
                        groupId={kind === 'groups' && bot?.Platform === 'qq-bot' && !x.server ? x.id : undefined}
                        appId={kind === 'friends' && bot?.Platform === 'qq-bot' ? String(bot.BotId) : undefined} />
                      <div className='min-w-0'>
                        <b className='[overflow-wrap:anywhere]'>{x.name || x.id}</b>
                        {kind === 'groups' && !x.server && x.reach?.qqGroup && <GroupSummary reach={x.reach} />}
                        {!activeContact && <p>
                          {kind === 'requests'
                            ? x.note
                            : x.id +
                              (x.note
                                ? ' · ' + (kind === 'groups' && !x.manual && !x.localNote && /^\d+$/.test(x.note) ? x.note + ' 人' : x.note)
                                : '')}
                        </p>}
                        {kind === 'members' && x.lastSeen && <small>最近发言 · {new Date(x.lastSeen).toLocaleString()}</small>}
                      </div>
                    </ItemContent>
                    {activeContact && <div className="contact-facts">
                      <h3>{kind==='groups'?'群资料':'基本资料'}</h3>
                      <div><span>{kind==='groups'?'群号':'好友 ID'}</span><b>{x.id}</b></div>
                      <div><span>{kind==='groups' && !x.manual && !x.localNote && /^\d+$/.test(x.note) ? '群成员' : '备注'}</span>
                        <span>{x.note ? (kind==='groups' && !x.manual && !x.localNote && /^\d+$/.test(x.note) ? x.note+' 人' : x.note) : '未设置'}</span></div>
                      <div ref={connectProfile} className="profile-membership"/>
                      {kind==='groups' && !x.server && !x.manual && <GroupPreview key={key+x.id} bot={bot} id={x.id} />}
                    </div>}
                    {activeContact && <h3 className="contact-actions-title">{kind==='groups'?'管理入口':'快捷工具'}</h3>}
                    <ItemActions data-request={kind === 'requests' ? true : undefined}>
                      {pushAllowed && activeContact && delivery.singleAction(x)}
                      {scope && (
                        <Button variant='outline' disabled={busy} onClick={() => openProfile({ ...scope, id: x.id })}>
                          本地资料
                        </Button>
                      )}
                      {kind === 'groups' && manageGroup && (
                        <Button disabled={busy} onClick={() => manageGroup({
                          platform: bot.Platform, botId: String(bot.BotId), groupId: x.id
                        })}>
                          群管理
                        </Button>
                      )}
                      {x.manual && action(x, kind === 'friends' ? 'sendUser' : 'sendGroup')}
                      {kind === 'friends' && !x.manual && (
                        <>
                          {action(x, 'sendUser')}
                          {more(x, [['deleteFriend']])}
                        </>
                      )}
                      {kind === 'groups' && !x.manual && (
                        <>
                          {bot.features.includes('members') && (
                            <Button disabled={busy} onClick={() => enter(x)}>
                              成员
                            </Button>
                          )}
                          {action(x, 'sendGroup')}
                          {more(x, [['rename'], ['leave']])}
                        </>
                      )}
                      {kind === 'members' && memberActions(x)}
                      {kind === 'requests' && !bot.routingBlocked && bot.state !== 'offline' && !requestError && (!x.state || x.state === 'pending') && (
                        <>
                          {action(x, 'decide', '同意', true)}
                          {action(x, 'decide', '拒绝', false)}
                        </>
                      )}
                    </ItemActions>
                  </ListItem>
                ))}
                </div>
              </div>
              {!directory && <Pagination page={current} pages={pageCount} onChange={go} start={heading} />}
            </>
          )}
        </>
      )}
      </>}
        </div>
      </div>
      {members && bot && (
        <Sheet title={members.name + ' · 群成员'} close={() => enter(undefined)}>
          <Social mode='members' account={bot} group={members} />
        </Sheet>
      )}
      {edit && bot && (edit.op === 'sendUser' || edit.op === 'sendGroup') && (
        <Suspense fallback={<Loading>正在加载消息编辑器…</Loading>}>
          <DirectMessage
            bot={bot}
            target={edit.target}
            direct={(!!edit.target.manual || !!edit.target.reach) && !edit.target.server}
            privateChat={edit.op === 'sendUser'}
            members={
              edit.op === 'sendGroup' && bot.features.includes('members')
                ? () => call<Item[]>('members', { group: edit.target.id })
                : undefined
            }
            busy={busy}
            message={message}
            send={submit}
            close={() => open(undefined)}
          />
        </Suspense>
      )}
      {edit && !edit.op.startsWith('send') && (
        <Dialog
          title={kind === 'requests' ? edit.title + ' · ' + edit.target.name : edit.title}
          close={guard(() => !busy && open(undefined))}
        >
          <p>
            {bot?.Platform} · {bot?.BotId}　{group?.name} → {edit.target.name} · {kind === 'requests' ? edit.target.note : edit.target.id}
          </p>
          {input && (
            <label>
              {edit.op === 'mute' ? '禁言秒数' : '新名称'}
              <Input disabled={busy} value={text} onInput={(e) => type(e.currentTarget.value)} />
            </label>
          )}
          <p>将直接在平台执行，请核对账号和对象。</p>
          {message && <p className='warn'>{message}</p>}
          <Button
            variant={
              ['deleteFriend', 'leave', 'kick'].includes(edit.op) || (edit.op === 'decide' && edit.value === false)
                ? 'destructive'
                : 'default'
            }
            disabled={busy || (!!input && !text.trim())}
            onClick={() => submit()}
          >
            确认{edit.title}
          </Button>
        </Dialog>
      )}
    </Card>
  );
}

function GroupSummary({ reach }: { reach: NonNullable<Item['reach']> }) {
  const { can } = useConsole();
  const group = reach.qqGroup;
  if (!group) return null;
  return (
    <details className='text-sm'>
      <summary className='cursor-pointer'>
        {[group.members != null ? group.members + ' 人' : '', group.category].filter(Boolean).join(' · ') || '群资料'}
      </summary>
      <div className='break-all'>
        <p>群名称 {group.name || '平台未返回有效名称'}</p>
        {can('groups.getGroupInfo') && (
          <>
            {group.owner && <p>群主 OpenID {group.owner}</p>}
            {Array.isArray(group.tags) && group.tags.length > 0 && <p>标签 {group.tags.join(' · ')}</p>}
            {group.memo && <p>群介绍 {group.memo}</p>}
          </>
        )}
        {can('groups.getGroupBotInfo') && group.joinedAt && <p>机器人入群时间 {group.joinedAt}</p>}
      </div>
    </details>
  );
}
