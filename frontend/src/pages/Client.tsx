import AccountSync from './AccountSync';
import { useWorkspaceValue } from '@/lib/workspaceState';
import { readBots, savedAccounts, readProfile, recentOverview, viewRead } from '@/api/viewReads';
import { Loading } from '@/components/ui/skeleton';
import { createContext, type ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { useContext, useEffect, useState } from 'preact/hooks';
import {
  MessageCircle,
  Users,
  Send,
  LayoutDashboard,
  Settings,
  Search,
  ChevronDown,
  CircleCheck,
  Bot,
  ChartColumn,
  Workflow,
  Images,
  Terminal,
  Zap,
  Box,
  ShieldCheck,
  Database,
  RefreshCw,
  Folder,
  History,
  Menu,
  ArrowRight
} from 'lucide-preact';
import { admin } from '@/api/console';
import { contacts, type Bot as Account, type Snapshot, type Row } from '@/api/contacts';
import { Avatar } from '@/components/ui/avatar';
import { useConsole } from './shared';
import type { messageStats } from '../../../src/features/statistics/messages';

type BotProfile = { name?: string; avatar?: string; failed?:()=>void };

export function BotAvatar({ account, id, profile }: { account: string; id?: string; profile?: BotProfile }) {
  return (
    <span className='bot-avatar' aria-hidden='true'>
      <Avatar groupId={account || undefined} name={profile?.name?.trim() || id || '机'} />
      {profile?.avatar && (
        <img
          key={account + profile.avatar}
          src={profile.avatar}
          alt=''
          referrerPolicy='no-referrer'
          onError={e => {
            e.currentTarget.hidden = true;
            profile.failed?.();
          }}
        />
      )}
    </span>
  );
}

export const AccountChoice = createContext({
  account: '',
  refresh: () => {},
  bots: [] as Account[],
  current: undefined as (Account & {seen:number}) | undefined
});
export const useAccount = () => useContext(AccountChoice);
// Merge only sources the current session is entitled to read. Stored identities
// make offline history selectable, but never grant live sending capabilities.
export async function robotDirectory(session: string, can: (action: string) => boolean, refresh: boolean) {
  type Stored = {platform: string; botId: string; features?: string[]};
  const directory = ['recent','friends','groups','push'].some(k => can('view.' + k));
  const live = directory || can('view.requests');
  const [connected, stored, requests, stats, history, drafts, groups] = await Promise.allSettled([
    live ? readBots(session, refresh, true) : Promise.resolve([]),
    directory ? savedAccounts(session, refresh) : Promise.resolve([]),
    can('view.requests') ? viewRead(session, ['requests.accounts'], () =>
      contacts<Stored[]>(session, 'requestAccounts')).load(refresh) : Promise.resolve([]),
    can('view.statistics') ? viewRead(session, ['stats.accounts'], () =>
      admin<{accounts: Stored[]}>(session, 'statistics', '', { accounts: true })).load(refresh)
      .then(r => r.accounts) : Promise.resolve([]),
    can('push.history') ? admin<Stored[]>(session, 'push', '', {
      method: 'listPushes', input: { accountsOnly: true }
    }) : Promise.resolve([]),
    can('push.createPush') && can('view.push') ? admin<string[]>(session, 'push', '', {
      method: 'listPushDrafts', input: { accountsOnly: true }
    }).then(keys => keys.flatMap<Stored>(key => {
      const pair = accountParts(key);
      return pair ? [{ platform: pair[0], botId: pair[1] }] : [];
    })) : Promise.resolve([]),
    !directory && can('view.moderation') ? admin<Stored[]>(session, 'groups/knownGroups', '', {}) : Promise.resolve([])
  ]);
  const rows = new Map<string, Account>();
  if (connected.status === 'fulfilled') for (const b of connected.value) rows.set(b.key,b);
  for (const result of [stored, requests, stats, history, drafts, groups]) {
    if (result.status !== 'fulfilled' || !Array.isArray(result.value)) continue;
    const accounts: Stored[] = result.value;
    for (const a of accounts) {
      const key = JSON.stringify([a.platform,String(a.botId)]);
      if (result === requests) {
        const original = rows.get(key);
        if (!original?.features.includes('requests')) rows.set(key,{
          Platform:a.platform, BotId:String(a.botId), key, state:'offline', ...original,
          requestsReadOnly:true, features:[...(original?.features ?? []),'requests']
        });
      }
      if (!rows.has(key)) rows.set(key,{ Platform:a.platform, BotId:String(a.botId), key,
        features:a.features ?? [], state:'offline' });
    }
  }
  return [...rows.values()];
}
export const Slot = createContext<HTMLDivElement | null>(null);
export function Pane({ children, inline = false }: { children: ComponentChildren; inline?: boolean }) {
  const host = useContext(Slot);
  return host && !inline ? createPortal(<div className='client-pane'>{children}</div>, host) : <>{children}</>;
}
const glyphs = {
  MessageCircle,
  Users,
  Send,
  LayoutDashboard,
  Settings,
  Search,
  Bot,
  ChartColumn,
  Workflow,
  Images,
  Terminal,
  Zap,
  Box,
  ShieldCheck,
  Database,
  RefreshCw,
  Folder,
  History,
  Menu,
  ArrowRight
};
type Entry = { title: string; hint?: string; icon: keyof typeof glyphs; active?: boolean; run: () => void; disabled?: boolean };
export function List({
  entries,
  title,
  children,
  onSearch
}: {
  entries: Entry[];
  title: string;
  children?: ComponentChildren;
  onSearch?: (q: string) => void;
}) {
  const [q, set] = useWorkspaceValue<string>('list.' + title, '');
  const shown = entries.filter(e => (e.title + ' ' + (e.hint || '')).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Pane>
      <label className='client-find'>
        <Search size={16} />
        <input
          type='search'
          aria-label={'查找' + title}
          placeholder={'查找' + title}
          value={q}
          onInput={e => {
            set(e.currentTarget.value);
            onSearch?.(e.currentTarget.value.trim().toLowerCase());
          }}
        />
      </label>
      {shown.map(({ title, hint, icon, active, run, disabled }, i) => {
        const Icon = glyphs[icon];
        return (
          <button type='button' key={title + i} className='client-entry' aria-pressed={active} disabled={disabled} onClick={run}>
            <i>
              <Icon size={19} />
            </i>
            <span>
              {title}
              {hint && <small>{hint}</small>}
            </span>
          </button>
        );
      })}
      {!shown.length && q && !onSearch && <p>没有匹配项</p>}
      {children}
    </Pane>
  );
}
function accountParts(key: string): [string, string] | undefined {
  try {
    const pair: unknown = JSON.parse(key);
    if (Array.isArray(pair) && pair.length === 2 && pair.every(v => typeof v === 'string')) return [pair[0], pair[1]];
  } catch {
    return undefined;
  }
}
type Nav = (page: number, status?: string) => void;
export function ClientHeader({
  page,
  online,
  go,
  allowed,
  account,
  setAccount
}: {
  page: number;
  online: boolean;
  go: Nav;
  allowed: (n: number) => boolean;
  account: string;
  setAccount: (id: string) => void;
}) {
  const { sessionId, can } = useConsole();
  const { bots, refresh } = useAccount();
  const [profile, set] = useState<BotProfile>();
  const [attempt, retryProfile] = useState(0);
  const [avatarIssue, explain] = useState('');
  const bot = bots.find(x => x.key === account);
  const [syncDetails, inspectSync] = useState(false);
  useEffect(() => {
    let active = true;
    set(undefined);
    explain('');
    if (bot && !bot.routingBlocked && ['ready', 'observed'].includes(bot.state))
      void readProfile(sessionId, bot.key, attempt > 0)
        .then(rows => {
          if (!active) return;
          const row = rows.find(row => row.key === bot.key) ?? (rows.length === 1 && !rows[0].key ? rows[0] : undefined);
          if (!row?.avatar) explain('平台未返回可用头像');
          set({...row,failed:()=>{if(active) explain('头像图片加载失败');}});
        })
        .catch(() => {if (active) explain('机器人资料读取失败');});
    return () => {
      active = false;
    };
  }, [bot?.key, bot?.state, bot?.routingBlocked, sessionId, attempt]);
  return (
    <>
      <div className='client-head'>
        <details
          key={page}
          onFocusOut={e => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.open = false;
          }}
          onKeyDown={e => {
            if (e.key === 'Escape' && e.currentTarget.open) {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.open = false;
              e.currentTarget.querySelector('summary')?.focus({ preventScroll: true });
            }
          }}
        >
          <summary title='切换机器人' aria-label='切换机器人'>
            <BotAvatar account={account} id={bot?.BotId} profile={profile} />
            <b>{profile?.name || (bot ? bot.BotId : '选择机器人')}</b>
            <ChevronDown size={15} />
          </summary>
          <div
            className='client-popup robot-menu'
            onClick={e => {
              if (!(e.target as Element).closest('button')) return;
              const menu = e.currentTarget.closest('details');
              if (menu) {
                menu.open = false;
                menu.querySelector('summary')?.focus({ preventScroll: true });
              }
            }}
          >
            <small>切换机器人</small>
            <div className="robot-options" role="group" aria-label="机器人账号">
              {bots.map(b => (
                <button key={b.key} data-account={b.key} className='account-option' aria-pressed={account === b.key} onClick={() => setAccount(b.key)}>
                  <Avatar name={b.Platform} groupId={b.key} />
                  <span>
                    {b.BotId}
                    <small>
                      {b.Platform} ·{' '}
                      {b.routingBlocked ? '路由受限' : b.state === 'offline' ? '离线' : b.state === 'ready' ? '在线' : '已记录'}
                    </small>
                  </span>
                  {b.key === account && <CircleCheck size={17} />}
                </button>
              ))}
            </div>
            <div className="robot-tools">
              {bot && <button aria-haspopup="dialog" onClick={()=>inspectSync(true)}><RefreshCw size={15}/>账号状态与同步详情</button>}
              {avatarIssue && <small role="status">{avatarIssue}</small>}
              <button onClick={()=>{retryProfile(n=>n+1);refresh();}}><RefreshCw size={15}/>刷新机器人列表</button>
              {allowed(5) && <button onClick={() => go(5)}>打开聊天室</button>}
              {allowed(13) && <button onClick={() => go(13,'records')}>消息记录设置</button>}
              {can('view.runtime') && <button onClick={() => go(0,'runtime')}>运行状态</button>}
            </div>
          </div>
        </details>
      </div>
      {syncDetails && bot && <AccountSync key={bot.key} bot={bot} close={()=>inspectSync(false)} />}
      <span className='client-health' data-online={online} title={online ? '服务在线' : '服务离线'}>
        {online ? '服务在线' : '服务离线'}
      </span>
    </>
  );
}
export function OverviewList({
  go,
  allowed,
  account,
  open
}: {
  go: Nav;
  allowed: (i: number) => boolean;
  account: string;
  open: (row: Row) => void;
}) {
  const { sessionId, can } = useConsole();
  const [query, search] = useWorkspaceValue<string>('overview.query', '');
  const [attention, setAttention] = useState<{key: string; count: number}>();
  const canReadTasks = can('push.history');
  useEffect(() => {
    const pair = accountParts(account);
    if (!canReadTasks || !pair) return;
    const [platform, botId] = pair;
    let current = true;
    const summary = viewRead(sessionId, ['recent-push-attention', account], async () => {
      const result = await admin<{items: import('../../../src/features/contacts/push').PushMail[]}>(sessionId, 'push', '', {
        method: 'listPushes', input: { platform, botId, grouped: true, tasks: true, category: 'all', offset: 0, limit: 10 }
      });
      const issues = result.items.filter(r => r.items.some(item => item.state === 'failed' || item.state === 'unconfirmed'));
      const first = issues[0];
      return {count: issues.length, key: first ? JSON.stringify([first.app, first.platform, first.botId, first.plan?.root ?? first.requestId]) : ''};
    }, 10000);
    void summary.load().then(value => { if (current) setAttention(value); }).catch(() => {
      if (current) setAttention(undefined);
    });
    return () => { current = false; };
  }, [sessionId, canReadTasks, account]);
  const [recent, set] = useState<Snapshot>();
  const [error, fail] = useState(false);
  useEffect(() => {
    let active = true;
    set(undefined);
    fail(false);
    if (!account || !allowed(5)) return;
    const pair = accountParts(account);
    if (!pair) return;
    const [Platform, BotId] = pair;
    void recentOverview(sessionId, { Platform, BotId, key: account, state: '', features: [] }, can('view.chat'))
      .then(r => {
        if (active) set(r);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [account, sessionId]);
  const entries: Entry[] = [];
  if (allowed(11))
    entries.push({ title: '入群申请', hint: '查看群聊申请与处理记录', icon: 'Users', run: () => go(allowed(10) ? 10 : 11, 'join') });
  if (allowed(10)) entries.push({ title: '好友申请', hint: '查看新朋友', icon: 'MessageCircle', run: () => go(10) });
  if (canReadTasks && attention?.count) {
    entries.unshift({ title: '推送待处理', hint: '最近 10 项中有 ' + attention.count + ' 项异常', icon: 'Send', run: () => go(1, 'task:' + attention.key) });
  } else if (allowed(1)) {
    entries.push({ title: '消息推送', hint: canReadTasks ? '查看任务和发送结果' : '编写消息', icon: 'Send', run: () => go(1) });
  }
  const matches = (recent?.items ?? []).filter(row => [row.id, row.name, row.note].some(s => s?.toLowerCase().includes(query)));
  return (
    <List entries={entries} title={allowed(5) ? '常用功能与会话' : '常用功能'} onSearch={allowed(5) ? search : undefined}>
      {allowed(5) && (
        <>
          <div className='client-label'>最近会话</div>
          {matches.slice(0, 6).map(row => {
            const preview = recent?.previews?.find(
              x => x.scope === row.scope && x.id === row.id && JSON.stringify(x.destination) === JSON.stringify(row.destination)
            );
            return (
              <button key={JSON.stringify([row.scope,row.id,row.destination])} className='client-entry' onClick={() => open(row)}>
                <Avatar name={row.name || row.id} groupId={row.scope === 'group' ? row.id : undefined} />
                <span>
                  {row.name || row.id}
                  <small>{preview?.preview?.text || row.note || row.id}</small>
                </span>
              </button>
            );
          })}
          {query && !matches.length && <p>没有匹配的会话</p>}
          {!recent && account && !error && <Loading>正在读取最近会话…</Loading>}
          {(error || !account || recent && !recent.items.length) && (
            <button className='client-entry' onClick={() => go(5)}>
              {error ? '读取失败 · ' : ''}打开聊天室 <ArrowRight size={15} />
            </button>
          )}
        </>
      )}
    </List>
  );
}
export function Trend({ account, go }: { account: string; go: Nav }) {
  const { sessionId } = useConsole();
  const [data, set] = useState<Awaited<ReturnType<typeof messageStats>>>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    let live = true;
    fail(false);
    set(undefined);
    if (!account) return;
    const pair = accountParts(account);
    if (!pair) return;
    const [platform, botId] = pair;
    const day = 86400000,
      now = Date.now();
    void viewRead(sessionId, ['stats', platform, botId, '', Math.floor(now / day) - 6], () => admin<Awaited<ReturnType<typeof messageStats>>>(sessionId, 'statistics', '', {
      platform,
      botId,
      from: (Math.floor(now / day) - 6) * day,
      until: now + 1
    })).load()
      .then(x => {
        if (live) set(x);
      })
      .catch(() => { if (live) fail(true); });
    return () => {
      live = false;
    };
  }, [sessionId, account]);
  if (!data?.trend.length) return <div className="client-trend">
    <h3>消息趋势</h3>
    {failed ? <p>趋势读取失败</p> : !account || data ? <p>暂无统计数据</p> : <Loading variant="chart">正在读取消息趋势…</Loading>}
  </div>;
  const peak = Math.max(1, ...data.trend.map(t => t.messages));
  const pts = data.trend.map((t, i) => [(i * 700) / Math.max(1, data.trend.length - 1), 94 - (t.messages * 84) / peak].join(',')).join(' ');
  return (
    <div className='client-trend'>
      <div className='row'>
        <h3>
          消息趋势 <small>近 7 天 · UTC</small>
        </h3>
        <button onClick={() => go(12)}>数据分析 ›</button>
      </div>
      <svg viewBox='0 0 700 100' preserveAspectRatio='none' aria-label='每日消息量'>
        <defs>
          <linearGradient id='area' x2='0' y2='1'>
            <stop stop-color='var(--accent)' stop-opacity='.25' />
            <stop offset='1' stop-color='var(--accent)' stop-opacity='0' />
          </linearGradient>
        </defs>
        <polygon points={'0,100 ' + pts + ' 700,100'} fill='url(#area)' />
        <polyline points={pts} fill='none' stroke='var(--accent)' stroke-width='2.5' />
      </svg>
      <div className='row'>
        {data.trend.map(t => (
          <small title={t.messages + ' 条'}>{new Date(t.date).toISOString().slice(5, 10)}</small>
        ))}
      </div>
    </div>
  );
}
