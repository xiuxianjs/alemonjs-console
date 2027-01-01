import { DetailView } from '@/components/ui/detail-view';
import { useState, useEffect } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { admin } from '@/api/console';
import { useConsole } from './shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { useConfirm } from '@/components/ui/alert-dialog';
import { writeReportTables, type ReportTable } from '../../../src/features/contacts/sheets';
import type { ListScope } from '../../../src/features/contacts/audience';
import type { AlertTarget, AlertBackup } from '../../../src/features/contacts/notifications';
import type {
  ReportArchive,
  ReportRetention,
  ReportSchedule,
  ReportRun,
  ReportSection
} from '../../../src/features/contacts/report-schedule';
type Props = {
  scope: ListScope;
  paths: (t: AlertTarget) => AlertBackup[];
  renderTargets: (t: AlertTarget[], change: (x: AlertTarget[]) => void, prefix: string) => ComponentChildren;
  saved: AlertTarget[];
  dirty: boolean;
};
const sections: Record<ReportSection, string> = {
  overview: '通知概览',
  trend: '每日发送趋势',
  failures: '失败原因',
  platforms: '平台成功率',
  bots: '机器人成功率',
  switches: '主备账号与切换路径'
};
const titles = { day: '日报', week: '周报', month: '月报' };
const labels = {
  pending: '排队中',
  waiting: '等待发送',
  sending: '发送中',
  confirmed: '发送成功',
  failed: '发送失败',
  cancelled: '已取消',
  unconfirmed: '回执不确定'
};
const date = (ms: number) => new Date(ms).toLocaleString();
export function ReportPlans(props: Props) {
  const [period, choose] = useState<ReportSchedule['period']>('day');
  return (
        <div className='stack mt-3 min-w-0'>
          <NativeSelect
            aria-label='报表计划周期'
            value={period}
            onChange={(e) => choose(e.currentTarget.value as ReportSchedule['period'])}
          >
            {Object.entries(titles).map(([k, name]) => (
              <option value={k}>{name}</option>
            ))}
          </NativeSelect>
          <Editor key={JSON.stringify([props.scope, period])} {...props} period={period} />
        </div>
  );
}
function Editor({ scope, paths, renderTargets, saved, dirty, period }: Props & { period: ReportSchedule['period'] }) {
  const { sessionId } = useConsole(),
    ask = useConfirm();
  const [section, showSection] = useState('发送计划');
  const [draft, set] = useState<ReportSchedule>(),
    [runs, list] = useState<{ items: ReportRun[]; total: number }>();
  const [busy, lock] = useState(false),
    [error, fail] = useState(''),
    [message, notify] = useState(''),
    [offset, page] = useState(0),
    [version, refresh] = useState(0),
    [reload, reset] = useState(0);
  const [retention, policy] = useState<ReportRetention>(),
    [days, edit] = useState(''),
    [noticeDays, notice] = useState(0);
  const title = titles[period];
  const call = <T,>(method: string, input: object = {}) =>
    admin<T>(sessionId, 'push', '', { method, input: { ...scope, period, ...input } });
  useEffect(() => {
    let live = true;
    Promise.all([call<ReportRetention>('getContactSyncReportRetention'), call<ReportRetention>('getContactSyncNotificationRetention')])
      .then(([r, n]) => {
        if (live) {
          policy(r);
          edit(String(r.days));
          notice(n.days);
        }
      })
      .catch((e) => {
        if (live) fail(String(e));
      });
    call<ReportSchedule>('getContactSyncReportSchedule')
      .then((x) => {
        if (live) set(x);
      })
      .catch((e) => {
        if (live) fail(String(e));
      });
    return () => {
      live = false;
    };
  }, [sessionId, reload]);
  useEffect(() => {
    let live = true;
    const read = async () => {
      try {
        const result = await call<{ items: ReportRun[]; total: number }>('listContactSyncReports', { limit: 5, offset });
        if (live) list(result);
        const latest = await call<ReportSchedule>('getContactSyncReportSchedule');
        if (live)
          set((current) => (current?.nextAt && current.revision === latest.revision ? { ...current, nextAt: latest.nextAt } : current));
      } catch (e) {
        if (live) fail(String(e));
      }
    };
    void read();
    const timer = setInterval(() => void read(), 15000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [sessionId, version, offset]);
  const change = (patch: Partial<ReportSchedule>) => {
    if (draft) set({ ...draft, ...patch, nextAt: undefined });
    notify('');
    fail('');
  };
  async function run(fn: () => Promise<void>) {
    lock(true);
    fail('');
    notify('');
    try {
      await fn();
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  async function save() {
    if (!draft) return;
    const targets = draft.targets
      .map((t) =>
        paths(t)
          .map((a) => a.platform + ' / ' + a.botId + ' → ' + { user: '好友', group: '群聊', direct: '频道私信', channel: '频道' }[a.scope] + ' ' + a.id)
          .join('，备用 ')
      )
      .join('。');
    const where = draft.allSources ? '所有平台' : scope.platform + ' / ' + scope.botId;
    if (
      !(await ask({
        title: '确认' + title + '计划',
        description:
          (draft.enabled
            ? '将发送' + where + '的' + (scope.kind === 'friends' ? '好友' : '群聊') + '通知统计，接收对象为 ' + targets
            : '不自动发送' + title) + '。保存后将取消旧计划尚未发送的任务。',
        action: '确认保存计划'
      }))
    )
      return;
    await run(async () => {
      set(await call<ReportSchedule>('setContactSyncReportSchedule', { ...draft, confirm: true }));
      notify(title + '计划已保存');
      refresh(version + 1);
    });
  }
  async function retry(r: ReportRun, index: number) {
    if (
      !(await ask({
        title: '重试报表',
        description: '使用原报表内容，重新尝试对象 ' + (index + 1) + ' 的主备发送账号。',
        action: '确认重试'
      }))
    )
      return;
    await run(async () => {
      await call('retryContactSyncReport', { id: r.id, revision: r.revision, targetIndex: index, confirm: true });
      refresh(version + 1);
      notify('报表已加入重试队列');
    });
  }
  async function maintain(clean: boolean) {
    if (!retention) return;
    const n = Number(days);
    if (
      !(await ask({
        title: clean ? '清理到期' + title : '保存' + title + '保留期',
        description:
          scope.platform +
          ' / ' +
          scope.botId +
          ' · ' +
          (scope.kind === 'friends' ? '好友' : '群聊') +
          ' · ' +
          title +
          '。' +
          (n
            ? (clean ? '立即清理' : '每小时自动清理') + '超过 ' + n + ' 天且全部成功或取消的旧报表，无法恢复。请先导出归档。'
            : '不自动删除历史报表。'),
        action: clean ? '确认清理报表' : '确认保存报表保留期'
      }))
    )
      return;
    await run(async () => {
      const args = { days: n, revision: retention.revision, confirm: true };
      if (clean) {
        const result = await call<{ deleted: number }>('cleanContactSyncReports', args);
        page(0);
        refresh(version + 1);
        notify('已清理 ' + result.deleted + ' 份报表');
      } else {
        const result = await call<ReportRetention>('setContactSyncReportRetention', args);
        policy(result);
        edit(String(result.days));
        notify('报表保留期已保存');
      }
    });
  }
  async function archive() {
    await run(async () => {
      let cursor: ReportArchive['next'],
        count = 0;
      const chunks = ['{"version":1,"items":['];
      do {
        const batch: ReportArchive = await call<ReportArchive>('exportContactSyncReportArchive', { cursor });
        for (const item of batch.items) chunks.push((count++ ? ',' : '') + JSON.stringify(item));
        cursor = batch.next;
      } while (cursor);
      chunks.push(']}');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob(chunks, { type: 'application/json' }));
      link.download = title + '归档-' + scope.kind + '-' + Date.now() + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      notify('已导出 ' + count + ' 份报表');
    });
  }
  async function download(r: ReportRun, format: 'xlsx' | 'csv') {
    await run(async () => {
      const { tables } = await call<{ tables: ReportTable[] }>('getContactSyncReport', { id: r.id });
      const bytes = await writeReportTables(tables, format);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], {
          type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        })
      );
      link.download = '同步通知' + title + '-' + r.label + '.' + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
  }
  return (
    <fieldset disabled={busy} className='stack min-w-0'>
      <NativeSelect aria-label="报表设置分区" value={section} onChange={e=>showSection(e.currentTarget.value)}>
        {['发送计划','报表内容','报表接收对象','归档与清理','发送记录'].map(label=><option key={label}>{label}</option>)}
      </NativeSelect>
      {draft && (
        <>
          <div className="stack" hidden={section!=='发送计划'}>
          <label>
            <input type='checkbox' checked={draft.enabled} onChange={(e) => change({ enabled: e.currentTarget.checked })} /> 启用{title}
          </label>
          <small>
            发送上一个完整自然{period === 'week' ? '周（周一开始）' : period === 'month' ? '月' : '日'}
            的文字报表。排行展示前五项，完整报表可在记录中下载。切换周期前请保存。
          </small>
          <div className='grid sm:grid-cols-2 gap-2'>
            <label>
              发送时间
              <Input type='time' aria-label='报表发送时间' value={draft.time} onInput={(e) => change({ time: e.currentTarget.value })} />
            </label>
            <label>
              时区
              <Input aria-label='报表时区' value={draft.timeZone} onInput={(e) => change({ timeZone: e.currentTarget.value })} />
            </label>
            {period === 'week' && (
              <NativeSelect
                aria-label='报表发送星期'
                value={draft.weekday}
                onChange={(e) => change({ weekday: Number(e.currentTarget.value) })}
              >
                {Array.from('一二三四五六日').map((x, i) => (
                  <option value={i + 1}>周{x}</option>
                ))}
              </NativeSelect>
            )}
            {period === 'month' && (
              <label>
                每月几号（缺少时取月末）
                <Input
                  type='number'
                  min={1}
                  max={31}
                  value={draft.monthDay}
                  onInput={(e) => change({ monthDay: e.currentTarget.valueAsNumber })}
                />
              </label>
            )}
            <label>
              自动重试次数
              <Input
                type='number'
                min={0}
                max={5}
                value={draft.retries}
                onInput={(e) => change({ retries: e.currentTarget.valueAsNumber })}
              />
            </label>
            <label>
              重试间隔（秒）
              <Input
                type='number'
                min={30}
                max={86400}
                value={draft.retrySeconds}
                onInput={(e) => change({ retrySeconds: e.currentTarget.valueAsNumber })}
              />
            </label>
          </div>
          </div>
          <div className="stack" hidden={section!=='报表内容'}>
          <label>
            <input type='checkbox' checked={draft.allSources} onChange={(e) => change({ allSources: e.currentTarget.checked })} />{' '}
            汇总所有平台的{scope.kind === 'friends' ? '好友' : '群聊'}通知
          </label>
          <div className='grid sm:grid-cols-2 gap-2'>
            {(Object.keys(sections) as ReportSection[]).map((k) => (
              <label>
                <input
                  type='checkbox'
                  checked={draft.sections.includes(k)}
                  onChange={(e) =>
                    change({ sections: e.currentTarget.checked ? [...draft.sections, k] : draft.sections.filter((x) => x !== k) })
                  }
                />{' '}
                {sections[k]}
              </label>
            ))}
          </div>
          </div>
          <div className="sync-targets" hidden={section!=='报表接收对象'}>
          {!!saved.length && !dirty && !draft.targets.length && (
            <Button variant='outline' onClick={() => change({ targets: saved })}>
              复制已保存的提醒对象
            </Button>
          )}
          {renderTargets(draft.targets, (targets) => change({ targets }), '报表')}
          </div>
          {section!=='发送记录' && section!=='归档与清理' && <Button onClick={save}>保存{title}计划</Button>}
          {draft.enabled && draft.nextAt && <small>下次发送（本地时间）{date(draft.nextAt)}</small>}
        </>
      )}
      {message && <p role='status'>{message}</p>}
      {error && (
        <p role='alert'>
          {error}
          <Button
            variant='outline'
            onClick={() => {
              fail('');
              reset(reload + 1);
              refresh(version + 1);
            }}
          >
            重新加载计划
          </Button>
        </p>
      )}
      {draft?.allSources ? (
        <small>跨平台统计依赖各来源的通知记录保留期，已清理的明细不会计入。</small>
      ) : (
        noticeDays > 0 &&
        noticeDays < { day: 3, week: 15, month: 63 }[period] && (
          <small>
            通知明细只保留 {noticeDays} 天，发送较晚时{title}可能缺少早期记录。请检查通知保留期。
          </small>
        )
      )}
      {section==='归档与清理' && retention && (
        <div>
          <strong>
            归档与清理 · {title}
            {retention.days ? '保留 ' + retention.days + ' 天' : '永久保留'}
          </strong>
          <div className='stack mt-2'>
            <small>
              仅限当前账号和目录。保留最新一期、待发送、失败和回执不确定的记录。JSON 归档包含接收对象、发送记录和报表快照，请妥善保存。
            </small>
            <label>
              报表保留天数（0 为永久）
              <Input aria-label='报表保留天数' type='number' min={0} max={3650} value={days} onInput={(e) => edit(e.currentTarget.value)} />
            </label>
            <div className='flex flex-wrap gap-2'>
              <Button variant='outline' disabled={!runs?.total} onClick={archive}>
                导出{title}归档
              </Button>
              <Button
                disabled={!days || !Number.isInteger(+days) || +days < 0 || +days > 3650 || +days === retention.days}
                onClick={() => maintain(false)}
              >
                保存报表保留期
              </Button>
              <Button variant='outline' disabled={!retention.days || +days !== retention.days} onClick={() => maintain(true)}>
                清理到期报表
              </Button>
            </div>
          </div>
        </div>
      )}
      <div className="sync-records" hidden={section!=='发送记录'}>
      <div className='flex justify-between items-center'>
        <strong>{title}发送记录</strong>
        <Button variant='outline' onClick={() => refresh(version + 1)}>
          刷新报表记录
        </Button>
      </div>
      {runs?.total === 0 && <small>暂无发送记录</small>}
      {runs?.items.map((r) => (
        <article key={r.id} className='stack border rounded-md p-3 break-all'>
          <strong>{r.label}</strong>
          <small>
            计划 {date(r.due)} · 生成 {date(r.createdAt)}
          </small>
          <DetailView title="报表正文">
            <p className='whitespace-pre-wrap'>{r.text}</p>
          </DetailView>
          <div className='flex flex-wrap gap-2'>
            {(['xlsx', 'csv'] as const).map((f) => (
              <Button variant='outline' onClick={() => download(r, f)}>
                下载 {f.toUpperCase()}
              </Button>
            ))}
          </div>
          {r.deliveries.map((d, i) => (
            <div className='stack'>
              <strong>
                对象 {i + 1} · {labels[d.state]}
              </strong>
              {d.attempts.map((a) => (
                <small>
                  {date(a.startedAt)} · {a.role ? '备用 ' + a.role : '主账号'} · {a.platform} / {a.botId} → {a.id} · {labels[a.result]}{' '}
                  {a.reason}
                </small>
              ))}
              {!!d.nextAt && <small>下次尝试 {date(d.nextAt)}</small>}
              {d.state === 'failed' && r.planRevision === draft?.revision && (
                <Button variant='outline' onClick={() => retry(r, i)}>
                  重试此对象
                </Button>
              )}
            </div>
          ))}
        </article>
      ))}
      {runs && runs.total > 5 && (
        <div className='flex gap-2'>
          <Button disabled={!offset} onClick={() => page(offset - 5)}>
            上页
          </Button>
          <Button disabled={offset + 5 >= runs.total} onClick={() => page(offset + 5)}>
            下页
          </Button>
        </div>
      )}
      </div>
    </fieldset>
  );
}
