import { DetailView } from '@/components/ui/detail-view';
import { useState } from 'preact/hooks';
import type { NotificationStatistics as Stats } from '../../../src/features/contacts/notification-report';
import { Button } from '@/components/ui/button';
const percent = (v: number | null) => (v === null ? '暂无明确结果' : (v * 100).toFixed(1) + '%');
const series = [
  ['confirmed', '成功', '#0d9488'],
  ['failed', '失败', '#e15a44'],
  ['unconfirmed', '未确认', '#d99b19'],
  ['pending', '处理中', '#6382ce'],
  ['cancelled', '取消', '#94a3b8']
] as const;
function Distribution({ rows, color }: { rows: { label: string; value: number | null; detail: string }[]; color: string }) {
  return (
    <div className='grid gap-3 max-h-64 overflow-auto pr-1'>
      {rows.map((x) => (
        <div className='min-w-0'>
          <div className='flex flex-wrap justify-between gap-x-2 text-sm'>
            <span className='break-all'>{x.label}</span>
            <b className='tabular-nums'>{percent(x.value)}</b>
          </div>
          <div className='h-2 rounded-full bg-muted overflow-hidden my-1'>
            <div style={{ width: 100 * (x.value ?? 0) + '%', backgroundColor: color, height: '100%' }} />
          </div>
          <small className='text-muted-foreground'>{x.detail}</small>
        </div>
      ))}
    </div>
  );
}
const endpoint = (x: Stats['routes'][number]['from']) => (x.role ? '备用 ' + x.role : '主账号') + ' · ' + x.platform + ' / ' + x.botId;
function rates(x: Stats['primary'], label: string) {
  return {
    label,
    value: x.successRate,
    detail:
      '尝试 ' +
      x.attempts +
      ' · 成功 ' +
      x.confirmed +
      ' · 失败 ' +
      x.failed +
      ' · 未确认 ' +
      x.unconfirmed +
      ' · 处理中 ' +
      x.pending +
      ' · 取消 ' +
      x.cancelled
  };
}
function Trend({ s }: { s: Stats }) {
  const [back, move] = useState(0),
    [selected, pick] = useState('');
  const width = 12,
    end = Math.max(1, s.trend.length - back),
    points = s.trend.slice(Math.max(0, end - width), end);
  const current = points.find((x) => x.start === selected) ?? points[points.length - 1];
  if (!current) return <small>当前条件下没有发送记录</small>;
  const max = Math.max(1, ...points.map((x) => x.attempts));
  return (
    <div className='grid gap-2 min-w-0'>
      <div className='flex items-center justify-between flex-wrap gap-1'>
        <small>
          {points[0].start} 至 {points[points.length - 1].start} · {s.timeZone}
        </small>
        {s.trend.length > width && (
          <div className='flex gap-1'>
            <Button variant='outline' disabled={end <= width} onClick={() => move(back + width)}>
              更早
            </Button>
            <Button variant='outline' disabled={!back} onClick={() => move(Math.max(0, back - width))}>
              更近
            </Button>
          </div>
        )}
      </div>
      <div className='flex flex-wrap gap-x-3 gap-y-1'>
        {series.map(([, title, color]) => (
          <small className='flex items-center gap-1'>
            <span className='inline-block size-2 rounded-full' style={{ backgroundColor: color }} />
            {title}
          </small>
        ))}
      </div>
      <div
        role='group'
        aria-label='发送尝试趋势图'
        className='flex gap-1 items-end justify-center border-b'
        style={{ backgroundImage: 'linear-gradient(to top, transparent 97%, var(--border) 97%)', backgroundSize: '100% 32px' }}
      >
        {points.map((x) => {
          const description = x.start + ' · ' + x.attempts + ' 次尝试 · ' + x.confirmed + ' 成功 · ' + x.failed + ' 失败';
          return (
            <button
              type='button'
              aria-label={description}
              title={description}
              aria-pressed={current.start === x.start}
              onClick={() => pick(x.start)}
              onFocus={() => pick(x.start)}
              className={
                'flex flex-1 min-w-0 flex-col items-center justify-end gap-1 rounded-t-md cursor-pointer hover:bg-muted ' +
                (current.start === x.start ? 'bg-muted' : '')
              }
              style={{ height: 160 }}
            >
              <small className='font-medium tabular-nums' style={{ fontSize: 10 }}>
                {x.attempts}
              </small>
              <span
                style={{
                  display: 'flex',
                  flexDirection: 'column-reverse',
                  width: '70%',
                  maxWidth: 38,
                  minHeight: 2,
                  borderRadius: '4px 4px 0 0',
                  overflow: 'hidden'
                }}
              >
                {series.map(([key, , color]) => (
                  <span style={{ height: (120 * x[key]) / max, backgroundColor: color }} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className='flex justify-between text-xs text-muted-foreground'>
        <span>{points[0].start}</span>
        {points.length > 1 && <span>{points[points.length - 1].start}</span>}
      </div>
      <div className='rounded-lg bg-muted p-3 text-sm' aria-live='polite'>
        <b>
          {current.start} · {current.notifications} 条通知 · {current.attempts} 次尝试
        </b>
        <div>{series.map(([key, title]) => title + ' ' + current[key]).join(' · ')}</div>
        <div>
          发送成功率 {percent(current.successRate)} · 切换 {current.switches} · 重试 {current.retries}
        </div>
      </div>
      {s.sparse && <small>时间跨度较长，仅显示有记录的周期。</small>}
    </div>
  );
}
export function NotificationCharts({ stats: s }: { stats: Stats }) {
  const [bots, showBots] = useState(false);
  return (
    <section aria-label='通知统计图表' className='grid gap-4 min-w-0'>
      <strong>发送趋势 · {{ day: '按天', week: '按周', month: '按月' }[s.period]}</strong>
      <Trend s={s} />
      <small className='text-muted-foreground'>
        按通知创建时间分组，周一为每周起点。图表按实际发送尝试计算，成功率仅计明确成功和失败。
      </small>
      <div className='grid gap-3 border-t pt-3 min-w-0'>
        <strong>失败原因分布 · {s.delivery.failed} 次</strong>
        {s.failureReasons.length ? (
          <Distribution
            color='#e15a44'
            rows={s.failureReasons.map((x) => ({ label: x.reason, value: x.share, detail: x.count + ' 次失败' }))}
          />
        ) : (
          <small>没有明确失败的发送尝试</small>
        )}
      </div>
      <div className='grid gap-3 border-t pt-3 min-w-0'>
        <div className='flex items-center flex-wrap gap-2'>
          <strong className='mr-auto'>发送成功率</strong>
          <Button aria-pressed={!bots} variant={bots ? 'outline' : 'selected'} onClick={() => showBots(false)}>
            按平台
          </Button>
          <Button aria-pressed={bots} variant={bots ? 'selected' : 'outline'} onClick={() => showBots(true)}>
            按机器人
          </Button>
        </div>
        <Distribution
          color='#0d9488'
          rows={bots ? s.senders.map((x) => rates(x, x.platform + ' / ' + x.botId)) : s.platforms.map((x) => rates(x, x.platform))}
        />
      </div>
      <div className='grid gap-3 border-t pt-3 min-w-0'>
        <strong>
          发送尝试 {s.attempts} · 主备切换 {s.switches}
        </strong>
        <small>
          {s.switchedNotifications} 条通知发生切换，其中 {s.rescued} 条在切换后成功。
        </small>
        <Distribution color='#6382ce' rows={[rates(s.primary, '主账号'), rates(s.backup, '备用账号')]} />
        {s.routes.length > 0 && (
          <DetailView title="切换路径" label={<> 切换路径（{s.routes.length}） </>}>
            <Distribution color='#6382ce' rows={s.routes.map((x) => rates(x, endpoint(x.from) + ' → ' + endpoint(x.to)))} />
          </DetailView>
        )}
      </div>
    </section>
  );
}
