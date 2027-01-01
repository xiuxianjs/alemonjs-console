import { Loading } from '@/components/ui/skeleton';
import './push-workspace.css';
import { TaskContext, type TaskDraft, useTaskDrafts } from './PushTask';
import { useContext } from 'preact/hooks';
import { DraftContext } from './drafts';
import { Clock3, PenSquare, Send, CalendarClock, FilePenLine, Trash2, ChevronLeft } from 'lucide-preact';
import Social from './Social';

import { splitBubbles } from '@/contracts/bubbles';
import { BubbleActions, MessageClipboard } from './MessageClipboard';
import { Allowed } from './shared';
import { useEffect, useRef, useState } from 'preact/hooks';
import { admin, AdminError } from '@/api/console';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Pagination } from '@/components/ui/pagination';
import { useConfirm } from '@/components/ui/alert-dialog';
import { useConsole } from './shared';
import { ImagePreview } from './ImageFields';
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
export function pushNotice(r: Pick<PushRecord, 'state'> | undefined) {
  if (!r?.state) return '未收到回执，请查看发送记录';
  if (r.state === 'confirmed') return '平台已确认发送';
  if (r.state === 'pending') return '已加入推送队列，可在发送记录中查看进度';
  if (r.state === 'scheduled') return '已创建定时推送';
  return (labels[r.state] || r.state) + '，请查看发送记录';
}
const mailKey = (r: PushMail) => JSON.stringify([r.app, r.platform, r.botId, r.plan?.root ?? r.requestId]);
const excerpt = (r: PushMail) => r.message?.map(summary).join(' · ') || r.types.map(t => labels[t] || t).join(' + ');
export default function PushHistory({ back, destination }: { back: () => void; destination: string }) {
  const { sessionId, can } = useConsole();
  const writable = can('view.push') && (can('push.createPush') || can('push.manageRate'));
  const [compose, setCompose] = useState(!can('push.history'));
  const initialView = useRef(can('push.history'));
  const creating = writable && (compose || !can('push.history'));
  const drafts = useTaskDrafts(can('push.createPush'));
  const dirty = useContext(DraftContext);
  const [initial, seed] = useState<TaskDraft>();
  const [category, chooseCategory] = useState('all');
  const [mobile, showMobile] = useState(false);
  const [selectedRun, setRun] = useState('');
  const [needle, setNeedle] = useState('');
  const submitted = useRef('');
  const [single, isolate] = useState(false);
  const [submittedView, markSubmitted] = useState(false);
  const [start, startNew] = useState(0);
  const [term, findMail] = useState('');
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
  const heading = useRef<HTMLHeadingElement>(null);
  const focusResults = useRef(false);
  const manualRefresh = useRef(false);
  const checkReview = useRef<() => void>();
  const review = useRef<{ abort: AbortController; version: string }>();
  const versionOf = (mail: PushMail) => JSON.stringify(mail.batches.map(b => [b.app, b.platform, b.botId, b.requestId, b.revision]));
  const [opened, expand] = useState('');
  const [filter, select] = useState('');
  const [query, search] = useState('');
  const [page, go] = useState(0),
    [refresh, reload] = useState(0);
  const [displayPage, displayed] = useState(0);
  const [data, show] = useState<{ items: PushMail[]; total: number }>(),
    [readError, setReadError] = useState(''),
    [loading, setLoading] = useState(true),
    [notice, setNotice] = useState(''),
    [error, report] = useState(''),
    [busy, lock] = useState(false);
  useEffect(() => {
    if (!can('push.history')) return;
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const result = await admin<{ items: PushMail[]; total: number }>(sessionId, 'push', '', {
          method: 'listPushes',
          input: { grouped: true, tasks: true, category, search: needle, selectedRun, offset: page * 10, limit: 10 }
        });
        if (live) {
          const last = Math.max(0, Math.ceil(result.total / 10) - 1);
          if (page > last) {
            review.current?.abort.abort();
            expand('');
            live = false;
            setLoading(true);
            go(last);
            manualRefresh.current = false;
            setNotice('记录数量已变化，已返回第 ' + (last + 1) + ' 页。');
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
          show(result);

          const sent = result.items.find(r => (r.plan?.root ?? r.requestId) === submitted.current);
          if (initialView.current && result.items.length) {
            initialView.current = false;
            expand(mailKey(result.items[0]));
            isolate(true);
          } else if (sent) {
            expand(mailKey(sent));
            isolate(true);
            submitted.current = '';
          } else expand(previous => (previous && result.items.some(r => mailKey(r) === previous) ? previous : ''));
          if (review.current || result.items.some(t => ['pending', 'scheduled', 'sending'].includes(t.state) || t.runs?.some(x => x.state !== 'done'))) {
            const due = Math.min(
              ...result.items.flatMap(
                t => t.runs?.filter(x => x.state !== 'done').map(x => x.due) ?? (['pending', 'scheduled', 'sending'].includes(t.state) ? [t.scheduleAt] : [])
              )
            );
            timer = setTimeout(load, review.current ? 3000 : Math.max(3000, Math.min(60000, due - Date.now() + 500)));
          }
        }
      } catch (e) {
        if (live) {
          review.current?.abort.abort();
          if (e instanceof AdminError && [401, 403].includes(e.status)) {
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
            heading.current?.focus();
          }
          focusResults.current = false;
        }
      }
    }
    setLoading(true);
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
  const actionsLocked = busy || page !== displayPage || loading || !!readError;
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
  const results = single && opened ? data?.items.filter(x => mailKey(x) === opened) : data?.items;
  const activeDrafts = drafts.rows.filter(x =>
    [x.value.content.name, x.value.bot, ...x.value.content.blocks.map(summary)].join(' ').toLowerCase().includes(term.trim().toLowerCase())
  );
  async function beginTask(row?: TaskDraft, source?: PushMail) {
    if (busy || drafts.saving) return;
    if (
      dirty?.size &&
      !(await ask({ title: '切换推送任务', description: '当前编辑有未保存的内容，请先保存草稿，或放弃修改。', action: '放弃修改', destructive: true }))
    )
      return;
    initialView.current = false;
    markSubmitted(false);
    setCompose(true);
    showMobile(true);
    expand('');
    isolate(false);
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
  function historyView(row?: PushMail) {
    initialView.current = false;
    setCompose(false);
    showMobile(true);
    isolate(!!row);
    expand(row ? mailKey(row) : '');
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
      isolate(true);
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
      <header className='push-head'>
        <h2>消息推送</h2>
        {destination && (
          <Button variant='ghost' onClick={back}>
            返回{destination}
          </Button>
        )}
        {writable && (
          <button title='新建推送' aria-label='新建推送' disabled={busy || drafts.saving} onClick={() => beginTask()}>
            <PenSquare size={18} />
          </button>
        )}
        {can('push.history') && (
          <button title='发送记录' aria-label='发送记录' onClick={() => historyView()}>
            <Clock3 size={18} />
          </button>
        )}
      </header>
      <aside className='task-rail' aria-label='运营任务'>
        <input type='search' aria-label='搜索推送任务' placeholder='搜索任务、正文或账号' value={term} onInput={e => findMail(e.currentTarget.value)} />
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
                chooseCategory(id);
                go(0);
                setRun('');
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className='task-scroll'>
          {writable && start > 0 && !submittedView && !drafts.saved && category === 'all' && !term && (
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
                <small>选择对象，编写消息</small>
              </span>
            </button>
          )}
          {['all', 'draft'].includes(category) &&
            activeDrafts.map(row => (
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
            ))}
          {category !== 'draft' &&
            data?.items.map(r => {
              const Icon = r.runs || r.state === 'scheduled' ? CalendarClock : Send;
              return (
                <button key={mailKey(r)} className='task-entry' aria-pressed={!creating && opened === mailKey(r)} onClick={() => historyView(r)}>
                  <Icon size={18} />
                  <span>
                    <b>{r.plan?.name || excerpt(r) || '消息推送'}</b>
                    <span>{r.plan?.name ? excerpt(r) : r.platform + ' · ' + r.botId}</span>
                    <small>
                      {r.runs ? '周期 ' + r.plan?.occurrence + '/' + r.runs.length + ' · ' : ''}
                      {labels[r.state]} · {r.items.length} 个目标
                    </small>
                    <time title={time(r.scheduleAt || r.createdAt)}>
                      {new Date(r.scheduleAt || r.createdAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}
                    </time>
                  </span>
                </button>
              );
            })}
          {((category === 'draft' && !activeDrafts.length) ||
            (category !== 'draft' && !data?.total && !loading && (category !== 'all' || !activeDrafts.length))) && (
            <small className='task-muted'>暂无匹配任务</small>
          )}
          {readError && <button onClick={() => reload(n => n + 1)}>读取失败，重试</button>}
        </div>
        {drafts.error && <p role='alert'>{drafts.error}</p>}
        {data && category !== 'draft' && (
          <Pagination
            page={displayPage}
            pages={Math.ceil(data.total / 10)}
            onChange={n => {
              go(n);
              expand('');
              isolate(false);
            }}
          />
        )}
      </aside>
      <div className='task-mobile-head'>
        <button aria-label='返回任务列表' onClick={() => showMobile(false)}>
          <ChevronLeft size={18} />
          任务
        </button>
        <b>{creating ? '编辑推送' : '发送记录'}</b>
        {creating && can('push.history') && (
          <button aria-label='发送记录' onClick={() => historyView()}>
            <Clock3 size={18} />
          </button>
        )}
      </div>
      {writable && (start > 0 || creating) && (!submittedView || creating) && (
        <div className='task-editor' hidden={!creating}>
          <TaskContext.Provider value={{ initial: initial?.value, save: drafts.save, saving: drafts.saving, saved: drafts.saved, savedError: drafts.error }}>
            <Social key={start} mode={kind} pushPicker changeKind={changeKind} onSubmitPush={submittedTask} />
          </TaskContext.Provider>
        </div>
      )}
      {!creating && can('push.history') && (
        <Card className='client-push'>
          <div className='push-log-head'>
            <h3 ref={heading} tabIndex={-1}>
              {single && opened ? '任务详情' : '发送记录'}
            </h3>
            {single && opened && (
              <Button variant='ghost' onClick={() => historyView()}>
                全部记录
              </Button>
            )}
            <Button
              disabled={busy || loading}
              onClick={() => {
                manualRefresh.current = true;
                setNotice('');
                reload(x => x + 1);
              }}
            >
              刷新记录
            </Button>
          </div>
          {!!data?.total && !single && <small>平台确认表示适配器已接受消息。回执不明时请先核实发送结果。</small>}
          {error && (
            <p role='alert' className='warn'>
              {error}
            </p>
          )}
          {loading && !data && <Loading>正在读取记录…</Loading>}
          {!readError && notice && <div role='status'>{notice}</div>}
          {readError && (
            <p role='alert' className='warn'>
              读取失败。{data && '当前显示上次记录，重试和取消已暂停。'}请刷新记录。{readError}
            </p>
          )}
          {!readError && data?.total === 0 && (
            <div className='push-empty'>
              <Send size={30} />
              <h3>{term || category === 'planned' || category === 'done' ? '暂无匹配任务' : '暂无发送记录'}</h3>
              <p>从左侧创建任务或打开草稿，发送后可在这里查看回执。</p>
              {writable && <Button onClick={() => beginTask()}>开始编写</Button>}
            </div>
          )}
          {term && !!data?.total && !results?.length && <p>本页没有匹配的消息</p>}
          {results?.map(r => {
            const completed = r.items.filter(i => i.state === 'confirmed').length;
            const failed = r.items.filter(i => i.state === 'failed').length;
            const uncertain = r.items.filter(i => i.state === 'unconfirmed').length;
            const cancelled = r.items.filter(i => i.state === 'cancelled').length;
            const pending = r.items.length - completed - failed - uncertain - cancelled;
            const preview = r.message?.map(summary).join(' · ') || r.types.map(t => labels[t] || t).join(' + ');
            const key = mailKey(r);
            const visible = (item: PushRecord['items'][number]) =>
              (!filter || filter === item.state) && targetLabel(item.target).toLowerCase().includes(query.trim().toLowerCase());
            const matching = r.items.filter(visible);
            const hiddenFailures = failed - matching.filter(item => item.state === 'failed').length;
            const hiddenCancellations = r.items.filter(item => !visible(item) && ['waiting', 'failed', 'unconfirmed'].includes(item.state)).length;
            return (
              <details
                open={opened === key}
                onToggle={e => {
                  if (e.currentTarget.open && opened !== key) {
                    select('');
                    search('');
                    expand(key);
                  } else if (!e.currentTarget.open && opened === key) expand('');
                }}
                key={key}
                className='task-receipt my-3 rounded-lg border p-3 break-all'
              >
                <summary className='cursor-pointer'>
                  <Badge variant={r.state === 'confirmed' ? 'success' : 'secondary'}>{labels[r.state]}</Badge> {r.platform} · {r.botId} ·
                  {time(r.scheduleAt || r.createdAt)}
                  <strong className='block my-2'>{r.plan?.name || preview.slice(0, 90) + (preview.length > 90 ? '…' : '')}</strong>
                  {opened !== key && r.plan?.name && <span className='block'>{preview.slice(0, 90)}</span>}
                  <span className='receipt-counts'>
                    <span>共 {r.items.length} 个目标</span>
                    {completed > 0 && <span>平台已确认 {completed}</span>}
                    {pending > 0 && <span>待完成 {pending}</span>}
                    {failed > 0 && <span className='warn'>失败 {failed}</span>}
                    {uncertain > 0 && <span className='warn'>回执不明 {uncertain}</span>}
                    {cancelled > 0 && <span>已取消 {cancelled}</span>}
                  </span>
                </summary>
                {opened === key && (
                  <>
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
                    <div className='task-cycle'>
                      <h3>消息内容</h3>
                      {r.message && writable && can('push.createPush') && (
                        <Button variant='outline' disabled={busy} onClick={() => beginTask(undefined, r)}>
                          复用正文新建任务
                        </Button>
                      )}
                    </div>
                    {r.message ? (
                      <div className='task-bubbles' data-single={splitBubbles(r.message).length === 1}>
                        {splitBubbles(r.message).map((group, index) => (
                          <section key={index}>
                            <div className='actions flex-wrap my-2'>
                              <small>气泡 {index + 1}</small>
                              <BubbleActions group={group} index={index + 1} />
                            </div>
                            {group.map((block, n) => (
                              <div key={n} className='whitespace-pre-wrap break-all'>
                                {summary(block)}
                                {(block.type === 'image' || block.type === 'canvas') && (
                                  <div className='max-w-sm'>
                                    <ImagePreview image={block} values={{}} />
                                  </div>
                                )}
                              </div>
                            ))}
                          </section>
                        ))}
                        <MessageClipboard readOnly blocks={r.message} />
                        {r.message.some(b => b.type !== 'text') && (
                          <details>
                            <summary>完整消息配置</summary>
                            <pre className='whitespace-pre-wrap break-all'>{JSON.stringify(r.message, null, 2)}</pre>
                          </details>
                        )}
                      </div>
                    ) : (
                      <p>此记录仅保留消息类型，正文已清除。</p>
                    )}
                    <h3 className='mt-4'>发送对象</h3>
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
                            e.currentTarget.closest('details')?.querySelector<HTMLInputElement>('input[aria-label="搜索发送对象"]')?.focus();
                            search('');
                            select('');
                          }}
                        >
                          重置对象筛选
                        </Button>
                      )}
                      {!r.notice && failed > 0 && (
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
                    {r.items.map(
                      (i, index) =>
                        visible(i) && (
                          <div className='mt-3 border-t pt-2 receipt-line' key={index} data-status={i.state}>
                            <b>{targetLabel(i.target)}</b>　<span>{labels[i.state]}</span>
                            <small>
                              尝试 {i.attempts} 次 · 已确认气泡 {i.confirmed}/{i.total || '—'}
                            </small>
                            {i.error && <p className='warn'>{i.error}</p>}
                            {i.state === 'waiting' && <small>下次执行 {time(i.nextAt)}</small>}
                            <div className='actions flex-wrap'>
                              {!r.notice && ['failed', 'unconfirmed'].includes(i.state) && (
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
                              <details>
                                <summary>执行明细</summary>
                                {i.history.map(h => (
                                  <p>
                                    {time(h.at)} · {labels[h.state]} {h.detail}
                                  </p>
                                ))}
                              </details>
                            )}
                          </div>
                        )
                    )}
                    <details className='task-meta'>
                      <summary>任务信息</summary>创建于 {time(r.createdAt)} · {r.app || '控制台'}
                      <small className='block'>任务编号 {r.requestId}</small>
                    </details>
                  </>
                )}
              </details>
            );
          })}
          {data && !single && (
            <Pagination
              start={heading}
              page={displayPage}
              pages={Math.ceil(data.total / 10)}
              onChange={n => {
                focusResults.current = true;
                setNotice('');
                report('');
                expand('');
                go(n);
              }}
            />
          )}
        </Card>
      )}
    </section>
  );
}
