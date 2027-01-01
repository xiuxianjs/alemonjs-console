import { readBots, readProfile, recentOverview, viewRead } from '@/api/viewReads';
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
import { type Bot as Account, type Snapshot, type Row } from '@/api/contacts';
import { Avatar } from '@/components/ui/avatar';
import { useConsole } from './shared';
import type { messageStats } from '../../../src/features/statistics/messages';

type BotProfile = { name?: string; avatar?: string };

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
          }}
        />
      )}
    </span>
  );
}

export const AccountChoice = createContext({
  account: '',
  setAccount: (_id: string) => {},
  bots: [] as Account[],
  load: (_rows: Account[]) => {}
});
export const useAccount = () => useContext(AccountChoice);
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
  const [q, set] = useState('');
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
      <div className='client-label'>{title}</div>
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
  const { bots, load } = useAccount();
  const [profile, set] = useState<{ name?: string; avatar?: string }>();
  const bot = bots.find(x => x.key === account);
  useEffect(() => {
    if (!can('view.recent') && !can('view.friends') && !can('view.groups')) {
      load([]);
      return;
    }
    let active = true;
    void readBots(sessionId)
      .then(rows => {
        if (!active) return;
        load(rows);
        if (!account && rows[0]) setAccount(rows[0].key);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sessionId, online]);
  useEffect(() => {
    let active = true;
    set(undefined);
    if (bot && !bot.routingBlocked && ['ready', 'observed'].includes(bot.state))
      void readProfile(sessionId, bot.key)
        .then(rows => {
          if (active) set(rows[0]);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [bot?.key, bot?.state, bot?.routingBlocked, sessionId]);
  return (
    <>
      <div className='client-head'>
        <details
          key={page}
          onFocusOut={e => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.open = false;
          }}
          onKeyDown={e => {
            if (e.key === 'Escape') e.currentTarget.open = false;
          }}
        >
          <summary title='切换机器人'>
            <BotAvatar account={account} id={bot?.BotId} profile={profile} />
            <b>{profile?.name || (bot ? bot.BotId : '选择机器人')}</b>
            <ChevronDown size={15} />
          </summary>
          <div
            className='client-popup'
            onClick={e => {
              if ((e.target as Element).closest('button')) e.currentTarget.parentElement!.removeAttribute('open');
            }}
          >
            <small>切换机器人</small>
            {bots.map(b => (
              <button key={b.key} className='account-option' aria-pressed={account === b.key} onClick={() => setAccount(b.key)}>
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
            {allowed(5) && <button onClick={() => go(5)}>打开聊天室</button>}
            {allowed(13) && <button onClick={() => go(13,'records')}>消息记录设置</button>}
            {can('view.runtime') && <button onClick={() => go(0,'runtime')}>运行状态</button>}
          </div>
        </details>
      </div>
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
  const [query, search] = useState('');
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
  const entries: Entry[] = [{ title: '运营概览', hint: '运行状态与今日动态', icon: 'LayoutDashboard', active: true, run: () => go(0) }];
  if (allowed(11))
    entries.push({ title: '入群申请', hint: '查看群聊申请与处理记录', icon: 'Users', run: () => go(allowed(10) ? 10 : 11, 'join') });
  if (allowed(10)) entries.push({ title: '好友申请', hint: '查看新朋友', icon: 'MessageCircle', run: () => go(10) });
  if (allowed(1)) entries.push({ title: '消息推送', hint: '新建推送与查看发送结果', icon: 'Send', run: () => go(1) });
  const matches = (recent?.items ?? []).filter(row => [row.id, row.name, row.note].some(s => s?.toLowerCase().includes(query)));
  return (
    <List entries={entries} title='常用功能与会话' onSearch={search}>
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
