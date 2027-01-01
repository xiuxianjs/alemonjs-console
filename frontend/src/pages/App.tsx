import { clearRooms } from './live-chat/roomState';
import { clearViewReads } from '@/api/viewReads';
import { observeViewport } from './viewport';
import {ClientHeader, OverviewList, Trend, Slot, AccountChoice, robotDirectory} from './Client';
import type { Group } from '../../../src/features/groups/rules';
import { RuntimeStatus } from './RuntimeStatus';
import { SyncAlerts } from './ContactSyncPolicy';
import { Sidebar } from '@/components/ui/sidebar';
import { DraftContext, useDraftGuard } from './drafts';
import { AlertDialogProvider } from '@/components/ui/alert-dialog';
import { Loading } from '@/components/ui/skeleton';
import type { ComponentChildren } from 'preact';
import { useErrorBoundary } from 'preact/hooks';
import { lazy, Suspense } from 'preact/compat';
import { Alert } from '@/components/ui/alert';
import {
  Send,
  MessageCircle,
  LayoutDashboard,
  Terminal,
  ListChecks,
  Images,
  Workflow,
  MessageSquareReply,
  Users,
  MessagesSquare,
  UserRoundCheck,
  ShieldCheck,
  Settings, ChartColumn,
  X,
  ArrowUpRight
} from 'lucide-preact';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

import { Theme } from './Theme';
import { useVisiblePoll } from './useVisiblePoll';
type Session = { cardViews: string[]; administrator: boolean; actions: string[]; id: string; remainingMs: number };

