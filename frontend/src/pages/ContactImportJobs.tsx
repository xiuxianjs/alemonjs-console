import { WindowRows, More, appendRows } from '@/components/ui/continuous';
import { useEffect, useState } from 'preact/hooks';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/alert-dialog';
import type { ContactTransferPreview } from '../../../src/features/contacts/transfer';
import type { ContactJob } from '../../../src/features/contacts/import-jobs';
const labels = { paused: '已暂停', queued: '排队中', running: '处理中', completed: '已完成', cancelled: '已取消', failed: '失败' };
export default function ContactImportJobs({
  call,
  saved,
  history
}: {
  call: <T>(method: string, input?: object) => Promise<T>;
  saved: (msg: string) => void;
  history: (id?: string) => void;
}) {
  const [jobs, set] = useState<ContactJob[]>([]),
    [error, fail] = useState(''),
    [page, go] = useState(0),
    [total, count] = useState(0),
    [version, refresh] = useState(0),
    [busy, lock] = useState(false);
  const ask = useConfirm();
  useEffect(() => {
    let live = true,
      timer: number | undefined;
    let rows = jobs;
    const active = new Set(rows.filter(job => job.state === 'running' || job.state === 'queued').map(job => job.id));
    async function poll() {
      try {
        const batches = new Set([page]);
        rows.forEach((job,i) => { if (active.has(job.id)) batches.add(Math.floor(i/10)); });
        for (const index of batches) {
        const data = await call<{ items: ContactJob[]; total: number }>('listContactImportJobs', { offset: index * 10, limit: 10 });
        if (!live) return;
        rows = appendRows(rows, data.items, index*10, x=>x.id).concat(rows.slice((index+1)*10)).slice(0,data.total);
        count(data.total);
        }
        set(rows);
        let pending = false;
        for (const job of rows) {
          if (job.state === 'running' || job.state === 'queued') {
            active.add(job.id);
            pending = true;
          } else if (active.delete(job.id) && job.state === 'completed') saved('后台导入完成 · ' + job.accepted + ' 条');
        }
        if (pending) timer = window.setTimeout(poll, 700);
      } catch (e) {
        if (live) fail(String(e));
      }
    }
    void poll();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [page, version]);
  async function change(job: ContactJob, method: 'pauseContactImportJob' | 'resumeContactImportJob' | 'retryContactImportJob') {
    lock(true);
    fail('');
    try {
      if (method === 'retryContactImportJob') {
        const p = await call<ContactTransferPreview & { overwrite: boolean }>('previewContactJobRetry', { id: job.id });
        if (
          !(await ask({
            title: '重试失败任务',
            description:
              '按当前名单重新校验。新增 ' +
              p.added +
              ' 条，已有 ' +
              p.existing +
              ' 条，跳过 ' +
              p.failed +
              ' 条。' +
              (p.overwrite ? '采用文件非空值，手动设置保留。' : '保留已有名称和备注。'),
            action: '确认重试'
          }))
        )
          return;
        await call(method, { id: job.id, digest: p.digest, confirm: true });
      } else await call(method, { id: job.id });
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
      go(0); refresh((x) => x + 1);
    }
  }
  async function cancel(job: ContactJob) {
    if (
      !(await ask({
        title: job.state === 'failed' ? '清除重试数据' : '取消后台导入',
        description:
          job.state === 'failed'
            ? '清除后无法用原任务重试。失败记录及明细仍会保留。'
            : '取消成功后不会写入本批联系人或分组。已完成的导入可以在记录中撤销。',
        action: job.state === 'failed' ? '确认清除' : '确认取消',
        destructive: true
      }))
    )
      return;
    lock(true);
    fail('');
    try {
      await call('cancelContactImportJob', { id: job.id, confirm: true });
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
      go(0); refresh((x) => x + 1);
    }
  }
  return (
    <div className='stack'>
      <p>关闭窗口后继续处理。进度按送入后台的联系人计算，全部校验完成后统一写入。</p>
      <div className='actions'>
        <Button
          variant='outline'
          onClick={() => {
            fail('');
            go(0); refresh((x) => x + 1);
          }}
        >
          刷新进度
        </Button>
        <Button variant='outline' onClick={() => history()}>
          查看导入记录
        </Button>
      </div>
      {!jobs.length && <small>暂无后台任务</small>}
      {<WindowRows scope="ContactImportJobsjobs" estimate={70} rows={jobs} render={(job) => (
        <div className='border-b pb-3' key={job.id}>
          <strong className='break-all'>
            {labels[job.state]} · {job.fileName || '插件导入'}
          </strong>
          <p>
            <small>
              {new Date(job.createdAt).toLocaleString()} · 已校验 {job.processed} / {job.total}
            </small>
          </p>
          {job.state === 'queued' && job.createdAt + 5000 > Date.now() && (
            <small>约 {Math.ceil((job.createdAt + 5000 - Date.now()) / 1000)} 秒后可开始处理，当前可取消。</small>
          )}
          <progress className='w-full' value={job.processed} max={job.total || 1} />
          {job.state === 'completed' && (
            <p>
              成功导入 {job.accepted} 条 · 跳过 {job.skipped} 条
            </p>
          )}
          {job.retries > 0 && <small>已重试 {job.retries} 次</small>}
          {job.state === 'paused' && <p>进度已保存。继续后会从上次校验的位置开始。</p>}
          {job.error && <p className='break-all'>{job.error}</p>}
          <div className='actions flex-wrap'>
            {['running', 'queued'].includes(job.state) && (
              <Button disabled={busy} variant='outline' onClick={() => change(job, 'pauseContactImportJob')}>
                暂停导入
              </Button>
            )}
            {job.state === 'paused' && (
              <Button disabled={busy} onClick={() => change(job, 'resumeContactImportJob')}>
                继续导入
              </Button>
            )}
            {job.retryable && (
              <Button disabled={busy} onClick={() => change(job, 'retryContactImportJob')}>
                重试任务
              </Button>
            )}
            {job.importId && !!(job.skipped || job.failedRows) && (
              <Button variant='outline' onClick={() => history(job.importId)}>
                修正失败行
              </Button>
            )}
            {job.state === 'failed' && !job.retryable && (
              <small>{job.failedRows ? '整批未写入。可单独修正失败行，其他行需重新导入。' : '请检查数据后重新选择文件。'}</small>
            )}
            {(['running', 'queued', 'paused'].includes(job.state) || job.retryable) && (
              <Button disabled={busy} variant='outline' onClick={() => cancel(job)}>
                {job.retryable ? '清除重试数据' : '取消导入'}
              </Button>
            )}
          </div>
        </div>
      )}/>}
      {(page+1)*10<total && jobs.length>page*10 && <More paused={busy||!!error} token={page} load={()=>go(page+1)}/>}
      {error && <p role='alert'>{error}</p>}
    </div>
  );
}
