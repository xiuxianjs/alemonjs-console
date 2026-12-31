import { useEffect, useState } from 'preact/hooks';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import type { Group } from '../../../src/features/groups/rules';
import type { getGroupInteraction, Period } from '../../../src/features/groups/interaction';
type Stats = Awaited<ReturnType<typeof getGroupInteraction>>;
export function InteractionStats({
  group,
  request,
  ranking
}: {
  group: Group;
  request: <T>(method: string, input: unknown) => Promise<T>;
  ranking: boolean;
}) {
  const [period, select] = useState<Period>('today'),
    [page, go] = useState(1),
    [data, show] = useState<Stats>(),
    [error, report] = useState(''),
    [tick, refresh] = useState(0);
  useEffect(() => {
    let current = true;
    show(undefined);
    report('');
    request<Stats>('getGroupInteraction', { ...group, period, page })
      .then(d => {
        if (current) show(d);
      })
      .catch(e => {
        if (current) report(String(e));
      });
    return () => {
      current = false;
    };
  }, [group, period, page, tick]);
  const bars = data
    ? data.days.length === 1
      ? data.hourly.map((n, i) => ({ label: i + ' 时', n }))
      : data.days.map(d => ({ label: new Date(d.date + data.zone * 3600000).toISOString().slice(5, 10), n: d.messages }))
    : [];
  const peak = Math.max(1, ...bars.map(x => x.n));
  return (
    <Card>
      <div className='row'>
        <h2>群聊数据</h2>
        <NativeSelect
          aria-label='互动统计周期'
          value={period}
          onChange={e => {
            select(e.currentTarget.value as Period);
            go(1);
          }}
        >
          <option value='today'>今日</option>
          <option value='yesterday'>昨日</option>
          <option value='week'>本周</option>
          <option value='month'>本月</option>
          <option value='7d'>近 7 天</option>
          <option value='30d'>近 30 天</option>
        </NativeSelect>
        <Button onClick={() => refresh(tick + 1)}>刷新统计</Button>
      </div>
      {error ? (
        <p role='alert'>{error}</p>
      ) : !data ? (
        <p>正在读取…</p>
      ) : (
        <>
          <div className='grid gap-2 grid-cols-2 my-3'>
            {[
              ['消息量', data.messages],
              ['活跃成员', data.active]
            ].map(([title, n]) => (
              <div className='rounded-lg bg-muted p-3'>
                <small>{title}</small>
                <strong className='block text-xl'>{n}</strong>
              </div>
            ))}
          </div>
          {data.messages > 0 ? (
            <>
              <div className='flex items-end gap-1 h-24' aria-label='发言量趋势'>
                {bars.map(x => (
                  <div
                    title={x.label + ' · ' + x.n + ' 条'}
                    aria-label={x.label + ' · ' + x.n + ' 条'}
                    style={{
                      height: Math.max(2, (x.n / peak) * 100) + '%',
                      background: x.n ? '#0d9488' : 'var(--muted)',
                      borderRadius: '3px 3px 0 0',
                      flex: 1
                    }}
                  />
                ))}
              </div>
              <div className='flex justify-between'>
                <small>{bars[0].label}</small>
                <small>最高 {peak} 条</small>
                <small>{bars[bars.length - 1].label}</small>
              </div>
            </>
          ) : (
            <p>该时段暂无发言记录</p>
          )}
          {ranking && (
            <>
              <h3 className='mt-4'>公开发言榜 · {data.total} 人</h3>
              {data.items.map(x => (
                <div className='flex gap-3 py-2 items-center border-b'>
                  <strong>{x.rank}</strong>
                  <span className='min-w-0 break-all flex-1'>{x.name}</span>
                  <b>{x.messages} 次</b>
                </div>
              ))}
              {(data.page > 1 || data.total > data.size) && (
                <div className='row mt-3'>
                  <Button disabled={data.page === 1} onClick={() => go(data.page - 1)}>
                    上一页
                  </Button>
                  <span>第 {data.page} 页</span>
                  <Button disabled={data.page * data.size >= data.total} onClick={() => go(data.page + 1)}>
                    下一页
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </Card>
  );
}
