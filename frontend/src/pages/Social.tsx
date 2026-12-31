import { ContactBook } from './ContactBook';
import { useDelivery, ReachInfo } from './Delivery';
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
  tabs,
  mode,
  account,
  group,
  manageGroup,
  views
}: {
  tabs?: import('preact').ComponentChildren;
  manageGroup?: (group?: { platform: string; botId: string; groupId: string }) => void;
  views?: Map<string, { bot: string; query: string; page: number; tools?: boolean; focusId?: string }>;
  mode: string;
  account?: Bot;
  group?: Item;
}) {
  const { sessionId, can } = useConsole();
  const [snapshot, storeSnapshot] = useState<Snapshot>();
  const [requestError, setRequestError] = useState('');
  const [history, showHistory] = useState(false);
  const [profile, openProfile] = useState<ContactProfileQuery>();
  const [differences, compare] = useState(false);
  const [importing, toggleImport] = useState(false);
  const [managing, manage] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const requestStatus = useRef<HTMLParagraphElement>(null);
  const firstAction = useRef<HTMLDivElement>(null);
  const previous = useRef(views?.get(mode));
  const [profileSlot, connectProfile] = useState<HTMLDivElement | null>(null);
  const [tools, showTools] = useState(previous.current?.tools ?? false);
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
  async function accounts(refresh = false) {
    await run(async () => {
      const [live, stored] = await Promise.allSettled([
        call<Bot[]>('bots', { refresh }),
        contacts<{ platform: string; botId: string; features?: string[] }[]>(sessionId, mode === 'requests' ? 'requestAccounts' : 'accounts')
      ]);
      const unavailable = live.status === 'rejected' && stored.status === 'rejected';
      setAccountError(unavailable);
      if (unavailable) throw Error('无法读取在线账号和本地名单，请检查服务连接后点击「刷新账号」。');
      const result = live.status === 'fulfilled' ? live.value : [];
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
      setBots(result);
      select(
        result.find((x) => x.key === (key || previous.current?.bot))?.key ||
          result.find((x) => x.features.includes(mode))?.key ||
          result[0]?.key ||
          ''
      );
    });
  }
  useEffect(() => {
    if (!account) void accounts(true);
  }, []);
  function load(restorePage = 0, refresh = false, notice = '') {
    if (!readable) return;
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
            for (const x of page) if (x.name !== '入群申请') all.set(x.id, x);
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
          notify(notice || (
            snapshot.updatedAt
              ? '名单更新 · ' + new Date(snapshot.updatedAt).toLocaleString() + (snapshot.partial ? ' · 本地名单可能含历史或人工条目' : '')
              : '暂无本地快照'
          ));
        }
        go(restorePage);
      });
  }
  useEffect(() => {
    set([]);
    storeSnapshot(undefined);
    openProfile(undefined);
    compare(false);
    if (!key) return;
    const restore = previous.current?.bot === key ? previous.current : undefined;
    previous.current = undefined;
    showTools(restore?.tools ?? tools);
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
          (buttons?.[index] ?? buttons?.[index - 1] ?? heading.current)?.focus();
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
  const rows = items.filter((x) => (x.name + x.id + x.note).toLowerCase().includes(q.trim().toLowerCase()));


  const layout = directory && readable && !!bot;
  const activeContact = layout && !tools ? rows.find(x=>x.id===focusId) ?? rows[0] : undefined;
  const selectContact = (id: string) => {
    focusContact(id);
    showTools(!id);
  };
  const pageCount = Math.ceil(rows.length / 30);
  const current = Math.min(page, Math.max(0, pageCount - 1));
  const pageRows = rows.slice(current * 30, current * 30 + 30);
  const delivery = useDelivery({ bot, kind, data: snapshot, pageRows, query: q, busy, wait, message, notify });
  useLayoutEffect(() => {
    if (page !== current) go(current);
    if (key && !busy) views?.set(mode, { bot: key, query: q, page: current, tools, focusId });
  }, [current, page, q, key, busy, mode, views, tools, focusId]);
  const searchControl = (
                <SearchInput
                  placeholder='搜索名称或 ID'
                  value={q}
                  onValueChange={(value) => {
                    search(value);
                    go(0);
                  }}
                />
  );
  return (
    <Card className={layout ? 'contact-layout' + (tools ? ' with-tools' : '') : ''}>
      {!layout && tabs}
      <div className='row contact-controls'>

        <h2 tabIndex={-1} ref={heading}>
          {kind === 'friends' && ['wechat-official', 'line'].includes(bot?.Platform || '')
            ? '关注者'
            : kind === 'friends' && ['slack', 'mattermost', 'zulip'].includes(bot?.Platform || '')
            ? '工作区通讯录'
            : names[kind]}{' '}
          {readable && '· ' + rows.length}
        </h2>
        {manageGroup && (!readable || (!busy && !items.length)) && (
          <Button variant='outline' disabled={busy} onClick={() => manageGroup()}>选择已知群聊</Button>
        )}
        <div className={layout ? 'book-tools' : 'contents'}>
        {directory && delivery.rate}
        {bot && directory && readable && <SyncPolicyButton key={key + kind} scope={{ platform: bot.Platform, botId: String(bot.BotId), kind }} />}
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
        {bot && directory && readable && (
          <ContactTransfer
            key={bot.key + kind}
            scope={{ platform: bot.Platform, botId: String(bot.BotId), kind }}
            busy={busy}
            saved={msg => {
              search('');
              load(0, false, msg);
            }}
          />
        )}
        {bot && ['friends', 'groups'].includes(kind) && can('contacts.import') && can('view.friends') && can('view.groups') && (
          <>
            <Button variant='outline' disabled={busy} onClick={() => toggleImport(true)}>
              批量识别 ID
            </Button>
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
            <Button disabled={busy} variant='outline' onClick={() => manage(true)}>
              分组与标签
            </Button>
            {managing && (
              <AudienceDialog
                account={{ platform: bot.Platform, botId: String(bot.BotId) }}
                kind={kind}
                selected={delivery.selected.map(x => x.id)}
                directory={items}
                close={() => manage(false)}
              />
            )}
          </>
        )}
        </div>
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
              {bots.map((b) => (
                <option value={b.key}>
                  {b.Platform} · {b.BotId}
                  {b.state === 'offline' ? '（离线）' : ''}
                </option>
              ))}
            </NativeSelect>
            <Button disabled={busy} onClick={() => void accounts(true)}>
              刷新账号
            </Button>
          </div>
        )}
      </div>
      {accountError && bot && !busy && <p role='alert'>刷新失败，当前仍显示上一次的账号信息。</p>}
      {message && <p ref={requestStatus} tabIndex={-1} role='status' className='break-all'>{message}</p>}
      {busy && <Loading>正在与适配器通信…</Loading>}
      {!bot && !busy && !accountError && <Empty>未发现机器人。请等待平台连接或收到首条事件后刷新账号。</Empty>}
      {bot && (
        <>
          <div className='actions mt-2 contact-status'>
            <Badge variant={!bot.routingBlocked && bot.state === 'ready' ? 'success' : 'secondary'}>
              {bot.routingBlocked ? '账号无法唯一定位，仅可读取本地记录' : bot.state === 'ready' ? '在线' : bot.state === 'observed' ? '已收到事件，连接状态未知' : bot.state}
            </Badge>
            {(kind === 'friends' || kind === 'groups') && <small>{bot.features.includes(kind) ? '支持平台同步' : '无远程列表'}</small>}
            {bot.seen > 0 ? <small>最近记录 · {new Date(bot.seen).toLocaleString()}</small> : <small>离线快照 · 只读</small>}
          </div>
          {directory && <div className='contact-batch'>{delivery.toolbar}</div>}
          {!readable ? <p>当前账号无名单读取权限。</p> : !bot.features.includes(kind) && !directory ? (
            <Empty>当前适配器未开放此功能</Empty>
          ) : (
            <>
              {kind === 'requests' && (
                <>
                  <p>好友申请和群邀请保留 24 小时。入群申请请从联系人中的群聊进入对应群。结果未确认的申请请在平台核对。</p>
                  <label>
                    <input type='checkbox' disabled={busy} checked={history} onChange={(e) => showHistory(e.currentTarget.checked)} />{' '}
                    显示已处理申请
                  </label>
                </>
              )}
              <div className='row toolbar mt-4 contact-refresh'>
                {!layout && searchControl}
                {(kind === 'requests' || (bot.features.includes(kind) && can('contacts.sync'))) && (
                  <Button disabled={kind === 'requests' ? busy : disabled} onClick={() => load(current, true)}>
                    刷新列表
                  </Button>
                )}
              </div>
              {kind === 'requests' && requestError && <p role='alert' className='warn break-all'>
                读取申请失败，请点击「刷新列表」重试。{items.length > 0 && '当前保留上次记录，审批已暂停。'}{requestError}
              </p>}
              {!busy && !rows.length && !requestError && (
                <Empty>{q ? '没有匹配记录，请调整搜索条件' : kind === 'requests' ? history ? '暂无申请记录' : '暂无待处理申请' : '暂无' + names[kind] + '记录'}</Empty>
              )}
              <div ref={firstAction} className={layout ? 'contact-workspace' : ''}>
                {layout && bot && <ContactBook key={key+kind} tabs={tabs}
                  controls={<div className="contact-finder">{searchControl}
                    <Button variant="ghost" aria-label={tools?'收起名单工具':'名单工具'} aria-pressed={tools} title="同步、导入和批量推送" onClick={()=>showTools(!tools)}>{tools?'−':'+'}</Button></div>}
                  scope={{platform:bot.Platform,botId:String(bot.BotId),kind}}
                  profileSlot={profileSlot || undefined} rows={rows} selected={activeContact?.id || ''} choose={selectContact} version={bookVersion}/>}
                <div className={activeContact ? 'contact-detail min-w-0' : 'min-w-0'}>
                {!activeContact && layout && rows.length > 0 && <Button variant="ghost" onClick={()=>showTools(false)}>返回资料</Button>}
                {(activeContact ? [activeContact] : pageRows).map((x) => (
                  <ListItem key={JSON.stringify([x.id, x.server])}>
                    {directory && !activeContact && delivery.checkbox(x)}
                    <ItemContent className='flex items-center gap-3'>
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
                        {directory && !activeContact && <ReachInfo row={x} privateChat={kind === 'friends'} />}
                        {kind === 'members' && x.lastSeen && <small>最近发言 · {new Date(x.lastSeen).toLocaleString()}</small>}
                      </div>
                    </ItemContent>
                    {activeContact && <div className="contact-facts">
                      <div><span>{kind==='groups'?'群号':'好友 ID'}</span><b>{x.id}</b></div>
                      <div><span>{kind==='groups' && !x.manual && !x.localNote && /^\d+$/.test(x.note) ? '群成员' : '备注'}</span>
                        <span>{x.note ? (kind==='groups' && !x.manual && !x.localNote && /^\d+$/.test(x.note) ? x.note+' 人' : x.note) : '未设置'}</span></div>
                      <div ref={connectProfile} className="profile-membership"/>
                      {kind==='groups' && !x.server && !x.manual && <GroupPreview key={key+x.id} bot={bot} id={x.id} />}
                      <div><span>来源</span><span>{x.manual?'手动录入':'平台通讯录'}</span></div>
                      {!!snapshot?.updatedAt && <div><span>最近更新</span><span>{new Date(snapshot.updatedAt).toLocaleString()}</span></div>}
                    </div>}
                    {activeContact && <details className="contact-reach"><summary>消息送达信息</summary>
                      <ReachInfo row={x} privateChat={kind === 'friends'} />
                    </details>}
                    <ItemActions data-request={kind === 'requests' ? true : undefined}>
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
                      {kind === 'requests' && !requestError && (!x.state || x.state === 'pending') && (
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
              {!activeContact && <Pagination page={current} pages={pageCount} onChange={go} start={heading} />}
            </>
          )}
        </>
      )}
      {members && bot && (
        <Sheet title={members.name + ' · 群成员'} close={() => enter(undefined)}>
          <Social mode='members' account={bot} group={members} />
        </Sheet>
      )}
      {directory && delivery.dialogs}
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
  const permission = reach.relation === 'removed' ? '已退群' : '主动消息 ' + ({ yes: '允许', no: '禁止', unknown: '未知' }[reach.proactive] || '未知');
  return (
    <details className='text-sm'>
      <summary className='cursor-pointer'>
        {[group.members != null ? group.members + ' 人' : '', group.category, permission].filter(Boolean).join(' · ')}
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
        <p>资料更新 {new Date(group.at).toLocaleString()}</p>
      </div>
    </details>
  );
}
