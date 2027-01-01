import { useTask } from './PushTask';
import { useState, useLayoutEffect, useRef } from 'preact/hooks';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { admin, AdminError, type ReplyBlock } from '@/api/console';
import { type Row, type Bot, type Snapshot } from '@/api/contacts';
import { useDraft } from './drafts';
import { useConsole } from './shared';
import { useConfirm } from '@/components/ui/alert-dialog';
import type { DirectoryPreview, DirectoryReceipt } from '../../../src/features/contacts/push';
import { AudienceDialog, RateDialog } from './PushAudience';
import { pushNotice } from './PushHistory';
import DirectMessage from './DirectMessage';
function blocked(row: Row) {
  return !!row.reach?.blockedReason;
}
export type ChatDraft = { reuseText?:string; blocks: ReplyBlock[]; sent: () => void };
export function ReachStatus({ row, privateChat }: { row: Row; privateChat: boolean }) {
  if (row.server) return <small>请选择子频道</small>;
  const info = row.reach;
  if (info?.blockedReason) return <small className="text-destructive">{info.blockedReason}</small>;
  if (info?.relation === 'removed') return <small>{privateChat ? '已删除' : '已退群'}</small>;
  return <small>主动消息 · {info?.proactive === 'yes' ? '允许' : info?.proactive === 'no' ? '禁止' : '未知'}</small>;
}
export function ReachInfo({ row, privateChat }: { row: Row; privateChat: boolean }) {
  const info = row.reach;
  if (row.server) return <small>频道服务器 · 请指定子频道</small>;
  const removed = info?.relation === 'removed';
  const state = removed ? '不可发送' : info?.proactive === 'yes' ? '允许' : info?.proactive === 'no' ? '禁止' : '未知';
  const relation = removed ? (privateChat ? '已删除' : '已退群') : info?.relation === 'active' ? '关系正常' : '关系待确认';
  const source = info ? { event: '事件', sync: '平台同步', manual: '人工添加', import: '导入', history: '历史记录' }[info.source] : '本地名单';
  return (
    <>
      <small>
        <strong className={blocked(row) ? 'text-destructive' : ''}>主动消息 · {state}</strong>　{relation} · {source}
        {info?.permissionAt ? ' · 权限更新 ' + new Date(info.permissionAt).toLocaleString() : ''}
      </small>
      {info && (
        <small>
          {info.firstSeen ? '首次记录 ' + new Date(info.firstSeen).toLocaleDateString() + ' · ' : ''}互动 {info.interactions} 次
          {info.lastInteraction ? ' · 最近 ' + new Date(info.lastInteraction).toLocaleString() : ''}
        </small>
      )}
      {info?.lastPush && (
        <small>
          上次推送 · {{ confirmed: '已确认', failed: '失败', unconfirmed: '未确认' }[info.lastPush.state]} · {new Date(info.lastPush.at).toLocaleString()}{' '}
          {info.lastPush.detail}
        </small>
      )}
    </>
  );
}

