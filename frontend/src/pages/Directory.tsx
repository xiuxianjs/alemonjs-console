import { Avatar } from '@/components/ui/avatar';
import SyncPolicyButton from './ContactSyncPolicy';
import { useState, useEffect } from 'preact/hooks';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { SearchInput } from '@/components/ui/input-group';
import { Pagination } from '@/components/ui/pagination';
import { Item, ItemContent, ItemActions } from '@/components/ui/item';
import { Empty } from '@/components/ui/empty';
import { admin } from '@/api/console';
import { contacts, type Row, type Bot, type Snapshot } from '@/api/contacts';
import { useConsole } from './shared';
import { useConfirm } from '@/components/ui/alert-dialog';
import type { DirectoryPreview, DirectoryReceipt } from '../../../src/features/contacts/push';
import ContactProfileEditor, { ContactDifferences } from './ContactProfileEditor';
import type { ContactProfileQuery } from '../../../src/features/contacts/profile';
import ContactTransfer from './ContactTransfer';
import { ContactImport } from './ContactImport';
import { AudienceDialog, RateDialog } from './PushAudience';
import PushHistory, { pushNotice } from './PushHistory';
import DirectMessage from './DirectMessage';

function blocked(row:Row){
  return !!row.reach?.blockedReason;
}
function ReachInfo({row,privateChat}:{row:Row;privateChat:boolean}){
  const info=row.reach;
  if(row.server)return <small>频道服务器 · 请指定子频道</small>;
  const removed=info?.relation==='removed';
  const state=removed?'不可发送':info?.proactive==='yes'?'允许':info?.proactive==='no'?'禁止':'未知';
  const relation=removed?(privateChat?'已删除':'已退群'):info?.relation==='active'?'关系正常':'关系待确认';
  const source=info?{event:'事件',sync:'平台同步',manual:'人工添加',import:'导入',history:'历史记录'}[info.source]:'本地名单';
  return <>
    <small><strong className={blocked(row)?'text-destructive':''}>主动消息 · {state}</strong>　{relation} · {source}{info?.permissionAt?' · 权限更新 '+new Date(info.permissionAt).toLocaleString():''}</small>
    {info&&<small>{info.firstSeen?'首次记录 '+new Date(info.firstSeen).toLocaleDateString()+' · ':''}互动 {info.interactions} 次{info.lastInteraction?' · 最近 '+new Date(info.lastInteraction).toLocaleString():''}</small>}
    {info?.lastPush&&<small>上次推送 · {{confirmed:'已确认',failed:'失败',unconfirmed:'未确认'}[info.lastPush.state]} · {new Date(info.lastPush.at).toLocaleString()} {info.lastPush.detail}</small>}
  </>
}
export default function Directory({ recent }: { recent: boolean }) {
  const { sessionId, can } = useConsole();
  const [bots, setBots] = useState<Bot[]>([]),
    [key, select] = useState(''),
    [kind, change] = useState(recent ? 'recent' : !can('view.friends') && can('view.groups') ? 'groups' : 'friends');
  const [query, search] = useState(''),
    [page, go] = useState(0),
    [data, show] = useState<Snapshot>(),
    [target, edit] = useState<Row>();
  const [busy, wait] = useState(false),
    [loading, load] = useState(true),
    [message, notify] = useState(''),
    [version, reload] = useState(0);
  const [differences, compare] = useState(false);
  const [profile, openProfile] = useState<ContactProfileQuery>();
  const [manual, typeId] = useState('');
  const [history, openHistory] = useState(false);
  const [selected, choose] = useState<Row[]>([]),
    [batch, setBatch] = useState<Row[]>();
  const ask = useConfirm();
  const [dialog, modal] = useState<'rate' | 'lists' | 'import'>();
  const [audience, setAudience] = useState<DirectoryPreview>();
  const [direct, setDirect] = useState(false);
  const bot = bots.find(b => b.key === key);
  useEffect(() => {
    let alive = true;
    void Promise.allSettled([
      admin<Bot[]>(sessionId, 'social', '', { op: 'bots', refresh: true }),
      contacts<{ platform: string; botId: string }[]>(sessionId, 'accounts')
    ]).then(([live, saved]) => {
      if (!alive) return;
      const all = live.status === 'fulfilled' ? live.value : [];
      if (saved.status === 'fulfilled')
        for (const a of saved.value) {
          if (!all.some(b => b.Platform === a.platform && String(b.BotId) === a.botId))
            all.push({ Platform: a.platform, BotId: a.botId, key: JSON.stringify([a.platform, a.botId]), features: [], state: 'offline' });
        }
      setBots(all);
      select(all[0]?.key || '');
      load(false);
      if (live.status === 'rejected' || saved.status === 'rejected') notify('部分账号加载失败，请检查服务连接和存储配置');
    });
    return () => {
      alive = false;
    };
  }, [sessionId]);
  useEffect(() => {
    show(undefined);
    if (!bot || !can('view.' + kind)) {
      load(false);
      return;
    }
    let alive = true;
    load(true);
    const timer = setTimeout(
      () =>
        void contacts<Snapshot>(sessionId, kind, bot, false, query, page)
          .then(s => {
            if (alive) show(s);
          })
          .catch(e => {
            if (alive) notify(String(e));
          })
          .finally(() => {
            if (alive) load(false);
          }),
      150
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [bot, kind, page, query, version]);
  const reset = () => {
    openProfile(undefined);
    compare(false);
    choose([]);
    setBatch(undefined);
    setAudience(undefined);
    go(0);
    typeId('');
    edit(undefined);
    setDirect(false);
    search('');
    notify('');
    show(undefined);
  };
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
  const selectRows = canSend && (privateChat || !['discord', 'kook', 'heybox'].includes(bot?.Platform || ''));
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
    setDirect(true);
    setBatch(rows.length > 1 ? rows : undefined);
    edit(rows[0]);
  }
  if (history) return <PushHistory back={() => openHistory(false)} />;
  return (
    <Card>
      <div className='row toolbar'>
        <h2>{recent ? '最近会话' : '选择推送对象'}</h2>
        {!recent && bot && (can('push.createPush') || can('push.manageRate')) && (
          <Button variant='outline' disabled={busy} onClick={() => modal('rate')}>
            推送频率
          </Button>
        )}
        {!recent && can('push.history') && (
          <Button disabled={busy} variant='outline' onClick={() => openHistory(true)}>
            推送记录
          </Button>
        )}
        <NativeSelect
          aria-label='选择机器人'
          disabled={busy || !bots.length}
          value={key}
          onChange={e => {
            if (key === e.currentTarget.value) return;
            reset();
            select(e.currentTarget.value);
          }}
        >
          {bots.map(b => (
            <option key={b.key} value={b.key}>
              {b.Platform} · {b.BotId}
              {['offline', 'stopped'].includes(b.state) ? '（离线）' : ''}
            </option>
          ))}
        </NativeSelect>
      </div>
      {!recent && (
        <div className='actions mt-4'>
          {['friends', 'groups'].map(
            (k, i) =>
              (can('view.' + k) || can('push.createPush')) && (
                <Button
                  key={k}
                  disabled={busy}
                  variant={kind === k ? 'default' : 'outline'}
                  onClick={() => {
                    if (kind === k) return;
                    reset();
                    change(k);
                  }}
                >
                  {i ? '群聊' : label}
                </Button>
              )
          )}
        </div>
      )}
      {bot && (kind === 'friends' || kind === 'groups') && (
        <div className='actions flex-wrap mt-3'>
          {can('contacts.import') && can('view.friends') && can('view.groups') && (
            <Button variant='outline' disabled={busy} onClick={() => modal('import')}>
              批量识别 ID
            </Button>
          )}
          {can('view.' + kind) && can('contacts.import') && can('push.manageLists') && (
            <Button variant='outline' disabled={busy} onClick={() => compare(true)}>
              同步差异
            </Button>
          )}
          {differences && !profile && (
            <ContactDifferences
              saved={() => {
                choose([]);
                reload(v => v + 1);
              }}
              scope={{ platform: bot.Platform, botId: String(bot.BotId), kind }}
              close={() => compare(false)}
              open={openProfile}
            />
          )}
          <SyncPolicyButton key={bot.key + kind + 'policy'} scope={{ platform: bot.Platform, botId: String(bot.BotId), kind }} />
          <ContactTransfer
            key={bot.key + kind}
            scope={{ platform: bot.Platform, botId: String(bot.BotId), kind }}
            busy={busy}
            saved={msg => {
              reset();
              go(0);
              reload(v => v + 1);
              notify(msg);
            }}
          />
        </div>
      )}
      {bot && dialog === 'import' && (
        <ContactImport
          account={{ platform: bot.Platform, botId: String(bot.BotId) }}
          initial={manual}
          close={() => modal(undefined)}
          saved={(msg, k) => {
            modal(undefined);
            reset();
            typeId('');
            go(0);
            if (k) change(k);
            reload(v => v + 1);
            notify(msg);
          }}
        />
      )}
      {canSend && (
        <div className='row toolbar mt-4'>
          <Input
            placeholder={hint + '，多个用逗号分隔'}
            aria-label={hint}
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
      {bot?.routingBlocked && <p role='alert'>多个连接无法明确定位此机器人。仅显示本地记录，已暂停该账号的同步和发送。</p>}
      {bot && !bot.routingBlocked && !recent && !bot.features.includes(kind) && <p>平台不提供完整列表，当前显示已记录的联系人。{canSend ? '可导入人工名单或指定目标。' : ''}</p>}
      {bot && can('view.' + kind) && (
        <div className='row toolbar mt-4'>
          <SearchInput
            placeholder='搜索名称、备注或 ID'
            value={query}
            onValueChange={s => {
              go(0);
              search(s);
              show(undefined);
            }}
          />
          {(recent || can('contacts.sync')) && (
            <Button
              disabled={busy || (!recent && (offline || !bot.features.includes(kind)))}
              onClick={async () => {
                wait(true);
                notify('');
                try {
                  if (!recent) await contacts(sessionId, kind, bot, true);
                  go(0);
                  reload(v => v + 1);
                } catch (e) {
                  notify(String(e));
                } finally {
                  wait(false);
                }
              }}
            >
              {busy ? '处理中…' : recent ? '刷新会话' : '同步列表'}
            </Button>
          )}
        </div>
      )}
      {ids.length > 100 && <p role='alert'>每批最多 100 个目标</p>}
      {selectRows && data && data.items.length > 0 && (
        <div className='actions flex-wrap mt-3'>
          {canSendAll && (privateChat || bot?.Platform !== 'qq-bot' || !!data.stats?.total) && (
            <Button variant='outline' disabled={busy || loading} onClick={() => modal('lists')}>
              分组与标签
            </Button>
          )}
          {canSendAll && (privateChat || bot?.Platform !== 'qq-bot' || !!data.stats?.total) && (
            <Button variant='outline' disabled={busy || loading || !!query.trim()} onClick={all}>
              {data.partial ? '推送给本地' : '推送给全部'}
              {!privateChat && bot?.Platform === 'qq-bot' ? '普通群' : allLabel + '（' + data.total + '）'}
            </Button>
          )}
          {canSendAll && !!query.trim() && <small>清空搜索后可选择全部{allLabel}</small>}
          <Button
            variant='outline'
            disabled={busy}
            onClick={() => {
              const combined = [...new Map([...selected, ...data.items.filter(x=>!x.server&&!blocked(x))].map(x => [x.id, x])).values()];
              if (combined.length > 100) return notify('选择本页后会超过 100 个目标，请逐个勾选或分批推送');
              notify('');
              choose(combined);
            }}
          >
            选择本页
          </Button>
          <Button variant='outline' disabled={busy || !selected.length} onClick={() => choose([])}>
            清空选择
          </Button>
          <Button disabled={busy || !selected.length} onClick={() => begin(selected)}>
            批量推送（{selected.length}）
          </Button>
        </div>
      )}
      {message && <p role='status'>{message}</p>}
      {!bot && !loading && <Empty>暂无账号。请连接机器人并接收首条消息。</Empty>}
      {loading && <p>正在读取通讯录…</p>}
      {data && (
        <>
          <p>
            {recent ? '只记录目标、时间和次数，不保存消息正文。' : '本地快照 · '}
            {data.updatedAt ? new Date(data.updatedAt).toLocaleString() : '暂无记录'} · {data.total} 条
            {data.partial ? ' · 本地名单可能含历史或人工条目' : ''}
          </p>
          {!recent&&data.stats&&<div className="mb-3 space-y-1" aria-label="联系人统计">
            <p>累计{privateChat?label:'群聊'} {data.stats.total} · 关系正常 {data.stats.active} · {privateChat?'已删除':'已退群'} {data.stats.removed} · 待确认 {data.stats.total-data.stats.active-data.stats.removed}</p>
            <p>主动消息　允许 {data.stats.yes}　禁止 {data.stats.no}　未知 {data.stats.unknown}</p>
            <small>已解除关系和明确禁止的目标将跳过。未知表示平台尚未确认，仍可尝试发送。</small>
          </div>}
          {recent && !data.recentEnabled && <p>会话记录已关闭。可在插件配置中开启最近会话并重载插件。</p>}
          {!recent && !canSend && <p>账号离线或当前平台未开放此类主动消息，仅可查看列表。</p>}
          {!data.items.length && (
            <Empty>{query ? '未找到匹配项' : recent ? '暂无最近会话' : '暂无联系人，等待后台同步或手动刷新列表。'}</Empty>
          )}
          {data.items.map(row => (
            <Item key={JSON.stringify([row.scope, row.id, row.destination,row.server])}>
              {selectRows && !blocked(row) && (privateChat || bot?.Platform !== 'qq-bot' || !row.server) && (
                <input
                  type='checkbox'
                  aria-label={'选择 ' + row.name}
                  checked={selected.some(x => x.id === row.id)}
                  disabled={busy || (selected.length >= 100 && !selected.some(x => x.id === row.id))}
                  onChange={e => choose(e.currentTarget.checked ? [...selected, row] : selected.filter(x => x.id !== row.id))}
                />
              )}
              {bot?.Platform === 'qq-bot' && !row.server && (recent ? row.scope === 'group' : kind === 'groups') && (
                <Avatar name={row.name || row.id} groupId={row.id} />
              )}
              {bot?.Platform === 'qq-bot' && (recent ? row.scope === 'user' : kind === 'friends') && (
                <Avatar name={row.name || row.id} openId={row.id} appId={String(bot.BotId)} />
              )}
              <ItemContent>
                <b>{row.name}</b>
                <small>
                  {row.id}　{row.note}
                </small>
                {(!recent||row.reach)&&<ReachInfo row={row} privateChat={recent?row.scope==='user':privateChat}/>}
                {recent && row.lastSeen && (
                  <small>
                    {row.destination?.scope === 'direct'
                      ? '频道私信'
                      : row.destination?.scope === 'channel'
                      ? '文字频道'
                      : row.scope === 'user'
                      ? '私聊'
                      : '群聊'}
                    {row.destination?.topic ? ' · ' + row.destination.topic : ''} · {row.count} 次 ·{' '}
                    {new Date(row.lastSeen).toLocaleString()}
                  </small>
                )}
              </ItemContent>
              {recent && !row.destination && <small>缺少明确的发送目标，仅供查看</small>}
              {bot &&
                (kind === 'friends' || kind === 'groups') &&
                can('contacts.import') &&
                can('push.manageLists') &&
                can('view.' + kind) && (
                  <Button
                    variant='outline'
                    disabled={busy || loading}
                    onClick={() => openProfile({ platform: bot.Platform, botId: String(bot.BotId), kind, id: row.id })}
                  >
                    本地资料
                  </Button>
                )}
              {!blocked(row) && (canSend ||
                (recent &&
                  can('push.createPush') &&
                  !offline &&
                  row.scope &&
                  !!row.destination &&
                  bot?.features.includes(row.scope === 'user' ? 'sendUser' : 'sendGroup'))) && (
                <ItemActions>
                  <Button
                    disabled={busy}
                    onClick={() => {
                      notify('');
                      setDirect(recent || ((!!row.manual||!!row.reach) && !row.server));
                      setBatch(undefined);
                      setAudience(undefined);
                      edit(row);
                    }}
                  >
                    发送消息
                  </Button>
                </ItemActions>
              )}
            </Item>
          ))}
          <Pagination page={page} pages={Math.ceil(data.total / 30)} onChange={go} />
        </>
      )}
      {profile && (
        <ContactProfileEditor
          query={profile}
          close={() => openProfile(undefined)}
          saved={() => {
            openProfile(undefined);
            choose([]);
            reload(v => v + 1);
            notify('本地资料已保存');
          }}
        />
      )}
      {target && bot && (
        <DirectMessage
          bot={bot}
          target={target}
          batch={batch}
          audience={
            audience
              ? { adjust: () => modal('lists'), scopeLabel, label: allLabel, partial: audience.partial, updatedAt: audience.updatedAt }
              : undefined
          }
          direct={direct}
          privateChat={privateChat}
          busy={busy}
          message={message}
          close={() => {
            if (!busy) {
              edit(undefined);
              notify('');
            }
          }}
          send={async (blocks, route) => {
            wait(true);
            notify('');
            try {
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
                    scheduleAt: route?.scheduleAt,
                    maxRetries: route?.maxRetries,
                    topic: route?.topic
                  }
                });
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
              edit(undefined);
              if (batch) choose([]);
              notify(pushNotice(r) + ' · ' + (batch ? batch.length + ' 个目标' : target.name));
            } catch (e) {
              notify(String(e));
            } finally {
              wait(false);
            }
          }}
        />
      )}
      {bot && dialog === 'rate' && (
        <RateDialog account={{ platform: bot.Platform, botId: String(bot.BotId) }} close={() => modal(undefined)} />
      )}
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
    </Card>
  );
}
