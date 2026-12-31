import { useEffect, useState } from 'preact/hooks';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/native-select';
import { Input } from '@/components/ui/input';
import { useConfirm } from '@/components/ui/alert-dialog';
import { useConsole } from './shared';
import { titles, kinds } from './GroupReports';
import type { ReportKind } from '../../../src/features/groups/report-settings';
import type { Group, Rules } from '../../../src/features/groups/rules';
import type { ReportRun, listGroupReportRuns } from '../../../src/features/groups/report-history';
type History = Awaited<ReturnType<typeof listGroupReportRuns>>;
const results = { confirmed: '发送成功', failed: '发送失败', unconfirmed: '送达未确认', pending: '发送中' };
const sources = { scheduled: '定时', retry: '重试', test: '测试', manual: '手动', resend: '补发', legacy: '旧记录' };
const modes: Record<string, string> = { image: '图片', buttons: '图片与按钮', text: '文字' };
const localDate = (stamp: number, zone: number) => new Date(stamp + zone * 3600000).toISOString().slice(0, 10);
const period = (r: ReportRun) => (r.from ? localDate(r.from, r.zone) + ' 至 ' + localDate(r.until - 1, r.zone) : '旧记录未保存周期');
export function ReportDelivery({
  group,
  rules,
  revision,
  request,
  dirty
}: {
  group: Group;
  rules: Rules;
  revision: number;
  dirty: boolean;
  request: <T>(method: string, input: unknown) => Promise<T>;
}) {
  const { can } = useConsole(),
    ask = useConfirm();
  const read = can('groups.listGroupReportRuns'),
    test = can('groups.testGroupReport'),
    resend = can('groups.resendGroupReport'),
    retry = can('groups.retryGroupReport');
  const enabled = kinds.filter(k => rules.interaction && rules[k].enabled);
  const [kind, setKind] = useState<ReportKind>(enabled[0] ?? 'daily'),
    [date, setDate] = useState('');
  const [filter, select] = useState(''),
    [state, status] = useState(''),
    [from, start] = useState(''),
    [until, end] = useState('');
  const [page, go] = useState(0),
    [tick, reload] = useState(0),
    [history, show] = useState<History>(),
    [error, fail] = useState(''),
    [message, notify] = useState(''),
    [busy, wait] = useState(false);
  const name = group.platform + ' / ' + group.botId + ' / ' + group.groupId;
  const target = { platform: group.platform, botId: group.botId, groupId: group.groupId };
  useEffect(() => {
    if (!read) return;
    let live = true;
    show(undefined);
    fail('');
    const a = Date.parse(from),
      b = Date.parse(until);
    if ((from && !Number.isFinite(a)) || (until && !Number.isFinite(b)) || a >= b) {
      fail('结束时间须晚于开始时间');
      return;
    }
    request<History>('listGroupReportRuns', {
      ...target,
      ...(filter ? { kind: filter } : {}),
      ...(state ? { state } : {}),
      ...(from ? { from: a } : {}),
      ...(until ? { until: b } : {}),
      limit: 10,
      offset: page * 10
    })
      .then(data => {
        if (live) show(data);
      })
      .catch(e => {
        if (live) fail(String(e));
      });
    return () => {
      live = false;
    };
  }, [read, page, tick, filter, state, from, until, name]);
  async function send(method: 'retryGroupReport' | 'resendGroupReport' | 'testGroupReport', prior?: ReportRun) {
    if (busy || dirty) return;
    const action = method === 'testGroupReport' ? '测试发送' : prior ? '重试' : '补发';
    const title = action + titles[prior?.kind ?? kind];
    const scope = prior
      ? period(prior)
      : method === 'testGroupReport'
      ? '上一完整周期，带【测试】标记'
      : date + ' 所属周期，可能与已发消息重复';
    wait(true);
    try {
      if (
        !(await ask({
          title,
          description:
            name + (rules.channelId ? ' · 频道 ' + rules.channelId : '') + '。' + scope + '。将按当前配置实际发送到群内，所有成员可见。',
          action: '确认发送',
          destructive: true
        }))
      )
        return;
      notify('正在发送…');
      const output = await request<ReportRun>(method, {
        ...target,
        revision,
        confirm: true,
        ...(prior ? { id: prior.id } : { kind, ...(method === 'resendGroupReport' ? { date } : {}) })
      });
      notify(title + ' · ' + results[output.state] + ' ' + output.reason);
      go(0);
    } catch (e) {
      notify(String(e) + '。请先刷新记录核对送达结果。');
    } finally {
      wait(false);
      reload(x => x + 1);
    }
  }
  if (!read && !test && !resend) return null;
  return (
    <Card>
      <h3>报表推送</h3>
      <p>当前群 · {name}。可在页面上方切换群聊。</p>
      {dirty && <small>请保存或放弃配置修改后再发送。</small>}
      {enabled.length > 0 && (test || resend) && (
        <fieldset disabled={busy || dirty} className='flex flex-wrap items-end gap-2 my-3 min-w-0'>
          <label>
            发送报表
            <NativeSelect aria-label='发送报表' value={kind} onChange={e => setKind(e.currentTarget.value as ReportKind)}>
              {enabled.map(k => (
                <option value={k}>{titles[k]}</option>
              ))}
            </NativeSelect>
          </label>
          {test && <Button onClick={() => send('testGroupReport')}>测试发送</Button>}
          {resend && (
            <>
              <label>
                报表所属日期
                <Input aria-label='报表所属日期' type='date' value={date} onInput={e => setDate(e.currentTarget.value)} />
              </label>
              <Button disabled={!date} onClick={() => send('resendGroupReport')}>
                手动补发
              </Button>
            </>
          )}
        </fieldset>
      )}
      {message && <p role='status'>{message}</p>}
      {read && (
        <>
          <h3>推送记录</h3>
          <small>按浏览器当地时间筛选发送时间，不含结束时刻。保留 90 天。送达未确认时，请先核对群消息。</small>
          <div className='grid gap-2 sm:grid-cols-2 my-3'>
            <label>
              报表类型
              <NativeSelect
                aria-label='筛选报表类型'
                value={filter}
                onChange={e => {
                  select(e.currentTarget.value);
                  go(0);
                }}
              >
                <option value=''>全部类型</option>
                {kinds.map(k => (
                  <option value={k}>{titles[k]}</option>
                ))}
              </NativeSelect>
            </label>
            <label>
              发送结果
              <NativeSelect
                aria-label='筛选发送结果'
                value={state}
                onChange={e => {
                  status(e.currentTarget.value);
                  go(0);
                }}
              >
                <option value=''>全部结果</option>
                {Object.entries(results).map(([k, v]) => (
                  <option value={k}>{v}</option>
                ))}
              </NativeSelect>
            </label>
            <label>
              开始时间
              <Input
                type='datetime-local'
                aria-label='推送开始时间'
                value={from}
                onInput={e => {
                  start(e.currentTarget.value);
                  go(0);
                }}
              />
            </label>
            <label>
              结束时间
              <Input
                type='datetime-local'
                aria-label='推送结束时间'
                value={until}
                onInput={e => {
                  end(e.currentTarget.value);
                  go(0);
                }}
              />
            </label>
          </div>
          <Button onClick={() => reload(x => x + 1)}>刷新推送记录</Button>
          {error ? (
            <p role='alert'>{error}</p>
          ) : !history ? (
            <p>正在查询…</p>
          ) : (
            <>
              {!history.total && <p>暂无匹配的推送记录</p>}
              {history.items.map(r => (
                <article key={r.id} className='border-b py-3 grid gap-1'>
                  <strong>
                    {titles[r.kind]} · {sources[r.source]}
                    {r.test && r.source !== 'test' ? '（测试）' : ''} · {results[r.state]}
                  </strong>
                  <small>
                    {new Date(r.started).toLocaleString()} · {modes[r.mode] || '—'}
                    {r.channelId ? ' · 频道 ' + r.channelId : ''}
                  </small>
                  <span>{period(r)}</span>
                  {r.reason && <p className='break-all'>{r.reason}</p>}
                  {r.parent && <small>原记录 {r.parent.slice(0, 10)}</small>}
                  <small>记录 {r.id.slice(0, 10)}</small>
                  <div className='row'>
                    {retry && r.retryable && (
                      <Button
                        disabled={
                          busy || dirty || !enabled.includes(r.kind) || r.channelId !== rules.channelId || r.zone !== rules.interactionZone
                        }
                        onClick={() => send('retryGroupReport', r)}
                      >
                        重试发送
                      </Button>
                    )}
                    {resend && !!r.from && enabled.includes(r.kind) && r.zone === rules.interactionZone && (
                      <Button
                        disabled={busy || dirty}
                        onClick={() => {
                          setKind(r.kind);
                          setDate(localDate(r.from, r.zone));
                          notify('已填入补发日期，请核对后点击手动补发。');
                        }}
                      >
                        填入补发日期
                      </Button>
                    )}
                  </div>
                </article>
              ))}
              {history.total > 10 && (
                <div className='row'>
                  <Button disabled={!page} onClick={() => go(page - 1)}>
                    上一页
                  </Button>
                  <span>
                    第 {page + 1} 页 · 共 {history.total} 条
                  </span>
                  <Button disabled={(page + 1) * 10 >= history.total} onClick={() => go(page + 1)}>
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
