import { useEffect, useState } from 'preact/hooks';
import { NativeSelect } from '@/components/ui/native-select';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { Group } from '../../../src/features/groups/rules';
import type { getGroupAnnualReport } from '../../../src/features/groups/annual';
type Data = Awaited<ReturnType<typeof getGroupAnnualReport>>;
export function AnnualStats({ group, request }: { group: Group; request: <T>(method: string, input: unknown) => Promise<T> }) {
  const [year, select] = useState(0),
    [current, setCurrent] = useState(0),
    [data, show] = useState<Data>(),
    [error, fail] = useState(''),
    [tick, reload] = useState(0);
  useEffect(() => {
    let live = true;
    show(undefined);
    fail('');
    request<Data>('getGroupAnnualReport', {
      platform: group.platform,
      botId: group.botId,
      groupId: group.groupId,
      ...(year ? { year } : {})
    })
      .then(d => {
        if (live) {
          show(d);
          setCurrent(d.currentYear);
        }
      })
      .catch(e => {
        if (live) fail(String(e));
      });
    return () => {
      live = false;
    };
  }, [group.platform, group.botId, group.groupId, year, tick]);
  const peak = Math.max(1, ...(data?.monthly ?? []));
  return (
    <Card>
      <div className='row'>
        <h3>群聊年度报告</h3>
        {current > 0 && (
          <NativeSelect aria-label='年度报告年份' value={String(year || current)} onChange={e => select(Number(e.currentTarget.value))}>
            {[current, current - 1, current - 2].map(n => (
              <option key={n} value={String(n)}>
                {n} 年
              </option>
            ))}
          </NativeSelect>
        )}
        <Button onClick={() => reload(n => n + 1)}>刷新年度统计</Button>
      </div>
      {error ? (
        <p role='alert'>{error}</p>
      ) : !data ? (
        <p>正在读取年度统计…</p>
      ) : !data.messages ? (
        <p>本年度暂无发言记录</p>
      ) : (
        <>
          <small>
            有发言记录的日期范围为 {data.firstDate} 至 {data.lastDate}，仅含机器人已记录的消息。
          </small>
          <div className='grid grid-cols-2 sm:grid-cols-4 gap-2 my-3'>
            {[
              ['消息量', data.messages],
              ['活跃成员', data.activeMembers],
              ['活跃天数', data.activeDays],
              ['最长连续天数', data.longestStreak]
            ].map(([label, value]) => (
              <div className='rounded-lg bg-muted p-3'>
                <small>{label}</small>
                <strong className='block text-xl'>{value}</strong>
              </div>
            ))}
          </div>
          <div className='flex gap-1' aria-label='年度月度趋势'>
            {data.monthly.map((n, i) => (
              <div
                key={i}
                className='flex-1 min-w-0 text-center'
                title={i + 1 + '月 · ' + n + ' 条'}
                aria-label={i + 1 + '月 · ' + n + ' 条'}
              >
                <div className='flex items-end h-24'>
                  <div
                    className='w-full rounded-t'
                    style={{ height: Math.max(2, (100 * n) / peak) + '%', background: n ? '#0d9488' : 'var(--muted)' }}
                  />
                </div>
                <small>{i + 1}</small>
              </div>
            ))}
          </div>
          <small>
            月峰值 {peak} 条 · 单日峰值 {data.peakDate}（{data.peakMessages} 条）· 发言高峰 {data.peakHour}:00
          </small>
        </>
      )}
    </Card>
  );
}