type Delivery = {
  bot?: Bot;
  kind: string;
  data?: Snapshot;
  pageRows: Row[];
  query: string;
  busy: boolean;
  wait: (value: boolean) => void;
  message: string;
  notify: (value: string) => void;
  inline?: boolean;
  startNew?: number;
  onOpen?: () => void;
  onSubmitPush?: (id:string) => void;
};
export function useDelivery({ inline, startNew, onOpen, bot, kind, data, pageRows, query, busy, wait, message, notify, onSubmitPush }: Delivery) {
  const task = useTask();
  const initial = inline ? task?.initial : undefined;
  const restored = useRef(false);
  const recent = kind === 'recent';

  const { sessionId, can } = useConsole();
  const [composer, startComposer] = useState<{paste:boolean; draft?:ChatDraft}>();
  const [target, edit] = useState<Row>();
  const [denied, deny] = useState('');
  const [manual, typeId] = useState('');
  const [selected, choose] = useState<Row[]>([]),
    [batch, setBatch] = useState<Row[]>();
  const ask = useConfirm();
  const [dialog, modal] = useState<'rate' | 'lists'>();
  const [audience, setAudience] = useState<DirectoryPreview>();
  const [direct, setDirect] = useState(false);

  useLayoutEffect(() => {
    choose([]);
    typeId('');
    deny('');
    edit(undefined);
    setBatch(undefined);
    setAudience(undefined);
    modal(undefined);
  }, [bot?.key, kind, sessionId, startNew]);
  useLayoutEffect(() => {
    choose([]);
  }, [data]);
  const offline = !bot || bot.routingBlocked || !['ready', 'observed'].includes(bot.state);
  const privateChat = recent ? target?.scope === 'user' : kind === 'friends';
  const label = ['wechat-official', 'line'].includes(bot?.Platform || '')
    ? '关注者'
    : ['slack', 'mattermost', 'zulip'].includes(bot?.Platform || '')
      ? '工作区成员'
      : '好友';
  const hint = privateChat
    ? '用户 ID'
    : bot?.Platform === 'qq-bot'
      ? '普通群 OpenID'
      : ['discord', 'kook', 'heybox'].includes(bot?.Platform || '')
        ? '文字频道 ID'
        : bot?.Platform === 'zulip'
          ? '订阅流名称'
          : '群聊或会话 ID';
  const canSend = can('push.createPush') && !recent && !offline && bot?.features.includes(privateChat ? 'sendUser' : 'sendGroup');
  const selectRows = canSend && can('view.' + kind) && (privateChat || !['discord', 'kook', 'heybox'].includes(bot?.Platform || ''));
  const ids = [
    ...new Set(
      manual
        .split(/[，,\n]/)
        .map(s => s.trim())
        .filter(Boolean)
    )
  ];
  const allLabel = privateChat ? label : '群聊';
  const canSendAll = selectRows && can('push.createDirectoryPush') && can('view.' + kind);
  const filtered = audience && (audience.labels.length || audience.excluded);
  const scopeLabel = audience
    ? [
        ...audience.labels,
        audience.filter.tagIds.length > 1 ? (audience.filter.tagMode === 'all' ? '全部标签' : '任一标签') : '',
        audience.excluded ? '已排除 ' + audience.excluded + ' 个' : ''
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  function accept(preview: DirectoryPreview) {
    const rows = preview.items.map(x => ({ ...x, note: '' }));
    setDirect(true);
    setBatch(rows);
    setAudience(preview);
    onOpen?.();
    edit(rows[0]);
    modal(undefined);
    notify('');
  }
  async function all() {
    if (!bot || busy || !canSendAll) return;
    wait(true);
    notify('');
    try {
      const preview = await admin<DirectoryPreview>(sessionId, 'push', '', {
        method: 'previewDirectoryPush',
        input: { platform: bot.Platform, botId: String(bot.BotId), kind }
      });
      accept(preview);
    } catch (e) {
      notify(String(e));
    } finally {
      wait(false);
    }
  }
  function begin(rows: Row[]) {
    setAudience(undefined);
    if (!rows.length || rows.length > 100) return notify('请选择 1 至 100 个目标');
    notify('');
    deny('');
    setDirect(true);
    setBatch(rows.length > 1 ? rows : undefined);
    onOpen?.();
    edit(rows[0]);
  }

  const rate = bot && (can('push.createPush') || can('push.manageRate')) && (
    <Button variant='outline' disabled={busy} onClick={() => modal('rate')}>推送频率</Button>
  );
  const eligible = pageRows.filter(row => !row.server && !blocked(row));
  const selectedIds = new Set(selected.map(row => row.id));
  const outsidePage = selected.length - pageRows.filter(row => selectedIds.has(row.id)).length;
  const actions = (<>
      {selectRows && data && (!recent || data.items.length > 0) && (
        <div className={recent ? 'actions flex-wrap mt-3' : 'book-send-actions'}>
          {rate}
          {canSendAll && (privateChat || bot?.Platform !== 'qq-bot' || !!data.stats?.total) && (
            <Button variant='outline' disabled={busy} onClick={() => modal('lists')}>
              定向推送
            </Button>
          )}
          {canSendAll && (privateChat || bot?.Platform !== 'qq-bot' || !!data.stats?.total) && (
            <Button variant='outline' disabled={busy || !data.items.length || !!query.trim()} onClick={all}>
              {data.partial ? '推送给本地' : '推送给全部'}
              {!privateChat && bot?.Platform === 'qq-bot' ? '普通群' : allLabel + '（' + data.items.length + '）'}
            </Button>
          )}
          {canSendAll && !!query.trim() && <small>清空搜索后可选择全部{allLabel}</small>}
          <Button
            variant='outline'
            data-keep-menu="true" disabled={busy || eligible.every(row => selectedIds.has(row.id))}
            onClick={() => {
              const combined = [...new Map([...selected, ...eligible].map(x => [x.id, x])).values()];
              if (combined.length > 100) return notify('选择本页后会超过 100 个目标，请逐个勾选或分批推送');
              notify('');
              choose(combined);
            }}
          >
            选择本页
          </Button>
          {(selected.length > 0 || !recent) && <>
          <span role='status' className='text-sm text-muted-foreground'>
            {selected.length > 0 && `已选 ${selected.length} 个，当前页外 ${outsidePage} 个`}
          </span>
          <Button variant='outline' data-keep-menu="true" disabled={busy || !selected.length} onClick={() => choose([])}>
            清空选择
          </Button>
          <Button disabled={busy || !selected.length} onClick={() => begin(selected)}>
            批量推送（{selected.length}）
          </Button>
          </>}
        </div>
      )}
  </>);
  const warnings = (<>
      {bot?.routingBlocked && <p role='alert'>多个连接无法明确定位此机器人。仅显示本地记录，已暂停该账号的同步和发送。</p>}
      {bot && !bot.routingBlocked && !recent && !bot.features.includes(kind) && (
        <p>平台不提供完整列表，当前显示已记录的联系人。{canSend ? '可导入人工名单或指定目标。' : ''}</p>
      )}
  </>);
  const toolbar = (
    <>
      {(inline || !selectRows || !data) && rate}
      {canSend && (
        <div className='row toolbar mt-4'>
          <Textarea
            rows={3}
            className='min-w-0 flex-auto basis-56'
            spellcheck={false}
            placeholder={hint + '，每行一个或用逗号分隔'}
            aria-label={hint}
            disabled={busy}
            value={manual}
            maxLength={25700}
            onInput={e => typeId(e.currentTarget.value)}
          />
          <Button
            disabled={busy || !ids.length || ids.length > 100}
            onClick={() => {
              begin(ids.map(id => ({ id, name: hint, note: '' })));
            }}
          >
            {ids.length > 1 ? '按 ID 批量发送（' + ids.length + '）' : '按 ID 发送'}
          </Button>
        </div>
      )}
      {recent && warnings}
      {ids.length > 100 && <p role='alert'>每批最多 100 个目标</p>}
      {recent && actions}
    </>
  );
  const canTarget = (row: Row) => selectRows && !blocked(row) && !row.server;
  function reviewIds(ids: string[]) {
    if (busy || !data || !ids.length || ids.length > 100) return false;
    const current = new Map(data.items.map(row => [row.id, row]));
    const targets: Row[] = [];
    for (const id of ids) {
      const row = current.get(id);
      if (!row || !canTarget(row)) return false;
      targets.push(row);
    }
    choose(targets);
    return true;
  }
  const singleAction = (row: Row) => canTarget(row) && (
    <Button variant="outline" disabled={busy} onClick={() => begin([row])}>
      单独推送
    </Button>
  );
  const toggleTarget = (row:Row) => {
    if (busy || !canTarget(row)) return;
    if (selectedIds.has(row.id)) choose(selected.filter(x => x.id !== row.id));
    else if (selected.length < 100) choose([...selected, row]);
    else notify('每批最多 100 个目标');
  };
  const checkbox = (row: Row) => (
    <>
      {canTarget(row) && (
        <label className='inline-flex size-9 shrink-0 cursor-pointer items-center justify-center'>
          <input
            type='checkbox'
            aria-label={'选择 ' + row.name}
            checked={selectedIds.has(row.id)}
            disabled={busy || (selected.length >= 100 && !selectedIds.has(row.id))}
            onChange={() => toggleTarget(row)}
          />
        </label>
      )}
    </>
  );
  const drafts = useRef(new Map<string, import('./DirectMessage').PushDraft>());
  const carried=useRef<import('./DirectMessage').PushDraft | undefined>(initial && !initial.recipients.length ? initial.content : undefined);
  const [generation, reset] = useState(0);
  const draftKey = inline && target ? JSON.stringify([sessionId, bot?.key, kind, audience ? 'directory' : (batch ?? [target]).map(x=>x.id)]) : '';
  useDraft(!!inline && ((!target && !!carried.current) || [...drafts.current].some(([id,d])=>id !== draftKey && (!!d.blocks.length || !!d.when))));
  useLayoutEffect(()=>{
    if(!initial || restored.current || !bot || bot.key!==initial.bot || initial.kind!==kind || !canSend || !initial.recipients.length)return;
    if(initial.audience && !canSendAll)return;
    const rows=initial.recipients.map(x=>({...x,note:''}));
    const id=JSON.stringify([sessionId,bot.key,kind,initial.audience?'directory':rows.map(x=>x.id)]);
    drafts.current.set(id,initial.content);
    restored.current=true;
    if(initial.audience)accept(initial.audience);
    else begin(rows);
  },[bot?.key,kind,initial,canSend]);
  useLayoutEffect(()=>{
    if (draftKey && carried.current) {
      drafts.current.set(draftKey,carried.current);
      carried.current=undefined;
    }
  },[draftKey]);
  const dialogs = (
    <>
      {target && bot && (
        <DirectMessage key={draftKey + ':' + generation} inline={inline} draft={carried.current ?? drafts.current.get(draftKey)}
          adjustTargets={inline ? value=>{
            carried.current={...value, requestId:Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),extra:'',channel:''};
            drafts.current.delete(draftKey);
            edit(undefined);setAudience(undefined);setBatch(undefined);notify('已保留正文和发送计划，请重新选择对象');
          }:undefined}
          persist={inline && task ? content=>task.save({bot:bot.key,kind,content,audience,recipients:(batch??[target]).map(({id,name})=>({id,name}))}) : undefined}
          saveDraft={inline ? value => drafts.current.set(draftKey,value) : undefined} initialPaste={recent && composer?.paste} reuseText={recent ? composer?.draft?.reuseText : undefined} initialBlocks={recent ? composer?.draft?.blocks : undefined}
          bot={bot}
          target={target}
          members={kind === 'groups' && !audience && !batch && can('view.groups') && bot.features.includes('members') &&
            (!target.destination || target.destination.scope === 'group')
              ? () => admin<Awaited<ReturnType<import('./Markdown').MemberSource>>>(sessionId, 'social', '', {
                  op: 'members', bot: bot.key, group: target.id
                })
              : undefined}
          batch={batch}
          audience={
            audience ? { adjust: () => modal('lists'), scopeLabel, label: allLabel, partial: audience.partial, updatedAt: audience.updatedAt } : undefined
          }
          direct={direct}
          privateChat={privateChat}
          busy={busy}
          message={denied || message}
          denied={!!denied}
          close={() => {
            if (!busy) {
              deny('');
              startComposer(undefined);
              drafts.current.delete(draftKey);
              edit(undefined);
              notify('');
            }
          }}
          send={async (blocks, route) => {
            if (denied || busy) return;
            wait(true);
            notify('');
            try {
              const plan = route?.plan as {days:number;times:number;name:string} | undefined;
              if(plan?.days && !await ask({title:'确认周期计划',description:
                (plan.name||'周期推送')+' · '+(batch?.length??1)+' 个目标，每 '+plan.days*24+' 小时发送一次，共 '+plan.times+' 次，合计 '+(batch?.length??1)*plan.times+' 次投递。名单固定，关闭网页后仍会执行。',
                action:'创建周期计划',destructive:true}))return;
              if (audience) {
                const count = audience.count;
                if (
                  !(await ask({
                    title: filtered ? '确认定向推送' : '确认全量推送',
                    description:
                      bot.Platform +
                      ' · ' +
                      bot.BotId +
                      ' 将向 ' +
                      count +
                      ' 个本地' +
                      allLabel +
                      '发送，分 ' +
                      Math.ceil(count / 100) +
                      ' 批。' +
                      (scopeLabel ? scopeLabel + '。' : '') +
                      (audience.partial ? '本地名单可能含历史或人工条目。' : '') +
                      (route?.scheduleAt ? '定时任务使用当前名单。' : '提交后开始排队。'),
                    action: '确认推送',
                    destructive: true
                  }))
                )
                  return;
                const receipt = await admin<DirectoryReceipt>(sessionId, 'push', '', {
                  method: 'createDirectoryPush',
                  input: {
                    platform: bot.Platform,
                    botId: String(bot.BotId),
                    kind,
                    count,
                    ...audience.filter,
                    snapshot: audience.snapshot,
                    blocks,
                    confirm: true,
                    requestId: route?.requestId,
                    plan,
                    scheduleAt: route?.scheduleAt,
                    maxRetries: route?.maxRetries,
                    topic: route?.topic
                  }
                });
                drafts.current.delete(draftKey);
                onSubmitPush?.(receipt.requestId);
                edit(undefined);
                setAudience(undefined);
                setBatch(undefined);
                choose([]);
                notify(
                  (receipt.duplicate ? '任务已存在' : route?.scheduleAt ? '已创建定时推送' : '已加入推送队列') +
                    ' · ' +
                    count +
                    ' 个目标 · ' +
                    receipt.batchIds.length +
                    ' 批'
                );
                return;
              }
              const r = await admin<{ state: string }>(sessionId, 'social', '', {
                op: privateChat ? 'sendUser' : 'sendGroup',
                bot: bot.key,
                [privateChat ? 'user' : 'group']: target.id,
                confirm: true,
                blocks,
                ...route
              });
              onSubmitPush?.(String(route?.requestId));
              if (inline && ['confirmed','pending','scheduled'].includes(r.state)) {
                drafts.current.delete(draftKey);
                reset(n=>n+1);
              }
              if (!inline || batch || route?.scheduleAt) edit(undefined);
              if (recent && composer) {
                if (['confirmed','pending','scheduled'].includes(r.state)) composer.draft?.sent();
                startComposer(undefined);
              }
              if (batch || selected.some(x => x.id === target.id)) choose([]);
              notify(pushNotice(r) + ' · ' + (batch ? batch.length + ' 个目标' : target.name));
            } catch (e) {
              const reason = e instanceof Error ? e.message : String(e);
              if (e instanceof AdminError && (e.status === 401 || e.status === 403)) {
                const help = e.status === 401 ? '登录已过期，请重新登录' : '当前账号无权提交，请联系管理员核对推送权限';
                deny(help + '。已保留草稿，可先复制消息。若之前提交过，请核对推送记录。');
                return;
              }
              if (audience && e instanceof AdminError && e.status === 409 && reason.includes('名单已变化')) {
                notify('名单已变化，本次未提交。已保留草稿，请点击「调整范围与排除」重新核对名单。');
                return;
              }
              notify('提交结果待核实，已保留草稿。请先查看推送记录，避免重复发送。' + reason);
            } finally {
              wait(false);
            }
          }}
        />
      )}
      {bot && dialog === 'rate' && <RateDialog account={{ platform: bot.Platform, botId: String(bot.BotId) }} close={() => modal(undefined)} />}
      {bot && dialog === 'lists' && (
        <AudienceDialog
          account={{ platform: bot.Platform, botId: String(bot.BotId) }}
          kind={kind}
          selected={selected.map(r => r.id)}
          initial={target ? audience?.filter : undefined}
          close={() => modal(undefined)}
          apply={accept}
        />
      )}
    </>
  );
  function sendRecent(row: Row, paste = false, draft?:ChatDraft) {
    startComposer({paste,draft});
    notify('');
    setDirect(true);
    setBatch(undefined);
    setAudience(undefined);
    edit(row);
  }
  function clearSelection() {
    choose([]);
    typeId('');
  }
  return { rate, toggleTarget, canTarget, activeId: !batch && target?.id, openTarget: (row:Row) => {
    if (canTarget(row) && !busy) begin([row]);
  }, editing: !!target && !!bot, warnings, actions, canSend, toolbar, dialogs, checkbox, singleAction, reviewIds: selectRows ? reviewIds : undefined, sendRecent, manual, selected, clearSelection, clearManual: () => typeId('') };
}
