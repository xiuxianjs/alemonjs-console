import { DetailView } from '@/components/ui/detail-view';
import { useListPosition, WorkspaceState } from '@/lib/workspaceState';
import { WindowRows, More, appendRows } from '@/components/ui/continuous';
import { useAccount } from './Client';
import { useWorkspaceValue } from '@/lib/workspaceState';
import { Loading } from '@/components/ui/skeleton';
import './push-workspace.css';
import { TaskBack, TaskContext, type TaskDraft, useTaskDrafts } from './PushTask';
import { useContext } from 'preact/hooks';
import { DraftContext } from './drafts';
import { RefreshCw, PenSquare, Send, CalendarClock, FilePenLine, Trash2, ChevronLeft } from 'lucide-preact';
import Social from './Social';

import { splitBubbles } from '@/contracts/bubbles';
import { BubbleActions, MessageClipboard } from './MessageClipboard';
import { Allowed } from './shared';
import { useEffect, useRef, useState } from 'preact/hooks';
import { admin, AdminError } from '@/api/console';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useConfirm } from '@/components/ui/alert-dialog';
import { useConsole } from './shared';
import { Avatar } from '@/components/ui/avatar';
import { PushBubble } from './PushBubble';
import { summary } from './FormatFields';
import type { PushMail, PushRecord } from '../../../src/features/contacts/push';

function targetLabel(target: PushRecord['items'][number]['target']) {
  const kind = { direct: '频道私信', user: '用户', channel: '频道', group: '群聊' }[target.scope];
  return [kind, target.id, target.guildId && '所属 ' + target.guildId, target.topic && '话题 ' + target.topic].filter(Boolean).join(' · ');
}

const labels: Record<string, string> = {
  confirmed: '平台已确认',
  sending: '发送中',
  partial: '部分完成',
  paused: '已暂停',
  waiting: '等待发送',
  pending: '排队中',
  scheduled: '已定时',
  cancelled: '已取消',
  unconfirmed: '回执不明',
  failed: '失败',
  text: '文字',
  image: '图片',
  markdown: '图文',
  buttons: '按钮',
  canvas: '设计图',
  mention: '提及',
  link: '链接',
  audio: '语音',
  video: '视频',
  attachment: '附件',
  select: '选单',
  embed: '卡片'
};
const time = (n: number) => new Date(n).toLocaleString();
function taskStatus(task: PushMail) {
  if (task.paused && (task.state === 'paused' || task.runs?.some(run => run.state === 'paused'))) return '已暂停';
  if (task.items.some(item => item.waitingForBot)) return '等待上线';
  if (task.recoveredAt && ['pending', 'sending'].includes(task.state)) return '已恢复';
  return labels[task.state] || task.state;
}