import { Toast, type Notice } from '@/components/ui/toast';
import { WorkspaceState } from '@/lib/workspaceState';
import { useMemo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { admin, AdminError, type State } from '@/api/console';
import { ConsoleContext, SavingFields } from './shared';

const PushHistory = lazy(() => import('./PushHistory'));
const Recent = lazy(() => import('./Directory'));
const Commands = lazy(() => import('./Commands'));
const AppCommands = lazy(() => import('./AppCommands'));
const PluginSettings = lazy(() => import('./PluginSettings'));
const Statistics = lazy(() => import('./Statistics'));
const GroupAdmin = lazy(() => import('./GroupAdmin'));
const Social = lazy(() => import('./Social'));
const EventReplies = lazy(() => import('./EventReplies'));
const Workflows = lazy(() => import('./Workflows'));
const Assets = lazy(() => import('./Assets'));

const embedded = window.parent !== window;
const routes = [
  'overview',
  'push-history',
  'commands',
  'app-commands',
  'assets',
  'chat',
  'workflows',
  'events',
  'friends',
  'groups',
  'requests',
  'moderation',
  'statistics', 'settings'
];
const groupRoute = (group?: Group) => '#/moderation' + (group ? '?' + new URLSearchParams({
  platform: group.platform, botId: group.botId, groupId: group.groupId
}) : '');
function readGroup() {
  if (!location.hash.startsWith('#/moderation?')) return;
  const params = new URLSearchParams(location.hash.slice('#/moderation?'.length));
  const platform = params.get('platform'), botId = params.get('botId'), groupId = params.get('groupId');
  if (platform && botId && groupId) return { platform, botId, groupId };
}
const routeIndex = () => Math.max(0, routes.indexOf(location.hash === '#/push' ? 'friends' : location.hash === '#/recent' ? 'chat' : location.hash.slice(2).split('?')[0]));
const pages = [
  '运营概览',
  '消息推送',
  '自定义指令',
  '应用指令',
  '素材库',
  '聊天室',
  '自动化工作流',
  '事件响应',
  '联系人',
  '联系人',
  '联系人',
  '群管中心',
  '数据分析', '插件配置'
];
const groups = { 工作台: [0], 会话与联系人: [5, 8], 推送与素材: [1, 4], 指令与自动化: [2, 3, 7, 6], 分析与设置: [12, 13] };
const icons = [
  LayoutDashboard,
  Send,
  Terminal,
  ListChecks,
  Images,
  MessageCircle,
  Workflow,
  MessageSquareReply,
  Users,
  MessagesSquare,
  UserRoundCheck,
  ShieldCheck,
  ChartColumn, Settings
];
function Icon({ i }: { i: number }) {
  const Glyph = icons[i];
  return <Glyph size={17} aria-hidden='true' />;
}
const destinations = Object.entries(groups).flatMap(([group, ids]) =>
  ids.map((id) => ({ id, group, label: pages[id], icon: <Icon i={id} /> }))
);
export default function App() {
  useLayoutEffect(observeViewport, []);
  return (
    <AlertDialogProvider>
      <ConsoleApp />
    </AlertDialogProvider>
  );
}
function PageBoundary({ name, home, children }: { name: string; home: () => void; children: ComponentChildren }) {
  const [error] = useErrorBoundary();
  if (!error) return <>{children}</>;
  // A rejected dynamic import can stay cached until the document is reloaded.
  return (
    <Card role='alert'>
      <h2>{name}加载失败</h2>
      <p>请检查网络后重新载入控制台。重新载入需要再次登录，也可以先返回概览。</p>
      <div className='actions mt-4'>
        <Button variant='default' onClick={() => location.reload()}>
          重新载入控制台
        </Button>
        <Button onClick={home}>返回概览</Button>
      </div>
    </Card>
  );
}
function ConsoleApp() {
  const [overviewView, setOverviewView] = useState(0);
  const { drafts, allow } = useDraftGuard();
  const [connectionError, setConnectionError] = useState('');
  const commandViews = useRef(new Map<string, { query: string; page: number }>());
  const socialViews = useRef(new Map<string, { bot: string; query: string; page: number; tools?: boolean; focusId?: string }>()).current;
  const [filter, setFilter] = useState('');
  const [recordSettings, openRecords] = useState(0);
  const [roomKey, resetRoom] = useState(0);
  const [host,slot]=useState<HTMLDivElement|null>(null);
  const [account,setAccount]=useState('');
  const [state, update] = useState<State>();
  const [directoryBots,loadBots]=useState<(import('@/api/contacts').Bot & {seen:number})[]>([]);
  const [room, setRoom] = useState(readGroup);
  const [joinInbox, setJoinInbox] = useState(() => location.hash === '#/requests?type=join');
  const [requested, go] = useState(routeIndex);
  const [online, status] = useState(false);
  const [session, setSession] = useState<Session>();
  const can = (action: string) => session?.administrator === true || session?.actions?.includes(action) === true;
  const allowed = (i: number) => {
    if (i === 5) return can('view.recent');
    if (i === 13) return session?.administrator === true;
    if (i === 1) return can('push.history') || (can('view.push') && (can('push.createPush') || can('push.manageRate')));
    return i === 0 || can('view.' + routes[i]);
  };
  const lastDirectory = useRef(8);
  if (requested === 8 || requested === 9) lastDirectory.current = requested;
  const page = allowed(requested) ? requested : 0;
  const directoryPage = page === 10 ? (allowed(lastDirectory.current) ? lastDirectory.current : allowed(9) ? 9 : 10) : page;
  const origin = history.state?.pushOrigin;
  const hasOrigin = Number.isInteger(origin) && origin >= 0 && origin < pages.length && origin !== 1 && allowed(origin);

  const showOverviewList = page === 0 && [1, 5, 10, 11].some(id => allowed(id));
  const availablePages = destinations.filter(item => allowed(item.id) || (item.id === 8 && (allowed(9) || allowed(10) || allowed(11))))
    .map(item => item.id === 8 && !allowed(8) ? { ...item, id: allowed(9) ? 9 : allowed(10) ? 10 : 11 } : item);
  useEffect(() => {
    if (session && !allowed(requested)) {
      history.replaceState(null, '', '#/overview');
      go(0);
    }
  }, [session, requested]);
  const sessionId = session?.id ?? '';
  const workspaces = useMemo(() => new Map<string,Map<string,string | number>>(), [sessionId]);
  if (!workspaces.has(account)) workspaces.set(account, new Map());
  const workspace = workspaces.get(account)!;
  if (!commandViews.current.has(account)) commandViews.current.set(account,{ query:'',page:0 });
  const workflowBots = useMemo(() => {
    const bots = new Map<string,(typeof directoryBots)[number]>();
    for (const workflow of state?.workflows ?? []) {
      const {platform, botId} = workflow.trigger.target;
      const key = JSON.stringify([platform, String(botId)]);
      if (platform && botId && !bots.has(key)) bots.set(key, {
        Platform:platform, BotId:String(botId), key, state:'offline', features:[], seen:0
      });
    }
    return bots;
  }, [state?.workflows]);
  const clientBots = useMemo(() => {
    const known = new Set(directoryBots.map(b => b.key));
    return directoryBots.concat([...workflowBots.values()].filter(b => !known.has(b.key)));
  }, [directoryBots, workflowBots]);
  const current = clientBots.find(b => b.key === account);
  const workflows = (state?.workflows ?? []).filter(({trigger:{target}}) =>
    current && target.platform === current.Platform && String(target.botId) === String(current.BotId));
  const [directoryRevision, reloadDirectory] = useState(0);
  const [directoryReady, readyDirectory] = useState(false);
  const preference = 'console.robot.' + location.pathname;
  const directoryOwner = useRef('');
  const access = JSON.stringify([session?.administrator,session?.actions]);
  useEffect(() => {
    if (!sessionId) return;
    let live = true;
    void robotDirectory(sessionId, can, directoryRevision > 0).then(rows => {
      if (!live) return;
      const owner = JSON.stringify([sessionId, access]);
      const retain = directoryOwner.current === owner;
      directoryOwner.current = owner;
      let preferred = '';
      try { preferred = sessionStorage.getItem(preference) || ''; } catch {}
      loadBots(previous => rows.map(b => ({...b,seen:b.seen ?? 0})).concat((retain ? previous : []).filter(b => !rows.some(r => r.key === b.key))
        .map(b => ({...b,state:'offline',features:[]}))));
      setAccount(old => {
        const wanted = old || preferred;
        if (wanted) {
          const available = rows.some(row => row.key === wanted) || workflowBots.has(wanted);
          return available || (retain && old) ? wanted : '';
        }
        return rows[0]?.key || workflowBots.keys().next().value || '';
      });
      readyDirectory(true);
    });
    return () => { live=false; };
  }, [sessionId, online, directoryRevision, access]);
  const active = useRef<Session | undefined>(undefined);
  function reset() {
    showMenu('');
    active.current = undefined;
    commandViews.current.clear();
    socialViews.clear();
    clearViewReads();
    readyDirectory(false);
    directoryOwner.current = '';
    try { sessionStorage.removeItem(preference); } catch {}
    loadBots([]);
    setAccount('');
    pending(false);
    publish([]);
    update(undefined);
    clearRooms();
    setSession(undefined);
    fail('');
    setFilter('');
    history.replaceState(null, '', '#/overview');
    go(0);
  }
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(()=>{
    const revoke=()=>{clearViewReads();expire();};
    window.addEventListener('console-chat-denied',revoke);
    return ()=>window.removeEventListener('console-chat-denied',revoke);
  },[session]);
  function expire() {
    if (!session || active.current !== session) return;
    reset();
    setConnectionError('运营会话已结束，请返回框架控制台重新登录。');
  }
  useEffect(() => {
    if (!session) return;
    expiry.current = setTimeout(expire, session.remainingMs);
    return () => clearTimeout(expiry.current);
  }, [session]);
  useVisiblePoll(!!session, 30000, async () => {
    try {
      const result = await admin<Session>(sessionId, 'session');
      if (active.current !== session) return;
      if (result.administrator !== session?.administrator || JSON.stringify(result.actions) !== JSON.stringify(session?.actions))
        return expire();
      status(true);
      clearTimeout(expiry.current);
      expiry.current = setTimeout(expire, result.remainingMs);
    } catch (e) {
      if (active.current !== session) return;
      if (e instanceof AdminError && e.status === 401) expire();
      else status(false);
    }
  });
  const [menu, showMenu] = useState<'' | '导航'>('');
  const main = useRef<HTMLElement>(null);
  const navigationSelected = useRef(false);
  useLayoutEffect(() => {
    if (menu || !navigationSelected.current) return;
    navigationSelected.current = false;
    main.current?.focus({ preventScroll: true });
  }, [menu]);
  const toggleNavigation = useCallback((open: boolean) => showMenu(open ? '导航' : ''), []);
  const [busy, pending] = useState(false);
  const [notices, publish] = useState<Notice[]>([]);
  const sequence = useRef(0);
  const announce = (message: string) => {
    const notice = { id: ++sequence.current, message };
    publish((current) => [...current.slice(-1), notice]);
  };
  const dismiss = useCallback((id: number) => publish((current) => current.filter((item) => item.id !== id)), []);
  const [error, fail] = useState('');
  async function save(action: string, body?: unknown) {
    if (!state || !session) return;
    pending(true);
    fail('');
    try {
      const result = await admin(sessionId, action, state.revision, body);

      if (active.current !== session) return;
      update(result);
      status(true);
      announce(action === 'state' ? '已同步运行状态' : action === 'upload' ? '图片已入库' : '已保存');
      return result;
    } catch (e) {
      if (active.current !== session) return;
      if (e instanceof AdminError && e.status === 401) {
        expire();
        return;
      }
      fail(e instanceof Error ? e.message : '请求失败');
      if (!(e instanceof AdminError)) status(false);
    } finally {
      if (active.current === session) pending(false);
    }
  }
  useLayoutEffect(() => {
    if (!session) return;
    document.querySelector('nav [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const panel = main.current;
    const list = host;
    const route = 'position.' + page;
    const y = Number(workspace.get(route) ?? 0);
    const documentY = Number(workspace.get(route + '.viewport') ?? 0);
    const offset = Number(workspace.get(route + '.list') ?? 0);
    panel?.scrollTo(0, 0);
    list?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    if (!panel) return;
    // Lazy routes may initially contain only a skeleton.
    const restore = () => {
      if (panel.querySelector('.skeleton-page, .workspace-editor')) return;
      panel.scrollTop = y;
      if (list) list.scrollTop = offset;
      if (documentY) window.scrollTo(0, documentY);
      if (window.scrollY >= documentY - 1 && panel.scrollTop >= y - 1 && (!list || list.scrollTop >= offset - 1)) stop();
    };
    const observer = new MutationObserver(restore);
    const stop = () => observer.disconnect();
    if (y || offset || documentY) {
      observer.observe(panel, {subtree:true, childList:true});
      if (list) observer.observe(list, {subtree:true, childList:true});
      restore();
    }
    const timeout = window.setTimeout(stop, 1800);
    const remember = () => {
      if (!panel.querySelector('.workspace-editor, .skeleton-page')) {
        workspace.set(route, panel.scrollTop);
        workspace.set(route + '.viewport', window.scrollY);
      }
      if (list) workspace.set(route + '.list', list.scrollTop);
    };
    window.addEventListener('scroll', remember);
    panel.addEventListener('scroll', remember);
    list?.addEventListener('scroll', remember);
    panel.addEventListener('wheel', stop);
    panel.addEventListener('touchstart', stop);
    return () => {
      stop();
      clearTimeout(timeout);
      window.removeEventListener('scroll', remember);
      panel.removeEventListener('scroll', remember);
      list?.removeEventListener('scroll', remember);
      panel.removeEventListener('wheel', stop);
      panel.removeEventListener('touchstart', stop);
    };
  }, [page, workspace, host]);
  const [chatStart, setChatStart] = useState<{key:string;room:import('@/api/contacts').Row}>();
  async function switchRobot(next: string) {
    if (busy || next === account || !clientBots.some(b => b.key === next)) return;
    if (!(await allow('切换机器人'))) return;
    setChatStart(undefined);
    setFilter('');
    setRoom(undefined);
    if (page === 11) history.replaceState(null, '', groupRoute());
    try { sessionStorage.setItem(preference, next); } catch {}
    setAccount(next);
  }
  async function navigate(i: number, status = '', group?: Group, chat?: typeof chatStart) {
    if (!allowed(i) || (busy && drafts.size)) return;
    if (i !== page && !(await allow())) return;

    if (i === page && !status && !group && !chat && !joinInbox) {
      showMenu('');
      return;
    }
    if (i === 13 && status === 'records') openRecords(n => n + 1);
    setChatStart(chat);
    setJoinInbox(status === 'join');
    navigationSelected.current = menu === '导航';
    showMenu('');
    if (i !== page || status) setFilter(status);
    if (page === i) {
      main.current?.scrollTo(0, 0);
      window.scrollTo(0, 0);
    }
    const hash = i === 11 ? groupRoute(group) : '#/' + routes[i] + (i === 10 && status === 'join' ? '?type=join' : '');
    if (location.hash !== hash) {
      const origin = i === 1 && page !== 1 ? { pushOrigin: page } : null;
      history.pushState(origin, '', hash);
    }
    setRoom(group);
    go(i);
  }
  useLayoutEffect(() => {
    const change = async () => {
      const next = routeIndex();
      const i = allowed(next) ? next : 0;
      if (next !== i) history.replaceState(null, '', '#/overview');
      const target = readGroup();
      const nextJoin = i === 10 && allowed(11) && location.hash === '#/requests?type=join';
      if (page === i && nextJoin === joinInbox && (i !== 11 || groupRoute(target) === groupRoute(room))) return;
      if ((busy && drafts.size) || !(await allow())) {
        history.replaceState(null, '', page === 11 ? groupRoute(room) : '#/' + routes[page]);
        return;
      }
      showMenu('');
      setChatStart(undefined);
      setJoinInbox(nextJoin);
      setFilter('');
      resetRoom(n => n + 1);
      setRoom(target);
      go(i);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  });
  useEffect(() => {
    let disposed = false;
    async function open() {
      try {
        const next = await admin<Session>('', 'session');
        const data = await admin(next.id);
        if (disposed) return;
        active.current = next;
        update(data);
        status(true);
        setSession(next);
      } catch (err) {
        if (!disposed) setConnectionError(err instanceof Error ? err.message : '无法连接应用，请检查框架会话。');
      }
    }
    void open();
    return () => {
      disposed = true;
    };
  }, []);
  if (!session || !state) {
    if (!connectionError) return <Loading variant="page">正在连接运营控制台…</Loading>;
    return (
      <Alert variant='destructive'>
        {connectionError}{' '}
        <a href='../../' target='_top'>
          返回框架控制台
        </a>
      </Alert>
    );
  }
  const feedback = error && (
    <Alert className='feedback row' variant={error ? 'destructive' : 'default'} role={error ? 'alert' : 'status'}>
      <div>{error}</div>
      <Button
        variant='ghost'
        size='icon'
        aria-label='关闭提示'
        onClick={() => {
          fail('');
        }}
      >
        <X aria-hidden='true' />
      </Button>
    </Alert>
  );
  return (
    <ConsoleContext.Provider value={{ can, administrator:session.administrator, cardViews: session.cardViews, state, sessionId, busy, save, feedback }}>
      <DraftContext.Provider value={drafts}>
        <AccountChoice.Provider value={{account,current,bots:clientBots,refresh:()=>reloadDirectory(n=>n+1)}}>
        <div className='shell client' data-page={page}
          data-pane={(showOverviewList || [2,3,4,6,7,12,13].includes(page) || (page===11 && room && !joinInbox)) ? 'reserved' : undefined}>
          <ClientHeader key={account} page={page} online={online} allowed={allowed} go={navigate} account={account} setAccount={switchRobot}/>

          <Sidebar
            items={availablePages}
            current={[9,10,11].includes(page) ? (allowed(8) ? 8 : allowed(9) ? 9 : allowed(10) ? 10 : 11) : page}
            select={navigate}
            mobileOpen={menu === '导航'}
            onMobileChange={toggleNavigation}
            header={null}
            bottomAction={<Theme />}
            footer={
              <>
                {!embedded && (
                  <>
                    <a className='account' aria-label='框架控制台' title='框架控制台' href='../../' target='_blank' rel='noopener noreferrer'>
                      <ArrowUpRight />
                      <span>框架控制台</span>
                    </a>
                  </>
                )}
                <small title={(online ? '服务在线' : '服务离线') + ' · v' + import.meta.env.FRAMEWORK_VERSION}>
                  <span className={online ? 'online' : 'warn'}>
                    ● <span>{online ? '服务在线' : '服务离线'}</span>
                  </span>
                  <span>　v{import.meta.env.FRAMEWORK_VERSION}</span>
                </small>
              </>
            }
          />

          <div className="client-slot" ref={slot}/>
          <WorkspaceState.Provider value={workspace}>
          <Slot.Provider value={host}>
          <main
            ref={main}
            tabIndex={-1}
            aria-label={pages[page]}
            onFocusIn={(e) => {
              const field = e.target;
              if (!(field instanceof HTMLElement) || field.closest('dialog:modal') || !field.matches('input,textarea,select')) return;
              const bar = e.currentTarget.querySelector('.saveBar');
              if (bar)
                requestAnimationFrame(() => {
                  if (
                    document.activeElement === field &&
                    bar.isConnected &&
                    field.getBoundingClientRect().bottom > bar.getBoundingClientRect().top
                  )
                    field.scrollIntoView({ block: 'center' });
                });
            }}
          >
            <div
              aria-label='控制台通知'
              role='region'
              className='console-notices pointer-events-none fixed bottom-4 right-4 z-50 grid w-80 max-w-[calc(100vw-2rem)] gap-2'
            >
              {notices.map((notice) => (
                <Toast key={notice.id} notice={notice} dismiss={dismiss} />
              ))}
            </div>
            {feedback}
            {can('view.friends') && can('view.groups') && can('contacts.sync') && can('contacts.import') && can('push.manageLists') && (
              <SyncAlerts key={account} />
            )}
            {page === 0 && (
              <>
                {showOverviewList && <OverviewList key={account} go={navigate} allowed={allowed} account={account} open={room=>navigate(5,'',undefined,{key:account,room})}/>}
                <div className="overview-body" data-view={overviewView}>
                {can('view.runtime') && <div className="overview-switch" role="group" aria-label="概览视图">
                  {['运行状态','运营数据'].map((name,i)=><button key={name} aria-pressed={overviewView===i} onClick={()=>setOverviewView(i)}>{name}</button>)}
                </div>}
                <h2 className="sr-only">运营概览</h2>
                {can('view.runtime') && <RuntimeStatus key={sessionId} sessionId={sessionId} />}
                <div className="overview-panels">
                <div className="overview-analysis">
                {allowed(12)&&<Trend key={account} account={account} go={navigate}/>}
                <div className='stats'>
                  {['已启用指令', '已启用响应', '自动化任务', '图片素材'].map(
                    (title, i) =>
                      allowed([2, 7, 6, 4][i]) && (
                        <Button key={title} onClick={() => navigate([2, 7, 6, 4][i], i === 0 ? 'enabled' : '')}>
                          <small>
                            <Icon i={[2, 7, 6, 4][i]} />
                            {title}
                          </small>
                          <strong>
                            {
                              [
                                state.rules.filter((r) => r.enabled).length,
                                state.responses.filter((r) => r.enabled).length,
                                workflows.length,
                                state.assets.length
                              ][i]
                            }
                          </strong>
                        </Button>
                      )
                  )}
                </div>
                </div>
                </div>
                {allowed(6) && (!!workflows.length || state.workflowError) && (
                  <Card>
                    <div className="row directory-heading">
                      <h2>自动化任务 · {workflows.filter(w => w.enabled).length} / {workflows.length} 启用</h2>
                      <Button variant="ghost" onClick={() => navigate(6)}>管理工作流 <ArrowUpRight aria-hidden="true" /></Button>
                    </div>
                    {workflows.slice(0,3).map(task=><button className="client-job" onClick={()=>navigate(6,task.id)} key={task.id}><Workflow size={17}/>{task.name}<small>{task.trigger.kind==='timer'?task.trigger.at:task.trigger.kind} · {task.enabled?'已启用':'已停用'}</small></button>)}
                    {state.workflowError && <Alert variant='warning'>{state.workflowError}</Alert>}
                  </Card>
                )}
                </div>
                {availablePages.length === 1 && <p>暂无可访问的业务页面，请联系管理员分配权限。</p>}
              </>
            )}
            <PageBoundary key={JSON.stringify([sessionId,account,page >= 8 && page <= 10 ? "contacts" : page])} name={pages[page]} home={() => navigate(0)}>
              <Suspense fallback={<Loading variant="page">正在加载页面…</Loading>}>
                {(!current && ([1,5,8,9,10,11].includes(page) || !directoryReady && [2,3,6,7,12,13].includes(page))) ?
                  (directoryReady ? <p role="status">{clientBots.length ? '上次使用的机器人不可用，请在左上角选择账号。' : '暂无可用机器人，请连接后在左上角刷新机器人列表。'}</p> : <Loading variant="page">正在读取机器人…</Loading>) : <>
                {page === 2 && <Commands initialFilter={filter} />}
                {page === 3 && <AppCommands view={commandViews.current.get(account)!} />}
                {page === 4 && <Assets />}
                {page === 5 && <Recent initial={chatStart?.key === account ? chatStart : undefined} />}
                {page === 1 && <PushHistory focusTask={filter.startsWith('task:') ? filter.slice(5) : undefined}
                  destination={hasOrigin && [8,9].includes(origin) ? (origin === 8 ? '好友列表' : '群聊列表') : ''}
                  back={() => history.back()}
                />}
                {page === 11 && <GroupAdmin key={roomKey} {...(joinInbox ? {initialTab:1,requestsOnly:true} : {})} inboxAccount={current && {platform:current.Platform,botId:String(current.BotId)}}
                  initialGroup={room && JSON.stringify([room.platform,room.botId]) === account ? room : undefined}
                  back={allowed(9) ? () => navigate(9) : undefined}
                  changeGroup={g => {
                    history.replaceState(null, '', groupRoute(g));
                    setRoom(g);
                  }} />}
                {page === 12 && <Statistics openSettings={allowed(13) ? () => navigate(13, 'records') : undefined} />}
                {page === 13 && <PluginSettings key={sessionId} recordRequest={filter === 'records' ? recordSettings : 0} />}
                {page >= 8 && page <= 10 && <Social
                  openChat={allowed(5) && can('view.chat') ? (key,room)=>navigate(5,'',undefined,{key,room}) : undefined}
                  tabs={() => <div className="contact-tabs" role="group" aria-label="联系人分类">
                    {allowed(10) && <Button variant="ghost" aria-label="新朋友" aria-pressed={page===10 && !joinInbox} onClick={() => navigate(10)}>新朋友</Button>}
                    {allowed(11) && <Button variant="ghost" aria-label="新群聊" aria-pressed={page===10 && joinInbox} onClick={() => navigate(allowed(10) ? 10 : 11, 'join')}>新群聊</Button>}
                    <div>{['好友','群聊'].map((label,n) => allowed(n+8) &&
                      <Button key={label} aria-label={label} aria-pressed={directoryPage===n+8} variant="ghost" onClick={() => navigate(n+8)}>{label}</Button>)}</div>
                  </div>}
                  manageGroup={directoryPage === 9 && allowed(11) ? g => navigate(11, '', g) : undefined} joinInbox={page===10 && allowed(11) && joinInbox} views={socialViews} key={directoryPage} showRequests={page===10 && directoryPage!==10} returnDirectory={()=>navigate(directoryPage)} mode={['friends', 'groups', 'requests'][directoryPage - 8]} />}
                {page === 7 && <EventReplies />}
                {page === 6 && (
                  <SavingFields>
                    <Workflows initialId={filter} />
                  </SavingFields>
                )}
                </>}
              </Suspense>
            </PageBoundary>
          </main>
          </Slot.Provider>
          </WorkspaceState.Provider>
        </div>
        </AccountChoice.Provider>
      </DraftContext.Provider>
    </ConsoleContext.Provider>
  );
}
