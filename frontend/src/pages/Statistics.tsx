import { WindowRows } from '@/components/ui/continuous';
import { useWorkspaceValue } from '@/lib/workspaceState';
import { DirectoryEmpty } from './DirectoryPane';
import { viewRead } from '@/api/viewReads';
import { MessagesSquare, Users, Terminal } from 'lucide-preact';
import { ChartColumn as EmptyIcon } from 'lucide-preact';
import { Loading } from '@/components/ui/skeleton';
import { useViewPreference } from './viewPreference';
import { Pane, useAccount } from './Client';
import { useEffect, useRef, useState } from 'preact/hooks';
import { admin, AdminError } from '@/api/console';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { useConsole } from './shared';
import type { messageStats } from '../../../src/features/statistics/messages';
type MessageStatistics = Awaited<ReturnType<typeof messageStats>>;

type Accounts = { enabled: boolean; accounts: { platform: string; botId: string }[] };
const day = 86400000;
export default function Statistics({ openSettings }: { openSettings?: () => void }) {
  const {account:preferred}=useAccount();
  const { sessionId } = useConsole();
  const [info, setInfo] = useState<Accounts>(),

    [period, setPeriod] = useViewPreference<number>('stats.period', [1,7,30,90], 7),
    [scope, setScope] = useViewPreference<string>('stats.scope', ['', 'group', 'private'], ''),
    [tab, choose] = useViewPreference<number>('stats.tab', [0,1,2], 0);
  const [query, search] = useWorkspaceValue<string>('statistics.query', ''),
    [page, go] = useWorkspaceValue<number>('statistics.page', 0);
  const [retry, retryQuery] = useState(0);
  const [version, reload] = useState(0);
  const [accountError, failAccounts] = useState('');

  const forced = useRef(false);
  const [queryError, fail] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [pending, setPending] = useState(false);
  const [snapshot, result] = useState<{id: string; value: MessageStatistics}>();
  const error = accountError || queryError;
  const account = info?.accounts.find(a => JSON.stringify([a.platform,String(a.botId)]) === preferred);
  const key = JSON.stringify(account ?? null);
  const queryId = JSON.stringify([sessionId,key,scope,period]);
  const data = snapshot?.id === queryId ? snapshot.value : undefined;
  useEffect(() => {
    let live = true;
    failAccounts('');
    setRefreshing(true);
    viewRead(sessionId, ['stats.accounts'], () => admin<Accounts>(sessionId, 'statistics', '', { accounts: true }))
      .load(version > 0)
      .then(i => {
        if (!live) return;
        forced.current = version > 0;
        setInfo(i);
      })
      .catch(e => {
        if (!live) return;
        if (e instanceof AdminError && [401,403].includes(e.status)) {
          setInfo(undefined);
          result(undefined);
        }
        failAccounts(String(e));
      })
      .finally(() => { if (live) setRefreshing(false); });
    return () => { live = false; };
  }, [sessionId,version]);
  const [lastQuery, rememberQuery] = useWorkspaceValue<string>('statistics.range', '');
  useEffect(() => {
    if (!account) return;
    const range = JSON.stringify([key, scope, period]);
    if (lastQuery !== range) { go(0); rememberQuery(range); }
  }, [key, scope, period, account]);
  useEffect(() => {
    if (data && page && page * 20 >= data.commands.length) go(0);
  }, [data, page]);
  useEffect(() => {
    if (!account) { setPending(false); return; }
    let live = true;
    setPending(true);
    fail('');
    const now = Date.now();
    const from = (Math.floor(now / day) - period + 1) * day;
    const refresh = forced.current;
    forced.current = false;
    viewRead(sessionId, ['stats', account.platform, account.botId, scope, from / day], () =>
      admin<MessageStatistics>(sessionId, 'statistics', '', { ...account, scope: scope || undefined, from, until: now + 1 })
    ).load(refresh)
      .then(value => { if (live) result({id: queryId, value}); })
      .catch(e => {
        if (!live) return;
        if (e instanceof AdminError && [401,403].includes(e.status)) result(undefined);
        fail(String(e));
      })
      .finally(() => { if (live) setPending(false); });
    return () => { live = false; };
  }, [account, queryId, retry]);
  const term = query.trim().toLowerCase();
  const commands = data?.commands.filter(c => !term || c.command.toLowerCase().includes(term) || c.app.toLowerCase().includes(term)) ?? [];

  const sections = ['消息统计', '用户统计', '指令统计'];
  const users = tab === 1;
  const metric = users ? 'users' : 'messages';
  const max = Math.max(1, ...(data?.trend.map(t => t[metric]) ?? []));
  return (
    <Card>
      <Pane>
        <div className="client-section stats-views" role="group" aria-label="数据分析">
          {sections.map((label, i) => {
            const Icon = [MessagesSquare, Users, Terminal][i];
            return (
            <Button key={label} aria-pressed={tab === i} variant={tab === i ? 'selected' : 'outline'} onClick={() => choose(i)}>
              <Icon aria-hidden="true" size={18} />{label}
            </Button>
            );
          })}
        </div>
      </Pane>
      <div className='stack min-w-0'>
        <div className='row directory-heading'>
          <h2>{sections[tab]}</h2>
          <Button variant='outline' disabled={refreshing || pending} onClick={() => reload(version + 1)}>
            刷新统计
          </Button>
        </div>
        {!info && !error && <Loading>正在读取统计账号…</Loading>}
        {error && <div className='flex flex-wrap items-center gap-2'>
          <p role='alert' className='min-w-0 break-all'>{error}</p>
          <Button variant='outline' onClick={() => accountError ? reload(n => n + 1) : retryQuery(n => n + 1)}>
            {accountError ? '重试读取账号' : '重试当前查询'}
          </Button>
        </div>}
        {info && !info.enabled && <div className="row">
          <p>采集已关闭。已有数据仍按 90 天保留。</p>
          {openSettings && <Button variant="outline" onClick={openSettings}>设置消息采集</Button>}
        </div>}
        {info && !account && <DirectoryEmpty icon={<EmptyIcon />} title="暂无统计数据">
          {info.enabled ? '收到消息后，这里会显示统计结果。' : '开启采集后，收到消息的机器人会出现在这里。'}
        </DirectoryEmpty>}
        {account && (
          <>
            <div className='grid gap-2 sm:grid-cols-2'>
              <NativeSelect aria-label='统计周期' aria-describedby='stats-period-note' value={String(period)} onChange={e => setPeriod(+e.currentTarget.value)}>
                {[1, 7, 30, 90].map(n => (
                  <option value={String(n)}>{n === 1 ? '今天' : '最近 ' + n + ' 天'}</option>
                ))}
              </NativeSelect>
              <NativeSelect aria-label='会话范围' value={scope} onChange={e => setScope(e.currentTarget.value)}>
                <option value=''>全部会话</option>
                <option value='group'>群聊</option>
                <option value='private'>私聊</option>
              </NativeSelect>
            </div>
            <p id='stats-period-note' className='text-sm text-muted-foreground'>按 UTC 零点划分日期，包含今天截至查询时的数据。</p>

            {!data && !error && <Loading>正在查询统计…</Loading>}
            {data && tab === 2 && (
              <>
                <small>按实际执行次数排序，执行完成不代表消息已送达。</small>
                {!data.commands.length && <p>此范围内暂无指令记录</p>}
                {!!data.commands.length && (
                  <div className='flex flex-wrap items-center gap-2'>
                    <Input
                      className='min-w-0 flex-1'
                      aria-label='搜索指令或应用'
                      placeholder='搜索指令或应用'
                      value={query}
                      onInput={e => {
                        search(e.currentTarget.value);
                        go(0);
                      }}
                    />
                    {query && (
                      <Button
                        variant='outline'
                        onClick={() => {
                          search('');
                          go(0);
                        }}
                      >
                        清空搜索
                      </Button>
                    )}
                    <small role='status'>
                      匹配 {commands.length} / {data.commands.length} 项
                    </small>
                  </div>
                )}
                {!!data.commands.length && !commands.length && <p>没有匹配的指令或应用</p>}
                {<WindowRows scope={"Statisticscommands:"+(term)} estimate={88} rows={commands} render={(c, index) => (
                  <article key={index} className='rounded-md border p-3 break-all'>
                    <strong>{c.command}</strong> · {c.app} ·{' '}
                    {{ custom: '自定义', dsl: '路由', regular: '正则', prefix: '前缀', exact: '精确' }[c.kind]}
                    <div className='flex flex-wrap gap-3 text-sm mt-2 tabular-nums'>
                      <span>完成 {c.completed}</span>
                      <span>失败 {c.failed}</span>
                      <span>权限拒绝 {c.denied}</span>
                      <span>参数错误 {c.invalid}</span>
                    </div>
                  </article>
                )}/>}

              </>
            )}
            {data && tab !== 2 && (
              <>
                <div className='grid grid-cols-2 gap-2 sm:grid-cols-4'>
                  {Object.entries(
                    users
                      ? {
                          活跃用户: data.users,
                          活跃天数: data.trend.filter(t => t.users > 0).length,
                          单日最高: max === 1 && !data.users ? 0 : max,
                          今日活跃: data.trend.at(-1)?.users
                        }
                      : { 收到消息: data.messages, 群聊消息: data.group, 私聊消息: data.private, 已回复: data.replied }
                  ).map(([label, n]) => (
                    <div className='rounded-md border p-3'>
                      <small>{label}</small>
                      <div className='text-2xl font-semibold tabular-nums'>{n}</div>
                    </div>
                  ))}
                </div>
                <p>
                  {users
                    ? '按机器人和用户标识去重。跨天、跨会话的同一用户在所选区间只计一次，缺失用户标识的消息不计活跃人数。'
                    : '处理异常 ' + data.errors + ' 条，尝试回复但未成功 ' + data.replyFailed + ' 条。已回复按收到的消息计数。'}
                </p>
                <h3 id='stats-trend-title'>{users ? '每日活跃用户' : '每日消息量'} · UTC</h3>
                <div
                  key={metric}
                  role='region'
                  aria-labelledby='stats-trend-title'
                  tabIndex={0}
                  className={period<=7?'client-chart':'stack max-h-96 overflow-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'}
                >
                  {(period<=7?data.trend:data.trend.slice().reverse())
                    .map(t => {
                      const date = new Date(t.date).toISOString().slice(0, 10);
                      return <div key={date} className='flex items-center gap-3 text-sm tabular-nums'>
                        <time dateTime={date} title={date + " UTC"}>{period <= 7 ? date.slice(5) : date}</time>
                        <div aria-hidden='true' className='flex-1 rounded bg-muted'>
                          <div className='h-2 rounded bg-primary' style={period<=7?{height:(100*t[metric])/max+'%'}:{ width: (100 * t[metric]) / max + '%' }} />
                        </div>
                        <strong>{t[metric]}</strong>
                      </div>;
                    })}
                </div>
                {!users && <section className="message-breakdown">
                  <h3>消息来源</h3>
                  {Object.entries({'群聊':data.group,'私聊':data.private}).map(([name,count])=>
                    <div key={name}><span>{name}</span><meter aria-label={name+'消息占比'} min={0} max={Math.max(1,data.messages)} value={count}/><b>{count}</b></div>
                  )}
                </section>}
              </>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
