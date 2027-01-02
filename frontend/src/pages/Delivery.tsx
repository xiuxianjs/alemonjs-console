import { sendIntent } from './live-chat/sendIntent';
import { useTask } from './PushTask';
import { useState, useLayoutEffect, useRef, useEffect, useMemo } from 'preact/hooks';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { admin, AdminError, type ReplyBlock } from '@/api/console';
import { type Row, type Bot, type Snapshot } from '@/api/contacts';
import { useConsole } from './shared';
import { useConfirm } from '@/components/ui/alert-dialog';
import type { ContactLists } from '../../../src/features/contacts/audience';
import type { DirectoryPreview, DirectoryReceipt } from '../../../src/features/contacts/push';
import { AudienceDialog, RateDialog } from './PushAudience';
import { pushNotice } from './PushHistory';
import DirectMessage from './DirectMessage';
function blocked(row: Row) {
  return !!row.reach?.blockedReason;
}
export type ChatDraft = { library?:'template'|'history'; reuseText?:string; blocks: ReplyBlock[]; sent: () => void };
export function ReachStatus({ row, privateChat }: { row: Row; privateChat: boolean }) {
  if (row.server) return <small>请选择子频道</small>;
  const info = row.reach;
  if (info?.relation === 'removed') return <small className="text-destructive">{privateChat ? '已解除好友关系' : '机器人已离群'}</small>;
  if (info?.blockedReason) return <small className="text-destructive">{info.blockedReason}</small>;

  if (info?.relation === 'unknown' && info.source === 'sync') return <small>名单待核实</small>;
  if (info?.lastPush?.state === 'unconfirmed' && (!info.permissionAt || info.permissionAt < info.lastPush.at))
    return <small>上次发送未确认</small>;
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
  changeKind?: (kind:'friends'|'groups') => void;
  startNew?: number;
  onOpen?: () => void;
  onSubmitPush?: (id:string) => void;
};
export function useDelivery({ inline, changeKind, startNew, onOpen, bot, kind, data, pageRows, query, busy, wait, message, notify, onSubmitPush }: Delivery) {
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
    modal(undefined);
  }, [bot?.key, kind, sessionId, startNew]);
  // The address book can browse either directory without changing the active letter.
  useLayoutEffect(() => {
    edit(undefined);
    setBatch(undefined);
    setAudience(undefined);
  }, [bot?.key, inline ? undefined : kind, sessionId, startNew]);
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
    confirmAddress();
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
    confirmAddress();
    onOpen?.();
    edit(rows[0]);
  }

  const rate = bot && (can('push.createPush') || can('push.manageRate')) && (
    <Button variant='outline' disabled={busy} onClick={() => modal('rate')}>推送频率</Button>
  );
  const eligible = pageRows.filter(row => !row.server && !blocked(row));
  const selectedIds = new Set(selected.map(row => row.id));
  const outsidePage = selected.length - pageRows.filter(row => selectedIds.has(row.id)).length;
  const pickPage = (
          <Button
            variant='outline'
            data-keep-menu="true" disabled={busy || eligible.every(row => selectedIds.has(row.id))}
            onClick={() => {
              const combined = [...new Map([...selected, ...eligible].map(x => [x.id, x])).values()];
              if (combined.length > 100) return notify('已选目标将超过 100 个，请缩小搜索范围或分批选择');
              notify('');
              choose(combined);
            }}
          >
            选择匹配项
          </Button>
  );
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
          {!inline && pickPage}
          {!inline && (selected.length > 0 || !recent) && <>
          <span role='status' className='text-sm text-muted-foreground'>
            {selected.length > 0 && `已选 ${selected.length} 个，筛选范围外 ${outsidePage} 个`}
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
      {!inline && (!selectRows || !data) && rate}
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
  function addIds() {
    if (!canSend || busy || !ids.length || ids.length > 100) return;
    const directory = new Map((selectRows ? data?.items : [])?.map(row => [row.id, row]));
    const next = new Map(selected.map(row => [row.id, row]));
    for (const id of ids) {
      if (next.has(id)) continue;
      const row = directory.get(id);
      if (row && !canTarget(row)) return notify(id + ' 暂不可发送，本次未加入');
      next.set(id, row ?? {id, name: id, note: ''});
    }
    if (next.size > 100) return notify('手动加入后每批最多 100 个收件人');
    notify(next.size === selected.length ? '已在收件人名单中' : '');
    if (next.size !== selected.length) {
      setWhole(false);
      choose([...next.values()]);
    }
    typeId('');
  }
  const idEntry = canSend && <div className="recipient-id">
    <Textarea rows={1} spellcheck={false} aria-label={hint} placeholder={'输入' + hint}
      title="多个收件人用逗号或换行分隔" value={manual} maxLength={25700} disabled={busy}
      onInput={e => typeId(e.currentTarget.value)}
      onKeyDown={e => {
        if (e.key !== 'Enter' || e.isComposing || e.shiftKey) return;
        e.preventDefault();
        addIds();
      }} />
    <Button type="button" disabled={busy || !ids.length || ids.length > 100} onClick={addIds}>加入</Button>
  </div>;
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
    if (busy || (!selectedIds.has(row.id) && !canTarget(row))) return;
    setWhole(false);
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
  const [picking, pick] = useState(false);
  const [book, setBook] = useState<ContactLists>();
  const [bookError, setBookError] = useState(false);
  const [reloadBook, refetch] = useState(0);
  useEffect(() => {
    if (!picking || !selectRows || !bot) return;
    let active = true;
    setBook(undefined);
    setBookError(false);
    admin<ContactLists>(sessionId, 'push', '', {
      method:'listContactLists', input:{platform:bot.Platform,botId:String(bot.BotId),kind}
    }).then(value => { if(active) setBook(value); }, () => { if(active) setBookError(true); });
    return () => { active = false; };
  }, [sessionId, picking, selectRows, bot?.key, kind, reloadBook]);
  const folders = useMemo(() => {
    if (!picking || !selectRows) return [];
    const rows = (data?.items ?? []).filter(row => !row.server && !blocked(row));
    const byId = new Map(rows.map(row => [row.id,row]));
    const groups = (book?.lists ?? []).filter(g => g.type === 'group');
    const grouped = new Set(groups.flatMap(g => g.members));
    const entries = groups.map(g => ({
      id:g.id, name:g.name, rows:g.members.map(id => byId.get(id)).filter((row):row is Row => !!row)
    }));
    if (groups.length) entries.push({id:'',name:'未分组',rows:rows.filter(row => !grouped.has(row.id))});
    return [{id:'*',name:'全部'+allLabel,rows},...entries];
  },[data,book,allLabel,picking,selectRows]);
  const [whole, setWhole] = useState(false);
  useLayoutEffect(() => setWhole(false), [kind, data, picking]);
  function toggleFolder(folder: typeof folders[number]) {
    const ids = new Set(folder.rows.map(row => row.id));
    const remove = folder.rows.every(row => selectedIds.has(row.id));
    const next = remove ? selected.filter(row => !ids.has(row.id))
      : [...new Map([...selected,...folder.rows].map(row => [row.id,row])).values()];
    if (!canSendAll && next.length > 100) return notify('每批最多选择 100 个收件人');
    setWhole(!remove && folder.id === '*');
    choose(next);
    notify('');
  }
  async function confirmRecipients() {
    if (!bot || busy || !selected.length) return;
    if (!canSendAll || (!whole && selected.length <= 100)) return begin(selected);
    const directoryIds = new Set(folders[0].rows.map(row => row.id));
    if (selected.some(row => !directoryIds.has(row.id))) return notify('含手动输入的 ID 时，每批最多 100 个收件人');
    const groupIds = folders.slice(1).filter(f => f.id && f.rows.length && f.rows.every(row => selectedIds.has(row.id))).map(f => f.id);
    const allRows = folders[0].rows;
    const inGroups = new Set(folders.filter(f => groupIds.includes(f.id)).flatMap(f => f.rows.map(row => row.id)));
    const covered = groupIds.length && selected.every(row => inGroups.has(row.id));
    const excludeIds = covered ? [] : allRows.filter(row => !selectedIds.has(row.id)).map(row => row.id);
    wait(true);
    try {
      const preview = await admin<DirectoryPreview>(sessionId,'push','',{
        method:'previewDirectoryPush',
        input:{platform:bot.Platform,botId:String(bot.BotId),kind,groupIds:covered ? groupIds : [],excludeIds}
      });
      if (preview.count !== selected.length || preview.items.some(row => !selectedIds.has(row.id))) {
        notify('名单发生变化，请刷新后重新选择收件人');
        return;
      }
      accept(preview);
    } catch (e) { notify(String(e)); }
    finally { wait(false); }
  }
  const folderChoices = <>
    {folders.map(folder => {
      const checked = folder.rows.length > 0 && folder.rows.every(row => selectedIds.has(row.id));
      return <label key={folder.id} className="recipient-folder">
        <input type="checkbox" aria-label={'选择分组 '+folder.name} checked={checked}
          disabled={busy || !folder.rows.length} onChange={()=>toggleFolder(folder)} />
        <span>{folder.name}</span><small>{folder.rows.length}</small>
      </label>;
    })}
    {bookError && <Button variant="ghost" onClick={() => refetch(n=>n+1)}>重新读取分组</Button>}
  </>;
  const previousKind = useRef<'friends'|'groups'>('friends');
  const writing = !!bot && (!!target || (inline && can('push.createPush')));
  const [generation, reset] = useState(0);
  const [addressRevision, reviseAddress] = useState(0);
  function chooseRecipients() {
    previousKind.current = privateChat ? 'friends' : 'groups';
    typeId('');
    const current = new Map((selectRows ? data?.items : [])?.map(row => [row.id,row]));
    const rows = batch ?? (target ? [target] : []);
    choose(audience ? [] : rows.map(row => current.get(row.id) ?? row)
      .filter(row => !selectRows || canTarget(row)));
    pick(true);
    notify('');
  }
  useLayoutEffect(()=>{
    if(!initial || restored.current || !bot || bot.key!==initial.bot || initial.kind!==kind || !canSend || !initial.recipients.length)return;
    if(initial.audience && !canSendAll)return;
    const rows=initial.recipients.map(x=>({...x,note:''}));
    restored.current=true;
    if(initial.audience)accept(initial.audience);
    else begin(rows);
  },[bot?.key,kind,initial,canSend]);
  const dialogs = (
    <>
      {writing && bot && (
        <DirectMessage key={bot.key + ':' + generation} inline={inline}
          draft={generation === 0 ? initial?.content : undefined}
          addressRevision={addressRevision}
          rateControl={inline ? rate : undefined}
          adjustTargets={inline ? chooseRecipients : undefined}
          persist={inline && task ? content=>task.save({bot:bot.key,kind,content,audience,recipients:(batch ?? (target ? [target] : [])).map(({id,name})=>({id,name}))}) : undefined}
          chatLibrary={recent ? composer?.draft?.library : undefined} initialPaste={recent && composer?.paste} reuseText={recent ? composer?.draft?.reuseText : undefined} initialBlocks={recent ? composer?.draft?.blocks : undefined}
          bot={bot}
          target={target}
          members={target && (picking ? previousKind.current : kind) === 'groups' && !audience && !batch && can('view.groups') && bot.features.includes('members') &&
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
          privateChat={picking ? previousKind.current === 'friends' : privateChat}
          busy={picking ? false : busy}
          message={picking ? '' : denied || message}
          denied={!!denied}
          close={() => {
            if (!busy) {
              deny('');
              startComposer(undefined);
              edit(undefined);
              if (inline) {
                reset(n => n + 1);
              }
              notify('');
            }
          }}
          send={async (blocks, route) => {
            if (!target || picking || denied || busy) return;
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
              const chat = recent && !inline && composer?.draft && !route?.scheduleAt && !route?.plan;
              const intent = chat ? await sendIntent(sessionId, [bot.key, target.id, privateChat, route?.guildId, route?.topic, route?.directSession, route?.channel], blocks) : undefined;
              const r = await admin<{ state: string }>(sessionId, 'social', '', {
                op: privateChat ? 'sendUser' : 'sendGroup',
                bot: bot.key,
                [privateChat ? 'user' : 'group']: target.id,
                confirm: true,
                blocks,
                ...route,
                ...(intent ? { source: 'chat', requestId: intent.requestId } : {})
              });
              intent?.resolved();
              onSubmitPush?.(String(intent?.requestId ?? route?.requestId));
              if (inline && ['confirmed','pending','scheduled'].includes(r.state)) {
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
    setWhole(false);
    choose([]);
    typeId('');
  }
  function confirmAddress() {
    if (inline && picking) reviseAddress(n => n + 1);
    pick(false);
  }
  return { picking, cancelPicker: () => {
    if (kind !== previousKind.current) changeKind?.(previousKind.current);
    choose([]);
    pick(false);
    notify('');
  }, rate, toggleTarget, canTarget, selectedIds, pickPage, outsidePage,
    confirmRecipients, folderChoices, idEntry, tooManyIds: ids.length > 100, editing: !!writing, warnings, actions, canSend, toolbar, dialogs, checkbox, singleAction, reviewIds: selectRows ? reviewIds : undefined, sendRecent, manual, selected, clearSelection, clearManual: () => typeId('') };
}
