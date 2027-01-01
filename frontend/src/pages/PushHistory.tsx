import { Loading } from '@/components/ui/skeleton';
import {List} from './Client';
import Social from './Social';
import { Dialog } from './shared';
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
  if (!r?.state) return '未收到回执，请查看推送记录';
  if (r.state === 'confirmed') return '平台已确认发送';
  if (r.state === 'pending') return '已加入推送队列，可在推送记录中查看进度';
  if (r.state === 'scheduled') return '已创建定时推送';
  return (labels[r.state] || r.state) + '，请查看推送记录';
}
export default function PushHistory({ back, destination }: { back: () => void; destination: string }) {
  const { sessionId, can } = useConsole();
  const submitted = useRef(false);
  const [creating, create] = useState(false);
  const [kind, changeKind] = useState(can('view.friends') ? 'friends' : 'groups');
  const ask = useConfirm();
  const heading = useRef<HTMLHeadingElement>(null);
  const focusResults = useRef(false);
  const manualRefresh = useRef(false);
  const review = useRef<{ abort: AbortController; version: string }>();
  const versionOf = (mail: PushMail) => JSON.stringify(mail.batches.map(b => [b.app,b.platform,b.botId,b.requestId,b.revision]));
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
          input: { grouped: true, offset: page * 10, limit: 10 }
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
          expand(previous => previous && !result.items.some(r=>JSON.stringify([r.app,r.platform,r.botId,r.requestId])===previous)?'':previous);
          if (result.items.some(t => ['pending', 'scheduled', 'sending'].includes(t.state))) timer = setTimeout(load, 3000);
        }
      } catch (e) {
        if (live) {
          review.current?.abort.abort();
          if (e instanceof AdminError && [401,403].includes(e.status)) {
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
    void load();
    return () => {
      review.current?.abort.abort();
      live = false;
      clearTimeout(timer);
    };
  }, [page, refresh, sessionId]);
  const actionsLocked = busy || page !== displayPage || loading || !!readError;
  async function change(r: PushMail, cancel: boolean, index?: number, hidden = 0) {
    if (actionsLocked || review.current) return;
    const abort = new AbortController();
    review.current = { abort, version: versionOf(r) };
    const item = index === undefined ? undefined : r.items[index];
    const risk = !cancel && item?.state === 'unconfirmed';
    const uncertain = r.items.filter(i => i.state === 'unconfirmed').length;
    const title = cancel
      ? item ? '取消此目标' : '取消剩余推送'
      : risk ? '确认可能重复发送' : item ? '单独重试' : '重试失败目标';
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
              (index === undefined
                ? '等待、失败和回执不明的目标将不再可重试。' + (uncertain ? '其中 ' + uncertain + ' 个目标可能已经送达。' : '')
                : '')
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
        if (index === undefined && !batch.items.some(x => cancel ? ['waiting', 'failed', 'unconfirmed'].includes(x.state) : x.state === 'failed')) continue;
        await admin(sessionId, 'push', '', {
          method: action,
          input: {
            platform: batch.platform, botId: batch.botId, app: batch.app,
            requestId: batch.requestId, revision: batch.revision,
            index: index === undefined ? undefined : index - start,
            acceptDuplicateRisk: risk, confirm: true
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
  const createControls = <>
        {(can('push.createPush') || can('push.manageRate')) && <Button onClick={()=>create(true)}>新建推送</Button>}
        {creating && <Dialog title="新建推送" close={() => {
          create(false);
          if (submitted.current) reload(n => n + 1);
          submitted.current = false;
        }}>
          <div className="actions">
            <Button variant="outline" aria-pressed={kind==='friends'} onClick={()=>changeKind('friends')}>指定好友</Button>
            <Button variant="outline" aria-pressed={kind==='groups'} onClick={()=>changeKind('groups')}>指定群聊</Button>
          </div>
          <Social mode={kind} pushPicker onSubmitPush={() => { submitted.current = true; }}/>
        </Dialog>}
  </>;
  if (!can('push.history')) return <Card>{createControls}</Card>;
  return (
    <Card className="client-push">
      <List title="推送记录" entries={[...(can('push.createPush')||can('push.manageRate')?[{
          title:'新建推送',icon:'Send' as const,hint:'选择收件人与发送内容',active:creating,run:()=>create(true)
        }]:[]),...(data?.items??[]).map(r=>{
        const id=JSON.stringify([r.app,r.platform,r.botId,r.requestId]);
        return {title:r.message?.map(summary).join(' · ')||r.types.join(' · ')||r.botId,icon:'History' as const,
          hint:labels[r.state]+' · '+time(r.scheduleAt||r.createdAt),active:opened===id,disabled:busy,
          run:()=>{select('');search('');expand(id);requestAnimationFrame(()=>document.querySelector('.client-push details[open]')?.scrollIntoView({block:'start'}))}};
      })]}/>
      <div className='row toolbar'>
        <h2 ref={heading} tabIndex={-1}>推送记录</h2>
        {createControls}
        <Button variant='outline' onClick={back}>
          返回{destination}
        </Button>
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
      <p>每次发送对应一条记录。平台确认表示适配器已接受消息。回执不明时请先核实发送结果。</p>
      {error && (
        <p role='alert' className='warn'>
          {error}
        </p>
      )}
      {loading && !data && <Loading>正在读取记录…</Loading>}
      {!readError && notice && <div role='status'>{notice}</div>}
      {readError && <p role='alert' className='warn'>读取失败。{data && '当前显示上次记录，重试和取消已暂停。'}请刷新记录。{readError}</p>}
      {!readError && data?.total === 0 && <p>暂无推送记录</p>}
      {data?.items.map(r => {
        const completed = r.items.filter(i => i.state === 'confirmed').length;
        const failed = r.items.filter(i => i.state === 'failed').length;
        const uncertain = r.items.filter(i => i.state === 'unconfirmed').length;
        const cancelled = r.items.filter(i => i.state === 'cancelled').length;
        const pending = r.items.length - completed - failed - uncertain - cancelled;
        const preview = r.message?.map(summary).join(' · ') || r.types.map(t => labels[t] || t).join(' + ');
        const key = JSON.stringify([r.app, r.platform, r.botId, r.requestId]);
        const visible = (item: PushRecord['items'][number]) =>
          (!filter || filter === item.state) && targetLabel(item.target).toLowerCase().includes(query.trim().toLowerCase());
        const matching = r.items.filter(visible);
        const hiddenFailures = failed - matching.filter(item => item.state === 'failed').length;
        const hiddenCancellations = r.items.filter(item => !visible(item) && ['waiting','failed','unconfirmed'].includes(item.state)).length;
        return (
          <details open={opened === key} onToggle={e => {
            if (e.currentTarget.open && opened !== key) {
              select('');
              search('');
              expand(key);
            } else if (!e.currentTarget.open && opened === key) expand('');
          }} key={key} className='my-3 rounded-lg border p-3 break-all'>
            <summary className='cursor-pointer'>
              <Badge variant={r.state === 'confirmed' ? 'success' : 'secondary'}>{labels[r.state]}</Badge> {r.platform} · {r.botId}　
              {time(r.scheduleAt || r.createdAt)}
              <strong className='block my-2'>{preview.slice(0, 90)}{preview.length > 90 ? '…' : ''}</strong>
              共 {r.items.length} 个目标 · 平台已确认 {completed} · 失败 {failed} · 回执不明 {uncertain} · 待完成 {pending} · 已取消 {cancelled}
            </summary>
            {opened === key && <>
            <div className="receipt-metrics">
              {([
                ['发送对象', r.items.length, 'total'],
                ['平台已确认', completed, 'confirmed'],
                ['失败', failed, 'failed'],
                ['回执不明', uncertain, 'unknown']
              ] as const).map(([label,total,state])=>
                <div key={state} data-state={total ? state : undefined}><small>{label}</small><b>{total}</b></div>)}
            </div>
            <p>
              {r.notice && (
                <span className='block'>
                  {r.notice.report ? '定时报表' : '同步通知'} · 请在对应的{r.notice.report ? '报表发送记录' : '通知记录'}
                  中查看主备账号和重试。
                </span>
              )}
              {r.audience && (
                <span className='block'>
                  {r.audience.kind === 'friends' ? '联系人' : '群聊'} · 共 {r.audience.batches} 批 ·{' '}
                  {r.audience.labels.join('，') || '全部已同步'}
                  {r.audience.excluded ? ' · 整体排除 ' + r.audience.excluded + ' 个' : ''}
                </span>
              )}
              创建于 {time(r.createdAt)} · {r.app || '控制台'} · {r.requestId}
            </p>
            <h3 className='mt-4'>消息内容</h3>
            {r.message ? <div className='my-2 rounded-lg bg-muted p-3'>
              <MessageClipboard readOnly blocks={r.message} />
              {splitBubbles(r.message).map((group,index)=><section key={index}>
                <div className="actions flex-wrap my-2"><small>气泡 {index+1}</small><BubbleActions group={group} index={index+1}/></div>
                {group.map((block, n) => <div key={n} className='whitespace-pre-wrap break-all'>
                {summary(block)}
                {(block.type === 'image' || block.type === 'canvas') && <div className='max-w-sm'><ImagePreview image={block} values={{}} /></div>}
                </div>)}
              </section>)}
              {r.message.some(b => b.type !== 'text') && <details><summary>完整消息配置</summary><pre className='whitespace-pre-wrap break-all'>{JSON.stringify(r.message, null, 2)}</pre></details>}
            </div> : <p>此记录仅保留消息类型，正文已清除。</p>}
            <h3 className='mt-4'>发送对象</h3>
            <div className='actions flex-wrap'>
              <input className='max-w-full' aria-label='搜索发送对象' placeholder='搜索 ID 或频道' value={query} onInput={e => search(e.currentTarget.value)} />
              <select aria-label='发送结果' value={filter} onChange={e => select(e.currentTarget.value)}>
                <option value=''>全部结果</option>
                {['confirmed','failed','unconfirmed','waiting','sending','cancelled'].map(state => <option key={state} value={state}>{labels[state]}</option>)}
              </select>
              {(query || filter) && (
                <Button variant='ghost' onClick={e => {
                  e.currentTarget.closest('details')?.querySelector<HTMLInputElement>('input[aria-label="搜索发送对象"]')?.focus();
                  search('');
                  select('');
                }}>重置对象筛选</Button>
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
              <p role='status'>匹配 {matching.length} / {r.items.length} 个目标。批量操作仍按整条记录执行。</p>
            )}
            {!matching.length && <p>没有匹配的发送对象</p>}
            {r.items.map((i, index) => visible(i) && (
              <div className='mt-3 border-t pt-2 receipt-line' key={index} data-status={i.state}>
                <b>{targetLabel(i.target)}</b>　<span>{labels[i.state]}</span>　尝试 {i.attempts} 次　已确认气泡 {i.confirmed}/{i.total || '—'}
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
            ))}
            </>}
          </details>
        );
      })}
      {data && (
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
  );
}
