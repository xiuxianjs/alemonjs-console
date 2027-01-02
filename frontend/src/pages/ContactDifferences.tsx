import { WindowRows, More, appendRows } from '@/components/ui/continuous';
import { useEffect, useState } from 'preact/hooks';
import { admin } from '@/api/console';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Dialog, useConsole } from './shared';
import type { ContactConflicts, ContactProfileQuery } from '../../../src/features/contacts/profile';
import type { SyncRecord, SyncDetail, FieldDecisions } from '../../../src/features/contacts/sync-log';
const labels = { name: '名称', note: '备注' };
const sources = { auto: '自动同步', panel: '手动同步', plugin: '插件同步', resolve: '批量核对' };
const fields = ['name', 'note'] as const;
const pageSize = 10;
type Scope = Omit<ContactProfileQuery, 'id'>;
type History = { items: SyncRecord[]; total: number };
type Details = { record: SyncRecord; items: SyncDetail[] };

function Choice({
  label,
  value,
  onChange
}: {
  label: string;
  value?: FieldDecisions['name'];
  onChange: (v: FieldDecisions['name']) => void;
}) {
  return (
    <NativeSelect
      aria-label={label}
      value={value || ''}
      onChange={(e) => onChange((e.currentTarget.value || undefined) as FieldDecisions['name'])}
    >
      <option value=''>暂不处理</option>
      <option value='keep'>保留本地</option>
      <option value='platform'>恢复平台</option>
    </NativeSelect>
  );
}
function detail(x: SyncDetail) {
  return (
    <div className='border-b pb-2 break-all' key={x.id}>
      <strong>
        {x.id} · {x.decisions ? '核对' : !x.before ? '新增' : !x.after ? '移除' : '更新'}
      </strong>
      {fields.map((field) => {
        const d = x.decisions?.[field];
        if (x.decisions ? !d : x.before?.[field] === x.after?.[field]) return null;
        return (
          <p key={field}>
            {labels[field]} · {d === 'keep' ? '保留本地' : d === 'platform' ? '恢复平台' : '平台变更'}
            <br />
            {x.synced ? '本地' : '原值'} {x.before?.[field] || '空'}　{x.synced ? '平台' : '新值'} {(x.synced || x.after)?.[field] || '空'}
          </p>
        );
      })}
      {x.before?.role !== x.after?.role && (
        <p>
          角色 {x.before?.role || '空'} → {x.after?.role || '空'}
        </p>
      )}
    </div>
  );
}
export function ContactDifferences({
  scope,
  close,
  open,
  saved
}: {
  scope: Scope;
  close: () => void;
  open: (q: ContactProfileQuery) => void;
  saved: () => void;
}) {
  const { sessionId, can } = useConsole();
  const ask = useConfirm();
  const { platform, botId, kind } = scope;
  const [offset, move] = useState(0),
    [version, reload] = useState(0),
    [busy, lock] = useState(false),
    [error, fail] = useState(''),
    [message, notify] = useState('');
  const [mode, view] = useState<'diff' | 'history' | 'details'>('diff'),
    [id, select] = useState('');
  const [data, set] = useState<ContactConflicts>(),
    [history, records] = useState<History>(),
    [details, show] = useState<Details>();
  const [draft, edit] = useState(new Map<string, FieldDecisions>()),
    [all, apply] = useState<FieldDecisions>({});
  const [digest, bind] = useState('');
  const call = <T,>(method: string, extra: object) => admin<T>(sessionId, 'push', '', { method, input: { ...scope, ...extra } });
  function reset() {
    edit(new Map());
    apply({});
    bind('');
  }
  function refresh() {
    reset();
    move(0);
    reload((v) => v + 1);
  }
  function change(next: typeof mode, recordId = '') {
    set(undefined);records(undefined);show(undefined);
    select(recordId);
    view(next);
    move(0);
    reset();
    notify('');
  }
  useEffect(() => {
    let live = true;
    fail('');
    if(!offset){set(undefined);records(undefined);show(undefined);}
    const query = { offset, limit: pageSize };
    const task =
      mode === 'diff'
        ? call<ContactConflicts>('listContactConflicts', query).then((r) => {
            if (!live) return;
            if (digest && r.digest !== digest) {
              reset(); move(0);
              fail('名单已变化，已清除原选择，请重新核对。');
            }
            bind(r.digest);
            set(old=>({...r,items:appendRows(old?.items,r.items,offset,x=>x.id)}));
          })
        : mode === 'history'
        ? call<History>('listContactSyncRecords', query).then((r) => {
            if (live) records(old=>({...r,items:appendRows(old?.items,r.items,offset)}));
          })
        : call<Details>('getContactSyncDetails', { ...query, id }).then((r) => {
            if (live) show(old=>({...r,items:appendRows(old?.items,r.items,offset)}));
          });
    task.catch((e) => {
      if (live) fail(String(e));
    });
    return () => {
      live = false;
    };
  }, [platform, botId, kind, sessionId, mode, id, offset, version]);
  const bulk = !!(all.name || all.note);
  const decisions = [...draft].map(([id, d]) => ({ id, ...d }));
  const total = data?.total ?? history?.total ?? details?.record.total ?? 0;
  const count = (choice: 'keep' | 'platform') =>
    bulk
      ? (all.name === choice ? data?.names ?? 0 : 0) + (all.note === choice ? data?.notes ?? 0 : 0)
      : decisions.reduce((n, d) => n + fields.filter((k) => d[k] === choice).length, 0);
  const keep = count('keep'),
    restore = count('platform');
  async function commit() {
    if (
      !data ||
      busy ||
      !(await ask({
        title: '确认批量核对',
        description:
          (bulk ? '所有页' : '已选 ' + decisions.length + ' 条') +
          ' · 保留本地 ' +
          keep +
          ' 项，恢复平台 ' +
          restore +
          ' 项。恢复后该字段跟随平台更新。',
        action: '确认处理'
      }))
    )
      return;
    lock(true);
    fail('');
    try {
      const r = await call<SyncRecord>('resolveContactConflicts', {
        digest: data.digest,
        confirm: true,
        ...(bulk ? { all } : { changes: decisions })
      });
      notify('已处理 ' + r.total + ' 条，可在同步记录中撤销。');
      refresh();
      saved();
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  async function undo(r: SyncRecord) {
    const snapshot = r.source !== 'resolve';
    if (
      busy ||
      !(await ask({
        title: '撤销' + sources[r.source],
        description:
          r.total +
          ' 条。' +
          (snapshot
            ? '仅回退本地平台名单，可能改变后续推送范围。不会操作平台、恢复已清理的群成员或发言记录。下次同步可再次更新。'
            : '恢复核对前的本地字段与差异状态。') +
          '已创建的推送不受影响。',
        action: '确认撤销',
        destructive: true
      }))
    )
      return;
    lock(true);
    fail('');
    try {
      await call('undoContactSync', { id: r.id, snapshot, confirm: true });
      notify('已撤销本次操作');
      refresh();
      saved();
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  function summary(r: SyncRecord) {
    return (
      <div className='stack break-all'>
        <strong>
          {sources[r.source]} · {r.actor} {r.undoneAt ? ' · 已撤销' : ''}
        </strong>
        <small>
          {new Date(r.createdAt).toLocaleString()} {r.partial ? ' · 部分名单' : ''}
          {r.repeats ? ' · 连续 ' + r.repeats + ' 次' : ''}
        </small>
        <p>
          {r.error ||
            (r.source === 'resolve'
              ? '处理 ' + r.total + ' 条 · 保留 ' + r.kept + ' 项 · 恢复 ' + r.restored + ' 项'
              : '新增 ' + r.added + ' · 更新 ' + r.updated + ' · 移除 ' + r.removed)}
        </p>
        {r.total > 0 && (
          <div className='actions flex-wrap'>
            {mode === 'history' ? (
              <Button variant='outline' onClick={() => change('details', r.id)}>
                变更明细
              </Button>
            ) : (
              !r.undoneAt &&
              (r.source === 'resolve' || can('contacts.sync')) && (
                <Button variant='outline' onClick={() => undo(r)}>
                  撤销本次操作
                </Button>
              )
            )}
          </div>
        )}
      </div>
    );
  }
  return (
    <Dialog
      title='同步差异'
      close={() => {
        if (!busy) close();
      }}
    >
      <fieldset disabled={busy} className='stack min-w-0 sync-review'>
        <div className='actions flex-wrap'>
          <Button aria-pressed={mode === 'diff'} variant={mode === 'diff' ? 'selected' : 'outline'} onClick={() => change('diff')} disabled={mode === 'diff'}>
            待核对
          </Button>
          <Button aria-pressed={mode === 'history'} variant={mode === 'history' ? 'selected' : 'outline'} onClick={() => change('history')} disabled={mode === 'history'}>
            {mode === 'details' ? '返回同步记录' : '同步记录'}
          </Button>
          <Button
            variant='outline'
            onClick={() => {
              refresh();
              notify('');
            }}
          >
            刷新
          </Button>
        </div>
        {error && <p role='alert'>{error}</p>}
        {message && <p role='status'>{message}</p>}
        {!error && !data && !history && !details && <p>正在读取…</p>}
        {mode==='history' && history && !history.total && <p>暂无同步记录</p>}
        {mode==='history' && <WindowRows scope="ContactDifferenceshistory?.items" estimate={70} rows={history?.items ?? []} render={(r) => (
          <div className='border-b pb-2' key={r.id}>
            {summary(r)}
          </div>
        )}/>}
        {mode==='details' && details && details.record.id===id && (
          <>
            {summary(details.record)}
            {details.items.map(detail)}
          </>
        )}
        {mode==='diff' && data && (
          <>
            <p>
              当前有 {data.total} 条待核对，名称 {data.names} 项，备注 {data.notes} 项。保留本地后，值变化时再提示。
            </p>
            {data.total > 0 && (
              <>
                <div className='actions flex-wrap'>
                  {fields.map((k) => (
                    <label key={k}>
                      全部{labels[k]}
                      <Choice
                        label={'全部' + labels[k]}
                        value={all[k]}
                        onChange={(v) => {
                          apply({ ...all, [k]: v });
                          edit(new Map());
                        }}
                      />
                    </label>
                  ))}
                </div>
                <small>全部操作覆盖所有页，启用后会清除逐项选择。</small>
                <div className='actions flex-wrap'>
                  <Button disabled={!(keep + restore)} onClick={commit}>
                    批量处理（{keep + restore} 项）
                  </Button>
                  <Button
                    variant='outline'
                    onClick={() => {
                      edit(new Map());
                      apply({});
                    }}
                  >
                    清空选择
                  </Button>
                </div>
              </>
            )}
            {<WindowRows scope="ContactDifferencesdata.items" estimate={70} rows={data.items} render={(row) => (
              <div className='stack border-b pb-2 break-all' key={row.id}>
                <strong>
                  {row.name} · {row.id}
                </strong>
                {row.conflicts.map((key) => (
                  <div key={key}>
                    <p>
                      {labels[key]} · {row.fields[key] === 'manual' ? '手动设置' : '文件导入'} {row[key] || '空'}
                      <br />
                      平台值 {row.synced[key] || '空'}
                    </p>
                    {!bulk && (
                      <Choice
                        label={row.id + labels[key]}
                        value={draft.get(row.id)?.[key]}
                        onChange={(v) => {
                          const next = new Map(draft),
                            d = { ...next.get(row.id), [key]: v };
                          if (d.name || d.note) next.set(row.id, d);
                          else next.delete(row.id);
                          edit(next);
                        }}
                      />
                    )}
                  </div>
                ))}
                <Button variant='outline' disabled={bulk || !!draft.size} onClick={() => open({ ...scope, id: row.id })}>
                  核对资料
                </Button>
              </div>
            )}/>}
          </>
        )}
        {offset+pageSize<total && (data??history??details)?.items.length!>offset && <More token={offset} load={()=>move(offset+pageSize)}/>}
      </fieldset>
    </Dialog>
  );
}