export function pushNotice(r: Pick<PushRecord, 'state'> | undefined) {
  if (!r?.state) return '未收到回执，请查看任务详情';
  if (r.state === 'confirmed') return '平台已确认发送';
  if (r.state === 'pending') return '已加入推送队列，可在任务详情中查看进度';
  if (r.state === 'scheduled') return '已创建定时推送';
  return (labels[r.state] || r.state) + '，请查看任务详情';
}
const mailKey = (r: PushMail) => JSON.stringify([r.app, r.platform, r.botId, r.plan?.root ?? r.requestId]);
const excerpt = (r: PushMail) => r.message?.map(summary).join(' · ') || r.types.map(t => labels[t] || t).join(' + ');
type TaskWindow = {items:PushMail[];total:number;cursor?:string;reset?:boolean};
const taskWindows = new WeakMap<object,{query:string;page:number;data:TaskWindow;at:number}>();
export default function PushHistory({ back, destination, focusTask }: { back: () => void; destination: string; focusTask?: string }) {
  const { sessionId, can } = useConsole();
  const {account, current} = useAccount();
  const writable = can('view.push') && (can('push.createPush') || can('push.manageRate'));
  const [compose, setCompose] = useState(!can('push.history'));
  const creating = writable && (compose || !can('push.history'));
  const drafts = useTaskDrafts(can('push.createPush'));
  const dirty = useContext(DraftContext);
  const [initial, seed] = useState<TaskDraft>();
  const [category, chooseCategory] = useWorkspaceValue<string>('push.category', 'all', !focusTask);
  const [mobile, showMobile] = useState(false);
  const [selectedRun, setRun] = useState('');
  const [term, findMail] = useWorkspaceValue<string>('push.term', '', !focusTask);
  const [needle, setNeedle] = useState(term.trim());
  const submitted = useRef('');
  const requestedTask = useRef(focusTask);
  const [submittedView, markSubmitted] = useState(false);
  const [start, startNew] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => {
      if (needle !== term.trim()) {
        setNeedle(term.trim());
        go(0);
      }
    }, 300);
    return () => clearTimeout(id);
  }, [term, needle]);
  const [kind, changeKind] = useState(can('view.friends') ? 'friends' : 'groups');
  const ask = useConfirm();
  const taskList = useRef<HTMLDivElement>(null);
  const focusResults = useRef(false);
  const manualRefresh = useRef(false);
  const checkReview = useRef<() => void>();
  const review = useRef<{ abort: AbortController; version: string }>();
  const versionOf = (mail: PushMail) => JSON.stringify(mail.batches.map(b => [b.app, b.platform, b.botId, b.requestId, b.revision]));
  const [opened, expand] = useWorkspaceValue<string>('push.open', focusTask || '', !focusTask);
  const [filter, select] = useState('');
  const [receipt, showReceipt] = useState('');
  useEffect(() => showReceipt(''), [opened, category, creating]);
  const [query, search] = useState('');
  const workspace=useContext(WorkspaceState);
  const streamKey=JSON.stringify([category,needle,selectedRun]);
  const recent=workspace && taskWindows.get(workspace);
  const restored=recent && !focusTask && recent.query===streamKey && Date.now()-recent.at<60000 ? recent : undefined;
  const [page, go] = useState(restored?.page??0),
    [refresh, reload] = useState(0);
  const [displayPage, displayed] = useState(restored?.page??0);
  const [data, show] = useState<TaskWindow | undefined>(restored?.data),
    [readError, setReadError] = useState(''),
    [loading, setLoading] = useState(true),
    [notice, setNotice] = useState(''),
    [error, report] = useState(''),
    [busy, lock] = useState(false);
  useListPosition(taskList,'tasks.'+category,!!data || category==='draft');
  useEffect(() => {
    if (!current || !can('push.history') || category === 'draft') {
      setLoading(false);
      setReadError('');
      setNotice('');
      return;
    }
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    let append = page>0 && displayPage===page-1 && !!data;
    let cached = data?.items ?? [];
    async function load() {
      try {
        const read = (index:number, after?:string) => admin<TaskWindow>(sessionId, 'push', '', {
          method: 'listPushes',
          input: { platform:current!.Platform, botId:String(current!.BotId), grouped: true, tasks: true, category, search: needle, selectedRun, after, offset: index * 10, limit: 10 }
        });
        // Extend from the tail. Poll only batches with outstanding deliveries.
        let result = await read(append ? page : 0,append ? data?.cursor : '');
        if (!live) return;
        if (result.reset) {
          if (workspace) taskWindows.delete(workspace);
          setNotice('记录已变化，正在重新读取列表。');
          go(0);
          return;
        }
        if (append) {
          result.items = appendRows(cached,result.items,page*10,mailKey);
          append=false;
        } else if (page && page*10 < result.total) {
          const changed = manualRefresh.current || result.total!==data?.total || !result.items.length || !cached.length || mailKey(result.items[0])!==mailKey(cached[0]);
          for (let n=1; n<=page && live; n++) {
            const prior = cached.slice(n*10,n*10+10);
            const fresh = changed || !prior.length || prior.some(r => ['pending','scheduled','sending'].includes(r.state) || r.runs?.some(x=>x.state!=='done' && x.state!=='paused'));
            if (result.cursor==='') break;
            const batch = fresh || changed ? await read(n,result.cursor) : undefined;
            result.items = appendRows(result.items,batch?.items ?? prior,n*10,mailKey);
            result.cursor = batch ? batch.cursor : n===page ? data?.cursor : undefined;
          }
        }
        cached = result.items;
        if (live) {
          const last = Math.max(0, Math.ceil(result.total / 10) - 1);
          if (page > last) {
            review.current?.abort.abort();
            expand('');
            live = false;
            setLoading(true);
            go(0);
            manualRefresh.current = false;
            setNotice('记录数量已变化，已刷新列表。');
            return;
          }
          const active = review.current;
          if (active && !result.items.some(row => versionOf(row) === active.version)) {
            active.abort.abort();
            report('推送进度已变化，请重新核对目标后操作。');
          }
          if (manualRefresh.current) setNotice('记录已刷新');
          manualRefresh.current = false;
          setReadError('');
          displayed(page);
          if(workspace) taskWindows.set(workspace,{query:streamKey,page,data:result,at:Date.now()});
          show(result);

          const sent = result.items.find(r => (r.plan?.root ?? r.requestId) === submitted.current);
          if (requestedTask.current) {
            if (!result.items.some(r => mailKey(r) === requestedTask.current)) {
              setNotice('该任务已不在最近列表中，请按任务名称搜索。');
              expand('');
            } else showMobile(true);
            requestedTask.current = undefined;
          } else if (sent) {
            expand(mailKey(sent));
            submitted.current = '';
          } else {
            expand(previous => result.items.some(r => mailKey(r) === previous)
              ? previous : result.items.length ? mailKey(result.items[0]) : '');
          }
          if (review.current || result.items.some(t => ['pending', 'scheduled', 'sending'].includes(t.state) || t.runs?.some(x => x.state !== 'done' && x.state !== 'paused'))) {
            const due = Math.min(
              ...result.items.flatMap(
                t => t.runs?.filter(x => x.state !== 'done' && x.state !== 'paused').map(x => x.due) ?? (['pending', 'scheduled', 'sending'].includes(t.state) ? [t.scheduleAt] : [])
              )
            );
            timer = setTimeout(load, review.current ? 3000 : Math.max(3000, Math.min(60000, due - Date.now() + 500)));
          }
        }
      } catch (e) {
        if (live) {
          review.current?.abort.abort();
          if (e instanceof AdminError && [401, 403].includes(e.status)) {
            if(workspace) taskWindows.delete(workspace);
            show(undefined);

            expand('');
            search('');
            select('');
          }
          manualRefresh.current = false;
          setReadError(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (live) {
          setLoading(false);
          if (focusResults.current && document.activeElement === document.body) {
            taskList.current?.focus({ preventScroll: true });
          }
          focusResults.current = false;
        }
      }
    }
    if(!append) setLoading(true);
    checkReview.current = () => {
      clearTimeout(timer);
      timer = setTimeout(load, 3000);
    };
    void load();
    return () => {
      review.current?.abort.abort();
      live = false;
      checkReview.current = undefined;
      clearTimeout(timer);
    };
  }, [page, refresh, sessionId, category, needle, selectedRun]);
  const actionsLocked = busy || loading || !!readError;
  const [selecting, setSelecting] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const canDelete = category==='done' && can('push.history') && can('push.deletePushHistory');
  const pickingRecords = canDelete && selecting;
  useEffect(()=>{
    setSelecting(false);
    setChecked([]);
  },[current?.key, category, needle]);
  async function removeRecords() {
    if (!current || !pickingRecords || actionsLocked || !checked.length) return;
    const records = (data?.items ?? []).filter(row=>checked.includes(mailKey(row)))
      .map(({app,requestId,createdAt})=>({app,requestId,createdAt}));
    if (records.length!==checked.length) return report('记录已变化，请重新选择');
    if (!await ask({
      title:'删除 '+records.length+' 条推送记录？',
      description:'将永久删除所选任务的全部批次、周期和回执，删除后无法重试或复用。已发出的消息不会撤回。',
      action:'删除记录',destructive:true
    })) return;
    lock(true);
    try {
      await admin(sessionId,'push','',{method:'deletePushHistory',input:{
        platform:current.Platform,botId:String(current.BotId),confirm:true,records
      }});
      if (workspace) taskWindows.delete(workspace);
      setSelecting(false);
      setChecked([]);
      show(undefined);
      expand('');
      setRun('');
      go(0);
      reload(n=>n+1);
      setNotice('已删除 '+records.length+' 条记录');
    } catch(e) {
      report(String(e));
    } finally {
      lock(false);
    }
  }

  async function change(r: PushMail, cancel: boolean, index?: number, hidden = 0) {
    if (actionsLocked || review.current) return;
    const abort = new AbortController();
    review.current = { abort, version: versionOf(r) };
    checkReview.current?.();
    const item = index === undefined ? undefined : r.items[index];
    const risk = !cancel && item?.state === 'unconfirmed';
    const uncertain = r.items.filter(i => i.state === 'unconfirmed').length;
    const title = cancel ? (item ? '取消此目标' : '取消剩余推送') : risk ? '确认可能重复发送' : item ? '单独重试' : '重试失败目标';
    const approved = await ask({
      signal: abort.signal,
      title,
      description: [
        r.platform,
        r.botId,
        ...(hidden ? ['本次操作包含筛选条件外的 ' + hidden + ' 个目标。'] : []),
        item
          ? targetLabel(item.target)
          : r.requestId +
            ' · ' +
            (cancel
              ? '可取消目标 ' + r.items.filter(i => ['waiting', 'failed', 'unconfirmed'].includes(i.state)).length
              : '失败目标 ' + r.items.filter(i => i.state === 'failed').length) +
            ' 个',
        risk
          ? '上次可能已经送达。请先在平台核实，继续可能产生重复消息。'
          : cancel
            ? '不会撤回已提交的消息。在途目标将继续处理。' +
              (index === undefined ? '等待、失败和回执不明的目标将不再可重试。' + (uncertain ? '其中 ' + uncertain + ' 个目标可能已经送达。' : '') : '')
            : item
              ? '仅重试该目标尚未确认的气泡。'
              : '仅重试失败目标尚未确认的气泡。' + (uncertain ? '跳过 ' + uncertain + ' 个回执不明的目标，请逐个核实。' : '')
      ].join(' · '),
      action: cancel ? '确认取消' : '确认重试',
      destructive: true
    });
    review.current = undefined;
    if (!approved || abort.signal.aborted) return;
    setNotice('');
    lock(true);
    report('');
    let submitted = 0;
    try {
      const action = cancel ? 'cancelPush' : 'retryPush';
      let offset = 0;
      for (const batch of r.batches) {
        const start = offset;
        offset += batch.items.length;
        if (index !== undefined && (index < start || index >= offset)) continue;
        if (index === undefined && !batch.items.some(x => (cancel ? ['waiting', 'failed', 'unconfirmed'].includes(x.state) : x.state === 'failed'))) continue;
        await admin(sessionId, 'push', '', {
          method: action,
          input: {
            platform: batch.platform,
            botId: batch.botId,
            app: batch.app,
            requestId: batch.requestId,
            revision: batch.revision,
            index: index === undefined ? undefined : index - start,
            acceptDuplicateRisk: risk,
            confirm: true
          }
        });
        submitted++;
      }
      setNotice(cancel ? '已提交取消请求' : '已提交重试请求');
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      report((submitted ? '已有 ' + submitted + ' 批提交成功。' : '') + '请刷新核对推送记录后再操作。' + reason);
    } finally {
      reload(x => x + 1);
      lock(false);
    }
  }
  async function togglePause(task: PushMail) {
    if (actionsLocked) return;
    lock(true);
    report('');
    setNotice('');
    try {
      await admin(sessionId, 'push', '', {
        method: task.paused ? 'resumePush' : 'pausePush',
        input: {
          platform: task.platform, botId: task.botId, requestId: task.requestId,
          controlVersion: task.controlVersion ?? 0, confirm: true
        }
      });
    } catch (error) {
      report(error instanceof Error ? error.message : '任务状态更新失败，请刷新后重试');
    } finally {
      manualRefresh.current = true;
      reload(x => x + 1);
      lock(false);
    }
  }
  const unfinished = writable && start > 0 && !submittedView && !drafts.saved && ['all', 'draft'].includes(category) && !term;
  const results = category !== 'draft' && opened ? data?.items.filter(x => mailKey(x) === opened) : [];
  const activeDrafts = drafts.rows.filter(x => x.value.bot === account &&
    [x.value.content.name, x.value.bot, ...x.value.content.blocks.map(summary)].join(' ').toLowerCase().includes(term.trim().toLowerCase())
  );
  async function beginTask(row?: TaskDraft, source?: PushMail) {
    if (busy || drafts.saving) return;
    if (
      dirty?.size &&
      !(await ask({ title: '切换推送任务', description: '当前编辑有未保存的内容，请先保存草稿，或放弃修改。', action: '放弃修改', destructive: true }))
    )
      return;
    if (!row) {
      findMail('');
      setNeedle('');
      setRun('');
      if (category !== 'draft') chooseCategory('all');
      go(0);
    }
    markSubmitted(false);
    setCompose(true);
    showMobile(true);
    expand('');
    if (source?.message) {
      const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
      seed({
        id,
        revision: 0,
        updatedAt: Date.now(),
        value: {
          bot: JSON.stringify([source.platform, source.botId]),
          kind,
          recipients: [],
          content: {
            requestId: id,
            blocks: source.message,
            when: '',
            channel: '',
            extra: '',
            retries: 0,
            name: source.plan?.name ? source.plan.name + ' 副本' : ''
          }
        }
      });
    } else seed(row);
    drafts.choose(row);
    startNew(n => n + 1);
    if (row) changeKind(row.value.kind);
  }
  function historyView(row: PushMail) {
    setCompose(false);
    showMobile(true);
    expand(mailKey(row));
    select('');
    search('');
  }
  async function stop(r: PushMail) {
    if (
      !(await ask({
        title: '停止周期计划',
        description: '取消该计划所有尚未发送的目标。已发送和正在发送的消息不受影响。',
        action: '停止计划',
        destructive: true
      }))
    )
      return;
    lock(true);
    try {
      const res = await admin<{ stopped: number }>(sessionId, 'push', '', {
        method: 'cancelSeries',
        input: { platform: r.platform, botId: r.botId, requestId: r.requestId, revision: r.revision, confirm: true }
      });
      setNotice('已取消 ' + res.stopped + ' 个待发目标');
      reload(n => n + 1);
    } catch (e) {
      report(String(e));
    } finally {
      lock(false);
    }
  }
  function submittedTask(id: string) {
    submitted.current = id;
    markSubmitted(true);
    report('');
    setNotice('');
    seed(undefined);
    startNew(n => n + 1);
    if (drafts.saved) void drafts.remove(drafts.saved);
    if (can('push.history')) {
      setCompose(false);
      expand('');
      showMobile(true);
    }
    chooseCategory('all');
    setRun('');
    findMail('');
    setNeedle('');
    go(0);
    reload(n => n + 1);
  }
  return (
    <section className='push-workspace task-space' data-history={!creating} data-mobile={mobile}>
      <aside className='task-rail' aria-label='运营任务'>
        <div className='task-finder'>
          {destination && (
            <button type='button' title={'返回' + destination} aria-label={'返回' + destination} onClick={back}>
              <ChevronLeft size={18} />
            </button>
          )}
          <input type='search' aria-label='搜索推送任务' placeholder='搜索推送' value={term} onInput={e => findMail(e.currentTarget.value)} />
          {writable && (
            <button type='button' title='新建推送' aria-label='新建推送' disabled={busy || drafts.saving} onClick={() => beginTask()}>
              <PenSquare size={15} /> 写推送
            </button>
          )}
        </div>
        <div className='task-tabs'>
          {[
            ['all', '全部'],
            ['draft', '草稿'],
            ['planned', '计划中'],
            ['done', '已结束']
          ].map(([id, label]) => (
            <button
              key={id}
              aria-pressed={category === id}
              onClick={() => {
                if (can('push.history')) setCompose(false);
                if (id === category) {
                  if (!opened && data?.items[0] && id !== 'draft') expand(mailKey(data.items[0]));
                  return;
                }
                select('');
                search('');
                setNotice('');
                report('');
                expand('');
                chooseCategory(id);
                go(0);
                setRun('');
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {canDelete && <div className="flex items-center justify-end gap-1">
          <Button size="sm" variant="ghost" disabled={busy || (!selecting && !data?.items.length)}
            onClick={()=>{setChecked([]);setSelecting(!selecting);}}>{selecting?'取消选择':'选择记录'}</Button>
          {selecting && <Button size="sm" variant="destructive" disabled={!checked.length || actionsLocked}
            onClick={removeRecords}>删除（{checked.length}）</Button>}
        </div>}
        <div className='task-scroll' ref={taskList} tabIndex={-1}>
          {unfinished && (
            <button
              className='task-entry'
              aria-pressed={creating}
              onClick={() => {
                setCompose(true);
                showMobile(true);
              }}
            >
              <PenSquare size={18} />
              <span>
                <b>继续编辑</b>
                <small>待推送</small>
              </span>
            </button>
          )}
          {['all', 'draft'].includes(category) &&
            <WindowRows scope={"PushHistoryactiveDrafts:"+(term)} estimate={62} rows={activeDrafts} render={row => (
              <div className='task-draft' key={row.id}>
                <button
                  className='task-entry'
                  aria-pressed={creating && drafts.saved?.id === row.id}
                  disabled={drafts.saving}
                  onClick={() => {
                    if (drafts.saved?.id === row.id) {
                      setCompose(true);
                      showMobile(true);
                    } else void beginTask(row);
                  }}
                >
                  <FilePenLine size={18} />
                  <span>
                    <b>{row.value.content.name || '未命名草稿'}</b>
                    <span>{row.value.content.blocks.map(summary).join(' ') || '待编辑'}</span>
                    <small>
                      草稿 · {row.value.recipients.length} 个目标 · {new Date(row.updatedAt).toLocaleDateString()}
                    </small>
                  </span>
                </button>
                <button
                  aria-label='删除草稿'
                  disabled={drafts.saving}
                  onClick={async () => {
                    if (await ask({ title: '删除草稿', description: row.value.content.name || '未命名草稿', action: '删除', destructive: true }))
                      await drafts.remove(row);
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            )}/>}
          {category === 'draft' && drafts.loading && <Loading>正在读取草稿…</Loading>}
          {category !== 'draft' && loading && !data && <Loading>正在读取任务…</Loading>}
          {category !== 'draft' &&
            <WindowRows scope={"PushHistory.items:"+(category+needle)} estimate={62} rows={data?.items ?? []} render={r => {
              const Icon = r.runs || r.state === 'scheduled' ? CalendarClock : Send;
              const failed = r.items.filter(item => item.state === 'failed').length;
              const unclear = r.items.filter(item => item.state === 'unconfirmed').length;
              return (
                <div key={mailKey(r)} className="flex items-center min-w-0">
                  {pickingRecords && <input type="checkbox" className="shrink-0 mx-1" aria-label={'选择记录 · '+(r.plan?.name || excerpt(r) || r.requestId)}
                    checked={checked.includes(mailKey(r))}
                    disabled={busy || (checked.length>=50 && !checked.includes(mailKey(r)))}
                    onChange={e=>{
                      const id=mailKey(r);
                      setChecked(e.currentTarget.checked ? [...checked,id] : checked.filter(key=>key!==id));
                    }}/>}
                <button className='task-entry' aria-pressed={!creating && opened === mailKey(r)} onClick={() => historyView(r)}>
                  <Icon size={18} />
                  <span>
                    <b>{r.plan?.name || excerpt(r) || '消息推送'}</b>
                    <span>{r.plan?.name ? excerpt(r) : r.platform + ' · ' + r.botId}</span>
                    <small>
                      {r.runs && r.plan ? '周期 ' + r.plan.occurrence + '/' + r.runs.length + ' · ' : ''}
                      {taskStatus(r)} · {r.items.filter(item => item.state === 'confirmed').length}/{r.items.length} 个目标
                      {!!(failed || unclear) && <span className="warn"> · {[failed && failed + ' 失败', unclear && unclear + ' 待核实'].filter(Boolean).join(' · ')}</span>}
                    </small>
                    <time title={time(r.scheduleAt || r.createdAt)}>
                      {new Date(r.scheduleAt || r.createdAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}
                    </time>
                  </span>
                </button>
                </div>
              );
            }}/>}
          {!unfinished && !drafts.loading && ((category === 'draft' && !activeDrafts.length) ||
            (category !== 'draft' && !data?.total && !loading && (category !== 'all' || !activeDrafts.length))) && (
            <small className='task-muted'>{category === 'all' && !term ? '暂无任务' : '暂无匹配任务'}</small>
          )}
          {data && !readError && category!=='draft' && page===displayPage && (data.cursor!==undefined ? !!data.cursor : (page+1)*10<data.total) && data.items.length>page*10 &&
            <More token={page} paused={busy||loading||!!review.current} load={()=>go(page+1)}/>}
          {readError && <button onClick={() => reload(n => n + 1)}>读取失败，重试</button>}
        </div>
        {drafts.error && <p role='alert'>{drafts.error}</p>}

      </aside>
      {writable && (start > 0 || creating) && (!submittedView || creating) && (
        <div className='task-editor' hidden={!creating}>
          <TaskContext.Provider value={{ backToList: () => showMobile(false), initial: initial?.value, save: drafts.save, saving: drafts.saving, saved: drafts.saved, savedError: drafts.error }}>
            <Social key={start} mode={kind} pushPicker changeKind={changeKind} onSubmitPush={submittedTask} />
          </TaskContext.Provider>
        </div>
      )}
      {!creating && can('push.history') && (
        <Card className='client-push' key={opened || 'empty'}>
          {category !== 'draft' && <div className='push-log-head'>
            <TaskBack onBack={() => showMobile(false)} />
            <h3>
              {results?.[0]?.plan?.name || (opened ? '消息正文' : '')}
            </h3>
            {!readError && notice === '记录已刷新' && <small role="status">{notice}</small>}
            <Button aria-label="刷新记录" title="刷新记录" variant="ghost" size="icon"
              disabled={busy || loading}
              onClick={() => {
                manualRefresh.current = true;
                setNotice('');
                reload(x => x + 1);
              }}
            >
              <RefreshCw size={16} />
            </Button>
          </div>}
          {error && (
            <p role='alert' className='warn'>
              {error}
            </p>
          )}
          {category !== 'draft' && loading && !data && <Loading>正在读取记录…</Loading>}
          {!readError && notice && notice !== '记录已刷新' && <div role='status'>{notice}</div>}
          {readError && (
            <p role='alert' className='warn'>
              读取失败。{data && '当前显示上次记录，重试和取消已暂停。'}请刷新记录。{readError}
            </p>
          )}
          {!readError && !drafts.loading && (category === 'draft' || (!loading && data?.total === 0)) && (
            <div className='push-empty'>
              <Send size={30} />
              <h3>{category === 'draft' && (activeDrafts.length || unfinished) ? '选择草稿继续编辑'
                : term ? '没有匹配的任务' : category === 'planned' ? '暂无发送计划'
                : category === 'done' ? '暂无已结束的任务' : category === 'draft' ? '暂无草稿'
                : activeDrafts.length || unfinished ? '选择草稿继续编辑' : '暂无推送任务'}</h3>
              {term ? <Button onClick={() => findMail('')}>清空搜索</Button>
                : writable && !unfinished && !activeDrafts.length && <Button onClick={() => beginTask()}>开始编写</Button>}
            </div>
          )}
          {category !== 'draft' && !loading && !!data?.total && !opened && <p>选择左侧任务查看消息</p>}
          {results?.map(r => {
            const completed = r.items.filter(i => i.state === 'confirmed').length;
            const failed = r.items.filter(i => i.state === 'failed').length;
            const uncertain = r.items.filter(i => i.state === 'unconfirmed').length;
            const cancelled = r.items.filter(i => i.state === 'cancelled').length;
            const pending = r.items.length - completed - failed - uncertain - cancelled;
            const preview = r.message?.map(summary).join(' · ') || r.types.map(t => labels[t] || t).join(' + ');
            const key = mailKey(r);
            const readingReceipt = receipt === key;
            const visible = (item: PushRecord['items'][number]) =>
              (!filter || filter === item.state) && targetLabel(item.target).toLowerCase().includes(query.trim().toLowerCase());
            const receiptRows = r.items.flatMap((i,index)=>visible(i)?[{i,index}]:[]);
            const matching = receiptRows.map(row=>row.i);
            const hiddenFailures = failed - matching.filter(item => item.state === 'failed').length;
            const hiddenCancellations = r.items.filter(item => !visible(item) && ['waiting', 'failed', 'unconfirmed'].includes(item.state)).length;
            return (
              <section key={key} className="task-receipt break-all" aria-label="任务回执">
                <div className="receipt-summary">
                  <span className='receipt-counts'>
                    <Badge variant={r.state === 'confirmed' ? 'success' : 'secondary'}>{taskStatus(r)}</Badge>
                    <span>共 {r.items.length} 个目标</span>
                    {completed > 0 && <span>平台已确认 {completed}</span>}
                    {pending > 0 && <span>待完成 {pending}</span>}
                    {failed > 0 && <span className='warn'>失败 {failed}</span>}
                    {uncertain > 0 && <span className='warn'>回执不明 {uncertain}</span>}
                    {cancelled > 0 && <span>已取消 {cancelled}</span>}
                  </span>
                  <div className="receipt-controls">
                  {!r.notice && !r.app && (pending > 0 || r.runs?.some(run => run.state !== 'done') || (r.paused && failed + uncertain > 0)) && (
                    <Allowed action={r.paused ? 'push.retryPush' : 'push.cancelPush'}>
                      <Button variant="outline" disabled={actionsLocked} onClick={() => togglePause(r)}>
                        {r.paused ? '继续' : '暂停'}{r.runs ? '计划' : '推送'}
                      </Button>
                    </Allowed>
                  )}
                  <Button variant="ghost" aria-expanded={readingReceipt} onClick={() => showReceipt(readingReceipt ? '' : key)}>
                    {readingReceipt ? '返回正文' : '查看回执'}
                  </Button>
                  </div>
                </div>
                <div className="mail-letter" hidden={readingReceipt}>
                <header className="mail-envelope">
                  <div>收件人　{r.items.slice(0, 2).map(item => targetLabel(item.target)).join('、')}
                    {r.items.length > 2 && ' 等 ' + r.items.length + ' 个目标'}</div>
                  <div>发件人　{r.platform} · {r.botId}　{time(r.scheduleAt || r.createdAt)}
                  </div>
                  {!r.message && <strong>{preview}</strong>}
                </header>
                    {r.runs && r.plan && (
                      <div className='task-cycle'>
                        <span>
                          {r.plan.days === 1 ? '每天' : '每周'} · 共 {r.plan.times} 次
                        </span>
                        <select
                          aria-label='查看周期回执'
                          value={r.runs.find(x => x.number === r.plan?.occurrence)?.id}
                          onChange={e => {
                            setRun(e.currentTarget.value);
                            select('');
                            search('');
                          }}
                        >
                          {r.runs.map(run => (
                            <option key={run.id} value={run.id}>
                              第 {run.number} 次 · {labels[run.state] || '已结束'}
                            </option>
                          ))}
                        </select>
                        {r.runs.some(run => run.state !== 'done') && (
                          <Allowed action='push.cancelPush'>
                            <Button variant='outline' disabled={actionsLocked} onClick={() => stop(r)}>
                              停止周期计划
                            </Button>
                          </Allowed>
                        )}
                      </div>
                    )}
                    {(r.notice || r.audience) && (
                      <p>
                        {r.notice && (
                          <span className='block'>
                            {r.notice.report ? '定时报表' : '同步通知'} · 请在对应的{r.notice.report ? '报表发送记录' : '通知记录'}
                            中查看主备账号和重试。
                          </span>
                        )}
                        {r.audience && (
                          <span className='block'>
                            {r.audience.kind === 'friends' ? '联系人' : '群聊'} · 共 {r.audience.batches} 批 · {r.audience.labels.join('，') || '全部已同步'}
                            {r.audience.excluded ? ' · 整体排除 ' + r.audience.excluded + ' 个' : ''}
                          </span>
                        )}
                      </p>
                    )}
                <div className="mail-body" aria-label="消息正文">
                  {r.message ? splitBubbles(r.message).map((group, index) => (
                    <article key={index} className="mail-outgoing">
                      <div className="mail-content">
                        <PushBubble group={group} />
                        <div className="actions"><BubbleActions group={group} index={index + 1} /></div>
                      </div>
                      <Avatar name={r.botId} />
                    </article>
                  )) : <p>此记录仅保留消息类型，正文已清除。</p>}
                </div>
                {r.message && (
                  <div className="mail-tools">
                    <MessageClipboard readOnly blocks={r.message} />
                    {writable && can('push.createPush') && (
                      <Button variant="ghost" disabled={busy} onClick={() => beginTask(undefined, r)}>
                        复用正文新建任务
                      </Button>
                    )}
                  </div>
                )}
                </div>
                {readingReceipt && <div className="mail-details">
                    <h3 className="sr-only">发送对象</h3>
                    {uncertain > 0 && <p className="receipt-note">回执不明的目标不参与批量重试。请先核实是否已收到消息。</p>}
                    <div className='actions flex-wrap'>
                      <input
                        className='max-w-full'
                        aria-label='搜索发送对象'
                        placeholder='搜索 ID 或频道'
                        value={query}
                        onInput={e => search(e.currentTarget.value)}
                      />
                      <select aria-label='发送结果' value={filter} onChange={e => select(e.currentTarget.value)}>
                        <option value=''>全部结果</option>
                        {['confirmed', 'failed', 'unconfirmed', 'waiting', 'sending', 'cancelled'].map(state => (
                          <option key={state} value={state}>
                            {labels[state]}
                          </option>
                        ))}
                      </select>
                      {(query || filter) && (
                        <Button
                          variant='ghost'
                          onClick={e => {
                            e.currentTarget.closest('.task-receipt')?.querySelector<HTMLInputElement>('input[aria-label="搜索发送对象"]')?.focus();
                            search('');
                            select('');
                          }}
                        >
                          重置对象筛选
                        </Button>
                      )}
                      {!r.paused && !r.notice && failed > 0 && (
                        <Allowed action='push.retryPush'>
                          <Button disabled={actionsLocked} onClick={() => change(r, false, undefined, hiddenFailures)}>
                            重试失败目标（{failed}）
                          </Button>
                        </Allowed>
                      )}
                      {r.items.some(i => ['waiting', 'failed', 'unconfirmed'].includes(i.state)) && (
                        <Allowed action='push.cancelPush'>
                          <Button variant='outline' disabled={actionsLocked} onClick={() => change(r, true, undefined, hiddenCancellations)}>
                            取消剩余推送
                          </Button>
                        </Allowed>
                      )}
                    </div>
                    {(query || filter) && (
                      <p role='status'>
                        匹配 {matching.length} / {r.items.length} 个目标。批量操作仍按整条记录执行。
                      </p>
                    )}
                    {!matching.length && <p>没有匹配的发送对象</p>}
                    {<WindowRows scope={"PushHistoryreceiptRows:"+(key+query+filter)} estimate={95} rows={receiptRows} render={({i,index}) => (
                          <div className='mt-3 border-t pt-2 receipt-line' key={index} data-status={i.state}>
                            <b>{targetLabel(i.target)}</b>　<span>{labels[i.state]}</span>
                            <small>
                              尝试 {i.attempts} 次 · 已确认气泡 {i.confirmed}/{i.total || '—'}
                            </small>
                            {i.error && <p className='warn'>{i.error}</p>}
                            {!r.paused && i.state === 'waiting' && <small>{i.waitingForBot ? '下次检查' : '下次执行'} {time(i.nextAt)}</small>}
                            <div className='actions flex-wrap'>
                              {!r.paused && !r.notice && ['failed', 'unconfirmed'].includes(i.state) && (
                                <Allowed action='push.retryPush'>
                                  <Button disabled={actionsLocked} variant='outline' onClick={() => change(r, false, index)}>
                                    {i.state === 'unconfirmed' ? '核实后重试' : '单独重试'}
                                  </Button>
                                </Allowed>
                              )}
                              {i.state === 'waiting' && (
                                <Allowed action='push.cancelPush'>
                                  <Button variant='outline' disabled={actionsLocked} onClick={() => change(r, true, index)}>
                                    取消此目标
                                  </Button>
                                </Allowed>
                              )}
                            </div>
                            {i.history.length > 0 && (
                              <DetailView title="执行明细">
                                {i.history.map(h => (
                                  <p>
                                    {time(h.at)} · {labels[h.state]} {h.detail}
                                  </p>
                                ))}
                              </DetailView>
                            )}
                          </div>
                        )}/>}
                    {r.message?.some(b => b.type !== 'text') && (
                      <DetailView title="完整消息配置">
                        <pre className="whitespace-pre-wrap break-all">{JSON.stringify(r.message, null, 2)}</pre>
                      </DetailView>
                    )}
                    <DetailView title="任务信息">创建于 {time(r.createdAt)} · {r.app || '控制台'}
                      <small className='block'>任务编号 {r.requestId}</small>
                    </DetailView>
                </div>}
              </section>
            );
          })}
        </Card>
      )}
    </section>
  );
}
