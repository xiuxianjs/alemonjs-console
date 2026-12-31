import { Allowed } from './shared';
import { useEffect, useState } from 'preact/hooks';
import { admin } from '@/api/console';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Pagination } from '@/components/ui/pagination';
import { useConfirm } from '@/components/ui/alert-dialog';
import { useConsole } from './shared';
import type { PushRecord } from '../../../src/features/contacts/push';

function targetLabel(target: PushRecord['items'][number]['target']) {
  const kind = { direct: '频道私信', user: '用户', channel: '频道', group: '群聊' }[target.scope];
  return [kind, target.id, target.guildId && '所属 ' + target.guildId, target.topic && '话题 ' + target.topic].filter(Boolean).join(' · ');
}

const labels: Record<string, string> = {
  confirmed: '已确认',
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
export default function PushHistory({ back }: { back: () => void }) {
  const { sessionId } = useConsole();
  const ask = useConfirm();
  const [page, go] = useState(0),
    [refresh, reload] = useState(0);
  const [data, show] = useState<{ items: PushRecord[]; total: number }>(),
    [error, report] = useState(''),
    [busy, lock] = useState(false);
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const result = await admin<{ items: PushRecord[]; total: number }>(sessionId, 'push', '', {
          method: 'listPushes',
          input: { offset: page * 10, limit: 10 }
        });
        if (live) {
          show(result);
          if (result.items.some(t => ['pending', 'scheduled', 'sending'].includes(t.state))) timer = setTimeout(load, 3000);
        }
      } catch (e) {
        if (live) report(String(e));
      }
    }
    void load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [page, refresh, sessionId]);
  async function change(r: PushRecord, cancel: boolean, index?: number) {
    const item = index === undefined ? undefined : r.items[index];
    const risk = item?.state === 'unconfirmed';
    const uncertain = r.items.filter(i => i.state === 'unconfirmed').length;
    const title = cancel ? '取消剩余推送' : risk ? '确认可能重复发送' : '重试失败目标';
    if (
      !(await ask({
        title,
        description: [
          r.platform,
          r.botId,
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
            : '仅发送尚未确认的气泡。'
        ].join(' · '),
        action: cancel ? '确认取消' : '确认重试',
        destructive: true
      }))
    )
      return;
    lock(true);
    report('');
    try {
      await admin(sessionId, 'push', '', {
        method: cancel ? 'cancelPush' : 'retryPush',
        input: {
          platform: r.platform,
          botId: r.botId,
          app: r.app,
          requestId: r.requestId,
          revision: r.revision,
          index,
          acceptDuplicateRisk: risk,
          confirm: true
        }
      });
    } catch (e) {
      report(String(e));
    } finally {
      reload(x => x + 1);
      lock(false);
    }
  }
  return (
    <Card>
      <div className='row toolbar'>
        <h2>推送记录</h2>
        <Button variant='outline' onClick={back}>
          返回推送
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            report('');
            reload(x => x + 1);
          }}
        >
          刷新记录
        </Button>
      </div>
      <p>按目标记录平台回执。已确认表示适配器接受消息，不代表对方已读。回执不明时不会自动重发。</p>
      {error && (
        <p role='alert' className='warn'>
          {error}
        </p>
      )}
      {!data && !error && <p>正在读取记录…</p>}
      {data?.total === 0 && <p>暂无推送记录</p>}
      {data?.items.map(r => {
        const completed = r.items.filter(i => i.state === 'confirmed').length;
        const failed = r.items.filter(i => i.state === 'failed').length;
        return (
          <details key={JSON.stringify([r.app, r.platform, r.botId, r.requestId])} className='my-3 rounded-lg border p-3 break-all'>
            <summary className='cursor-pointer'>
              <Badge variant={r.state === 'confirmed' ? 'success' : 'secondary'}>{labels[r.state]}</Badge> {r.platform} · {r.botId}　
              {completed}/{r.items.length} 已确认　{r.types.map(t => labels[t] || t).join(' + ')}　{time(r.scheduleAt || r.createdAt)}
            </summary>
            <p>
              {r.notice && (
                <span className='block'>
                  {r.notice.report ? '定时报表' : '同步通知'} · 请在对应的{r.notice.report ? '报表发送记录' : '通知记录'}
                  中查看主备账号和重试。
                </span>
              )}
              {r.audience && (
                <span className='block'>
                  {r.audience.kind === 'friends' ? '联系人' : '群聊'} · 第 {r.audience.batch}/{r.audience.batches} 批 ·{' '}
                  {r.audience.labels.join('，') || '全部已同步'}
                  {r.audience.excluded ? ' · 整体排除 ' + r.audience.excluded + ' 个' : ''}
                </span>
              )}
              创建于 {time(r.createdAt)} · {r.app || '控制台'} · {r.requestId}
            </p>
            <div className='actions flex-wrap'>
              {!r.notice && failed > 0 && (
                <Allowed action='push.retryPush'>
                  <Button disabled={busy} onClick={() => change(r, false)}>
                    重试失败目标（{failed}）
                  </Button>
                </Allowed>
              )}
              {r.items.some(i => ['waiting', 'failed', 'unconfirmed'].includes(i.state)) && (
                <Allowed action='push.cancelPush'>
                  <Button variant='outline' disabled={busy} onClick={() => change(r, true)}>
                    取消剩余推送
                  </Button>
                </Allowed>
              )}
            </div>
            {r.items.map((i, index) => (
              <div className='mt-3 border-t pt-2' key={index}>
                <b>{targetLabel(i.target)}</b>　{labels[i.state]}　尝试 {i.attempts} 次　已确认气泡 {i.confirmed}/{i.total || '—'}
                {i.error && <p className='warn'>{i.error}</p>}
                {i.state === 'waiting' && <small>下次执行 {time(i.nextAt)}</small>}
                <div className='actions flex-wrap'>
                  {!r.notice && ['failed', 'unconfirmed'].includes(i.state) && (
                    <Allowed action='push.retryPush'>
                      <Button disabled={busy} variant='outline' onClick={() => change(r, false, index)}>
                        {i.state === 'unconfirmed' ? '核实后重试' : '单独重试'}
                      </Button>
                    </Allowed>
                  )}
                  {i.state === 'waiting' && (
                    <Allowed action='push.cancelPush'>
                      <Button variant='outline' disabled={busy} onClick={() => change(r, true, index)}>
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
          </details>
        );
      })}
      {data && (
        <Pagination
          page={page}
          pages={Math.ceil(data.total / 10)}
          onChange={n => {
            show(undefined);
            go(n);
          }}
        />
      )}
    </Card>
  );
}
