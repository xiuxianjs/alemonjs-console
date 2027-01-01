import { DetailView } from '@/components/ui/detail-view';
import { WindowRows, More, appendRows } from '@/components/ui/continuous';
import { useAccount } from './Client';
import { useState, useEffect, useRef } from 'preact/hooks';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/alert-dialog';
import { admin } from '@/api/console';
import { Dialog, useConsole } from './shared';
const labels: Record<string, string> = {
  queued: '等待执行槽位',
  claimed: '已登记',
  running: '执行中',
  calling: '调用动作中',
  sending: '等待回执',
  waiting: '延时等待',
  success: '成功',
  failed: '失败',
  interrupted: '已中断',
  unknown: '结果未知'
};
const kinds: Record<string, string> = {
  queue: '等待调度',
  'queue-timeout': '调度超时或实例已停止',
  start: '启动',
  call: '插件动作',
  send: '发送消息',
  delay: '延时'
};
type Row = {
  id: string;
  name: string;
  job: string;
  minute: number;
  status: string;
  step: number;
  kind: string;
  destination: string;
  eligible: boolean;
  items: { step: number; bubble: number; kind: string; state: string; total: number; updated: number; code: number | null }[];
  preview?: { pending: number[]; messages: number; estimated: boolean; skipped: number };
  changed: boolean;
  updated: number;
  issued: number;
  confirmed: number;
  calls: number;
  code: number | null;
  attempt: number;
  reviewed: number | null;
  actor: string;
  reviewer: string | null;
};
type Page = { rows: Row[]; more: boolean };
const states: Record<string, string> = {
  started: '已开始',
  pending: '未获确认',
  confirmed: '已确认',
  unknown: '结果未知',
  done: '已完成',
  failed: '失败',
  interrupted: '中断'
};
function summary(r: Row) {
  const p = r.preview;
  if (!p) return '';
  return (
    '恢复步骤 ' +
    p.pending.join('、') +
    '，跳过已确认的 ' +
    p.skipped +
    ' 条消息。' +
    (p.estimated ? '含条件分支或平台拆分，实际条数以执行结果为准。' : '预计发送 ' + p.messages + ' 条消息。')
  );
}
const at = (n: number) => new Date(n).toLocaleString('zh-CN', { hour12: false });
const destination = (r: Row) => (JSON.parse(r.destination) as string[]).join(' / ') || '历史目标未知';
export function TimerLedger() {
  const { can } = useConsole();
  const [open, set] = useState(false);
  if (!can('flow-history')) return null;
  return (
    <>
      <Button onClick={() => set(true)}>定时执行台账</Button>
      {open && <Ledger close={() => set(false)} />}
    </>
  );
}
function Ledger({ close }: { close: () => void }) {
  const {account} = useAccount();
  const { sessionId, administrator } = useConsole();
  const ask = useConfirm();
  const [list, set] = useState<Page>();
  const [page, go] = useState(1);
  const [exceptions, filter] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [notice, notify] = useState('');
  const lock = useRef(false);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    []
  );
  const request = useRef(0);
  async function load() {
    const id = ++request.current;
    wait(true);
    fail('');
    try {
      const batch=await admin<Page>(sessionId, 'timer-ledger', '', { page, exceptions, account });
      if (!live.current || id !== request.current) return;
      set(old=>({...batch,rows:appendRows(old?.rows,batch.rows,(page-1)*20,r=>r.id)}));
    } catch (e) {
      if (!live.current || id !== request.current) return;
      fail(String(e));
      if(page===1) set(undefined);
    } finally {
      if (live.current && id === request.current) wait(false);
    }
  }
  useEffect(() => {
    if(page===1) set(undefined);
    void load();
  }, [page, exceptions]);
  async function decide(row: Row, retry: boolean) {
    if (lock.current || busy) return;
    lock.current = true;
    try {
      const yes = await ask({
        title: retry ? '确认补执行一次？' : '确认已人工核对？',
        action: retry ? '确认补执行' : '确认核对',
        destructive: retry,
        description: [
          row.name,
          at(row.minute * 60000),
          destination(row),
          retry ? summary(row) + '按原计划时间执行，可能发送真实消息或调用插件。' : '只标记已核对，不会发送消息。核对后不能再补执行。'
        ].join(' · ')
      });
      if (!yes || !live.current) return;
      wait(true);
      notify('');
      fail('');
      try {
        await admin(sessionId, 'timer-recover', '', { account, id: row.id, updated: row.updated, decision: retry ? 'retry' : 'review', confirm: true });
        notify(retry ? '已登记补执行。请刷新查看最终回执。' : '已核对，未发送消息。');
      } catch (e) {
        notify('操作未确认，请先刷新核对台账。' + String(e));
      }
      if (page > 1) go(1); else await load();
    } finally {
      lock.current = false;
    }
  }
  return (
    <Dialog
      title='定时执行台账'
      close={() => {
        if (!lock.current) close();
      }}
    >
      <div className='row'>
        <label>
          <input
            type='checkbox'
            checked={exceptions}
            disabled={busy}
            onChange={() => {
              go(1);
              filter(!exceptions);
            }}
          />{' '}
          仅待核对
        </label>
        <Button disabled={busy} onClick={() => page > 1 ? go(1) : void load()}>
          刷新台账
        </Button>
      </div>
      <small>补执行会跳过已确认的气泡。回执不明或已调用插件动作时，仅可人工核对。</small>
      {notice && <p role='status'>{notice}</p>}
      {error && <p role='alert'>{error}</p>}
      {list?.rows.length === 0 && <p>暂无符合条件的执行记录</p>}
      {<WindowRows scope="TimerLedger.rows" estimate={70} rows={list?.rows ?? []} render={r => (
        <article key={r.id} className='stack rounded-lg border p-3 break-all'>
          <div className='row'>
            <strong>
              {r.name} · {r.attempt ? '人工补执行' : '原任务'}
            </strong>
            <b>
              {labels[r.status]}
              {r.attempt > 0 ? ' · 第 ' + r.attempt + ' 次补偿' : ''}
              {r.reviewed ? ' · 已核对' : ''}
            </b>
          </div>
          <small>
            计划 {at(r.minute * 60000)} · 更新 {at(r.updated)}
          </small>
          <div>{destination(r)}</div>
          <div>
            步骤 {r.step} · {kinds[r.kind] ?? '无步骤记录'} · 插件动作 {r.calls} 次
          </div>
          <div>
            累计成功回执 {r.confirmed} / 累计发送尝试 {r.issued}
            {r.code != null ? ' · 最近返回码 ' + r.code : ''}
          </div>
          <small>
            任务 {r.job} · {r.id}
            {r.attempt ? ' · 操作者 ' + r.actor : ''}
            {r.reviewed ? ' · 核对人 ' + r.reviewer : ''}
          </small>
          {r.items.length > 0 && (
            <DetailView title="步骤与气泡记录">
              {r.items.map(d => (
                <div className='my-1 text-sm' key={d.step + '-' + d.bubble}>
                  {d.step < 0 ? '原因' : d.step ? '步骤 ' + d.step : '启动'} · {d.bubble ? '气泡 ' + d.bubble + ' / ' + d.total : kinds[d.kind] ?? d.kind} ·{' '}
                  {states[d.state] ?? d.state}
                  {d.code != null ? ' · 返回码 ' + d.code : ''} · {at(d.updated)}
                </div>
              ))}
            </DetailView>
          )}
          {r.preview && <p>{summary(r)}</p>}
          {!r.changed && !r.reviewed && !r.eligible && ['failed', 'interrupted', 'unknown'].includes(r.status) && (
            <small>无可安全恢复的步骤。请核对回执、插件动作和执行范围。</small>
          )}
          {r.changed && <small>任务已变化或原配置不可核实，禁止补执行。</small>}
          {administrator && !r.reviewed && ['unknown', 'failed', 'interrupted'].includes(r.status) && (
            <div className='actions'>
              <Button disabled={busy} onClick={() => void decide(r, false)}>
                标记已核对
              </Button>
              {r.eligible && (
                <Button variant='default' disabled={busy} onClick={() => void decide(r, true)}>
                  补执行一次
                </Button>
              )}
            </div>
          )}
        </article>
      )}/>}
      {list?.more && list.rows.length>(page-1)*20 && <More token={page} paused={busy||!!error} load={()=>go(page+1)}/>}
    </Dialog>
  );
}
