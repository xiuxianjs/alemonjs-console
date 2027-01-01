import { ToggleGroup } from '@/components/ui/toggle-group';
import { DetailView } from '@/components/ui/detail-view';
import { WindowRows, More, appendRows } from '@/components/ui/continuous';
import { useAccount } from './Client';
import {Bell} from 'lucide-preact';
import { ReportPlans } from './ReportPlans';
import { NotificationCharts } from './NotificationCharts';
import { writeReportTables, type ReportTable } from '../../../src/features/contacts/sheets';
import type { NotificationReportQuery } from '../../../src/features/contacts/notification-report';
import type { NotificationPeriod } from '../../../src/features/contacts/notification-statistics';
import type { NotificationResults, NotificationExport } from '../../../src/features/contacts/notification-history';
import { useState, useEffect } from 'preact/hooks';
import { admin } from '@/api/console';
import { Dialog, useConsole } from './shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Alert } from '@/components/ui/alert';
import type { ListScope } from '../../../src/features/contacts/audience';
import type { ContactSyncPolicy, PolicyLayer, SyncStatus, SyncPolicy, SyncAlert } from '../../../src/features/contacts/policy';
import type {
  NotificationRecord,
  SyncNotifications,
  AlertTarget,
  AlertBackup,
  listContactSyncSenders,
  getContactSyncNotifications
} from '../../../src/features/contacts/notifications';
const policyNames = { review: '人工核对', keep: '保留本地', platform: '恢复平台' };
const time = (n?: number) => (n ? new Date(n).toLocaleString() : '暂无');
const formatKind = (q: ListScope) => (q.kind === 'friends' ? '好友' : q.platform === 'qq-bot' ? '频道列表' : '群聊');
const channelLabels = { auto: '按需同步', always: '定期同步', off: '暂停频道同步' };
const fields = [
  ['intervalSeconds', '同步间隔（秒）', 60, 86400],
  ['retentionDays', '记录保留（天）', 0, 3650],
  ['retries', '失败后重试次数', 0, 10],
  ['retrySeconds', '首次重试等待（秒）', 5, 3600],
  ['alertAfter', '连续失败提醒阈值', 0, 100]
] as const;
export function SyncAlerts() {
  const {account} = useAccount();
  const { sessionId } = useConsole();
  const [items, set] = useState<SyncAlert[]>([]);
  const [state, report] = useState<'loading' | 'ready' | 'error'>('loading');
  const [selected, choose] = useState<ListScope>();
  useEffect(() => {
    let live = true;
    const poll = async () => {
      try {
        const rows = await admin<SyncAlert[]>(sessionId, 'push', '', { method: 'listContactSyncAlerts', input: {account} });
        if (live) { set(rows.filter(x => JSON.stringify([x.platform,String(x.botId)]) === account)); report('ready'); }
      } catch {
        if (live) report('error');
      }
    };
    void poll();
    const timer = setInterval(poll, 30000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [sessionId, selected, account]);
  return (
    <>
      <div className="client-alarm" data-unread={items.length>0}>
          <details onKeyDown={e=>{if(e.key==='Escape')e.currentTarget.open=false}} onFocusOut={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))e.currentTarget.open=false}}>
            <summary title="同步通知"><Bell size={18}/><span>{items.length ? '自动同步异常 · '+items.length+' 个目录需要关注' : '同步通知'}</span></summary>
            <div className="alarm-sheet"><b>{items.length ? '自动同步异常' : '同步通知'}</b>
            {state==='error' ? <p>通知读取失败，稍后自动重试。</p> : !items.length && <p>{state==='loading'?'正在读取…':'暂无同步异常'}</p>}
            {items.map((x) => (
              <div className='actions flex-wrap' key={JSON.stringify([x.platform, x.botId, x.kind])}>
                <span className='break-all'>
                  {x.platform} · {x.botId} · {formatKind(x)} 连续失败 {x.failures} 次
                  {x.platform === 'qq-bot' && x.kind === 'groups' && <small className='block'>{x.lastError} · {x.cooling ? '已延长重试间隔' : '普通群资料独立同步'}</small>}
                </span>
                <Button variant='outline' onClick={() => choose({ platform: x.platform, botId: x.botId, kind: x.kind })}>
                  查看与处理
                </Button>
              </div>
            ))}
            </div>
          </details>
      </div>
      {selected && <Editor scope={selected} close={() => choose(undefined)} />}
    </>
  );
}
type PolicyProps = { scope: ListScope; snapshot?: Pick<import('@/api/contacts').Snapshot, 'updatedAt' | 'partial'> };
export default function SyncPolicyButton({ scope, snapshot }: PolicyProps) {
  const [open, show] = useState(false);
  const { can } = useConsole();
  if (!can('contacts.sync') || !can('contacts.import') || !can('push.manageLists') || !can('view.' + scope.kind)) return null;
  return (
    <>
      <Button variant='outline' onClick={() => show(true)}>
        同步策略
      </Button>
      {open && <Editor snapshot={snapshot} scope={scope} close={() => show(false)} />}
    </>
  );
}
function Editor({ scope, snapshot, close }: PolicyProps & { close: () => void }) {
  const { sessionId, can } = useConsole();
  const ask = useConfirm();
  const [visited, setVisited] = useState(false);
  const [section, switchSection] = useState('状态');
  const sections = ['状态','同步范围','冲突处理','间隔与重试'];
  if (can('push.createPush')) {
    sections.push('主动消息提醒','提醒对象','通知记录');
    if (can('push.history') && can('contacts.export')) sections.push('定时报表与发送记录');
  }
  const [policy, set] = useState<ContactSyncPolicy>(),
    [layer, choose] = useState<PolicyLayer>('botKind'),
    [draft, edit] = useState<Partial<SyncPolicy>>({});
  const [status, update] = useState<SyncStatus & { supported: boolean; memberStatus?: { failures: number; until: number; reason: string } }>();
  const [error, fail] = useState(''),
    [message, notify] = useState(''),
    [busy, lock] = useState(false),
    [version, reload] = useState(0);
  const { platform, botId, kind } = scope;
  const label = formatKind(scope);
  const names = {
    global: '所有平台和目录',
    kind: '所有平台 · ' + (kind === 'groups' ? '群聊及频道' : label),
    platform: platform + ' · 全部机器人和目录',
    platformKind: platform + ' · 全部机器人 · ' + label,
    bot: platform + ' · ' + botId + ' · 全部目录',
    botKind: platform + ' · ' + botId + ' · ' + label
  };
  const call = <T,>(method: string, extra: object = {}) => admin<T>(sessionId, 'push', '', { method, input: { ...scope, ...extra } });
  const load = (p: ContactSyncPolicy, l: PolicyLayer) => {
    set(p);
    choose(l);
    edit(p.overrides.find((x) => x.layer === l)?.values || {});
  };
  useEffect(() => {
    let live = true;
    fail('');
    call<ContactSyncPolicy>('getContactSyncPolicy')
      .then((p) => {
        if (live) load(p, layer);
      })
      .catch((e) => {
        if (live) fail(String(e));
      });
    const poll = () =>
      call<SyncStatus & { supported: boolean }>('getContactSyncStatus')
        .then((s) => {
          if (live) update(s);
        })
        .catch((e) => {
          if (live) fail(String(e));
        });
    void poll();
    const timer = setInterval(poll, 10000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [platform, botId, kind, sessionId, version]);
  const inherited = { ...policy?.defaults };
  for (const item of policy?.overrides || []) {
    if (item.layer === layer) break;
    Object.assign(inherited, item.values);
  }
  function patch(key: keyof SyncPolicy, value: string | number | boolean | undefined) {
    const next = { ...draft };
    if (value === undefined || value === '') delete next[key];
    else Object.assign(next, { [key]: value });
    edit(next);
    notify('');
  }
  async function action(method: 'retryContactSync' | 'acknowledgeContactSyncAlert' | 'setContactSyncPolicy') {
    if (!policy || busy) return;
    const saving = method === 'setContactSyncPolicy';
    if (
      saving &&
      !(await ask({
        title: '确认同步策略',
        description: names[layer] + '。恢复平台会解除所选字段的本地固定。缩短保留期会永久清理到期记录及撤销数据。',
        action: '确认保存'
      }))
    )
      return;
    lock(true);
    fail('');
    notify('');
    try {
      if (saving) {
        const result = await call<ContactSyncPolicy>(method, { revision: policy.revision, layer, values: draft, confirm: true });
        load(result, layer);
        notify('策略已保存');
      } else {
        await call(method, { lastAttemptAt: status?.lastAttemptAt, confirm: true });
        notify(method === 'retryContactSync' ? '已加入重试队列' : '已确认本次异常');
      }
      update(await call('getContactSyncStatus'));
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  const current = policy?.effective;
  const qq = platform === 'qq-bot' && kind === 'groups';
  return (
    <Dialog
      title='自动同步策略'
      close={() => {
        if (!busy) close();
      }}
    >
      <NativeSelect aria-label="同步策略分区" value={section} disabled={busy}
        onChange={e=>{switchSection(e.currentTarget.value); if (e.currentTarget.selectedIndex>=4) setVisited(true);}}>
        {sections.map(label=><option value={label} key={label}>{label}</option>)}
      </NativeSelect>
      <fieldset disabled={busy} className='stack min-w-0 sync-sections' hidden={sections.indexOf(section)>3}>
        <section className="stack" hidden={section!=='状态'}>
        <strong className='break-all'>{names.botKind}</strong>
        <small>{snapshot?.updatedAt ? '名单更新于 ' + new Date(snapshot.updatedAt).toLocaleString() : '暂无本地快照'}
          {snapshot?.partial && ' · 本地名单可能含历史或人工条目'}
        </small>
        {current && (
          <small>
            {qq ? '频道列表' : '当前生效'} · {!current.enabled || current.channelMode === 'off' ? '已停用' : status?.channelWaiting ? '等待频道活动' : '每 ' + current.intervalSeconds + ' 秒'} · 名称{policyNames[current.name]} · 备注
            {policyNames[current.note]} · {current.retentionDays ? current.retentionDays + ' 天' : '长期保留'}
          </small>
        )}
        {scope.platform === 'qq-bot' && scope.kind === 'groups' && current && (
          <small>普通群资料与主动权限 · {!current.enabled ? '已暂停' : policy?.overrides.some(x => x.values.intervalSeconds !== undefined)
            ? '每 ' + current.intervalSeconds + ' 秒同步' : '默认每天同步一次'}。已退群跳过，保留本地别名与备注。</small>
        )}
        {qq && <small>群成员按需刷新。已缓存的名单会在成员变动时更新，失败时保留缓存。可在群管理中手动刷新。</small>}
        {qq && status?.memberStatus && <Alert variant='warning'>
          成员名单 · {status.memberStatus.reason}，连续失败 {status.memberStatus.failures} 次。
          {status.memberStatus.until > Date.now() ? '自动刷新冷却至 ' + time(status.memberStatus.until) : '冷却结束后有成员变动时再试。'}
        </Alert>}
        {status && (
          <>
            <small>
              {qq ? '频道列表最近成功' : '最近成功'} {time(status.lastSuccessAt)}
              <br />
              {!status.supported
                ? platform === 'qq-bot' && kind === 'groups' ? '普通群按已知群 ID 更新，不自动发现新群' : '平台未提供此列表'
                : status.channelWaiting
                ? '收到频道事件或手动获取频道成功后启用。普通群不需要频道权限。'
                : !status.enabled
                ? '自动同步已暂停'
                : (status.cooling ? '连续失败已降频，下次尝试 ' : status.retrying ? '下次重试 ' : '下次同步 ') + (status.nextAt ? time(status.nextAt) : '等待账号就绪')}
            </small>
            {status.channelWaiting && status.supported && status.failures > 0 && (
              <div className='actions flex-wrap'>
                <small>上次频道查询失败于 {time(status.lastFailureAt)}，历史连续失败 {status.failures} 次。</small>
                <Button variant='outline' onClick={() => action('retryContactSync')}>试查一次</Button>
              </div>
            )}
            {status.failures > 0 && (status.enabled || !qq) && (
              <Alert variant='warning'>
                <p>
                  {qq && '频道列表 · '}{status.lastError || '同步异常'} · 连续失败 {status.failures} 次，保留上次名单。最近失败 {time(status.lastFailureAt)}
                </p>
                <div className='actions flex-wrap'>
                  {status.enabled && status.supported && (
                    <Button variant='outline' disabled={!!status.requestedAt} onClick={() => action('retryContactSync')}>
                      {status.requestedAt ? '等待重试' : '立即重试'}
                    </Button>
                  )}
                  {status.alert && (
                    <Button variant='outline' onClick={() => action('acknowledgeContactSyncAlert')}>
                      确认异常
                    </Button>
                  )}
                </div>
              </Alert>
            )}
          </>
        )}
        </section>
        {policy && (
          <>
            <section className="stack" hidden={section!=='同步范围'}>
            <label>
              配置范围
              <NativeSelect
                aria-label='配置范围'
                value={layer}
                onChange={(e) => {
                  load(policy, e.currentTarget.value as PolicyLayer);
                  notify('');
                }}
              >
                {policy.overrides.map((x) => (
                  <option
                    value={x.layer}
                    disabled={
                      !can('view.' + (kind === 'friends' ? 'groups' : 'friends')) && ['bot', 'platform', 'global'].includes(x.layer)
                    }
                  >
                    {names[x.layer]}
                    {Object.keys(x.values).length ? ' · 已配置' : ''}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <small>范围从上到下逐项覆盖。留空继承上层，切换范围会放弃未保存的修改。</small>
            <label>
              自动同步
              <NativeSelect
                aria-label='自动同步开关'
                value={draft.enabled === undefined ? '' : String(draft.enabled)}
                onChange={(e) => patch('enabled', e.currentTarget.value === '' ? undefined : e.currentTarget.value === 'true')}
              >
                <option value=''>继承（{inherited.enabled ? '启用' : '停用'}）</option>
                <option value='true'>启用</option>
                <option value='false'>停用</option>
              </NativeSelect>
            </label>
            {qq && (layer === 'botKind' || layer === 'platformKind') && (
              <label>频道列表同步
                <NativeSelect aria-label='频道列表同步' value={draft.channelMode ?? ''} onChange={e => patch('channelMode', e.currentTarget.value)}>
                  <option value=''>继承（{channelLabels[inherited.channelMode ?? 'auto']}）</option>
                  <option value='auto'>按需同步</option>
                  <option value='always'>定期同步</option>
                  <option value='off'>暂停频道同步</option>
                </NativeSelect>
                <small>仅控制 QQ 频道。上方自动同步总开关同时控制普通群资料。</small>
              </label>
            )}
            </section>
            <div hidden={section!=='冲突处理'} className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
              {(['name', 'note'] as const).map((k) => {
                const title = (k === 'name' ? '名称' : '备注') + '冲突';
                return (
                  <label>
                    {title}
                    <NativeSelect aria-label={title} value={draft[k] ?? ''} onChange={(e) => patch(k, e.currentTarget.value)}>
                      <option value=''>继承（{policyNames[inherited[k]!]}）</option>
                      {Object.entries(policyNames).map(([v, n]) => (
                        <option value={v}>{n}</option>
                      ))}
                    </NativeSelect>
                  </label>
                );
              })}
            </div>
            <div hidden={section!=='间隔与重试'} className='grid grid-cols-2 gap-3'>
              {fields.map(([k, title, min, max]) => (
                <label>
                  {title}
                  <Input
                    type='number'
                    aria-label={title}
                    min={min}
                    max={max}
                    value={draft[k] ?? ''}
                    placeholder={'继承 ' + inherited[k]}
                    onInput={(e) => patch(k, e.currentTarget.value === '' ? undefined : e.currentTarget.valueAsNumber)}
                  />
                </label>
              ))}
            </div>
            <small hidden={section!=='间隔与重试'}>
              记录保留填 0 为长期保存。重试等待逐次翻倍，最多 1 小时。{qq && '频道持续失败时，自动探测间隔最长延至 24 小时。'}重试次数或提醒阈值填 0 可分别关闭。确认告警后，恢复成功前不重复提醒。
            </small>
          </>
        )}
        {error && (
          <p role='alert'>
            {error}{' '}
            <Button variant='outline' onClick={() => reload(version + 1)}>
              重新读取
            </Button>
          </p>
        )}
        {message && <p role='status'>{message}</p>}
        {policy && section!=='状态' && (
          <div className='actions flex-wrap'>
            <Button variant='outline' onClick={() => edit({})}>
              全部继承
            </Button>
            <Button onClick={() => action('setContactSyncPolicy')}>保存同步策略</Button>
          </div>
        )}
      </fieldset>
      {visited && can('push.createPush') && <div className="sync-sections" hidden={sections.indexOf(section)<4}>
        <NotificationEditor scope={scope} section={section} />
      </div>}
    </Dialog>
  );
}

const targetLabels = { user: '好友', group: '群聊', direct: '频道私信', channel: '文字频道' };
function NotificationEditor({ scope, section }: { scope: ListScope; section: string }) {
  const { sessionId, can } = useConsole();
  const ask = useConfirm();
  const [result, set] = useState<Awaited<ReturnType<typeof getContactSyncNotifications>>>();
  const [dirty, markDirty] = useState(false);
  const [visitedReport, retainReport] = useState(false);
  useEffect(()=>{if(section==='定时报表与发送记录') retainReport(true);},[section]);
  const [senders, showSenders] = useState<Awaited<ReturnType<typeof listContactSyncSenders>>>([]);
  const [busy, lock] = useState(false),
    [message, notify] = useState(''),
    [error, fail] = useState(''),
    [version, reload] = useState(0);
  useEffect(() => {
    let active = true;
    set(undefined);
    fail('');
    showSenders([]);
    markDirty(false);
    admin<Awaited<ReturnType<typeof listContactSyncSenders>>>(sessionId, 'push', '', { method: 'listContactSyncSenders', input: scope })
      .then((x) => {
        if (active) showSenders(x);
      })
      .catch(() => {
        if (active) fail('无法加载其他发送账号，请重新读取通知');
      });
    admin<Awaited<ReturnType<typeof getContactSyncNotifications>>>(sessionId, 'push', '', {
      method: 'getContactSyncNotifications',
      input: scope
    })
      .then((x) => {
        if (active) set(x);
      })
      .catch((e) => {
        if (active) fail(String(e));
      });
    return () => {
      active = false;
    };
  }, [sessionId, scope.platform, scope.botId, scope.kind, version]);
  if (!result)
    return error ? (
      <p role='alert'>
        {error} <Button onClick={() => reload(version + 1)}>重新读取通知</Button>
      </p>
    ) : null;
  const { settings: p, capabilities } = result;
  const platforms = senders.length ? senders : [{ platform: scope.platform, capabilities, bots: [] }];
  const choicesFor = (name: string) =>
    (Object.keys(targetLabels) as AlertTarget['scope'][]).filter((k) => platforms.find((x) => x.platform === name)?.capabilities[k]);
  const choices = choicesFor(scope.platform);
  const paths = (t: AlertTarget): AlertBackup[] => {
    const { sender, backups, ...to } = t;
    return [{ platform: sender?.platform ?? scope.platform, botId: sender?.botId ?? scope.botId, ...to }, ...(backups ?? [])];
  };
  function renderTargets(targets: AlertTarget[], onChange: (items: AlertTarget[]) => void, prefix: string) {
    const p = { targets };
    const change = (value: { targets: AlertTarget[] }) => onChange(value.targets);
    function updatePath(i: number, rows: AlertBackup[]) {
      const [{ platform, botId, ...to }, ...backups] = rows;
      replace(i, { ...to, sender: { platform, botId }, backups });
    }
    function row(t: AlertTarget, i: number, b: AlertBackup, j: number) {
      const rows = paths(t);
      const patch = (v: AlertBackup) =>
        updatePath(
          i,
          rows.map((x, k) => (k === j ? v : x))
        );
      const label = j ? '备用 ' + (i + 1) + '-' + j : String(i + 1);
      const bots = platforms.find((x) => x.platform === b.platform)?.bots ?? [];
      const listId = prefix + 'notice-bots-' + i + '-' + j;
      return (
        <div className='stack min-w-0'>
          <div className='flex items-center justify-between gap-2'>
            <strong>{j ? '备用账号 ' + j : '主发送账号'}</strong>
            {j > 0 && (
              <div className='flex gap-2'>
                {j > 1 && (
                  <Button
                    variant='outline'
                    onClick={() => {
                      [rows[j - 1], rows[j]] = [rows[j], rows[j - 1]];
                      updatePath(i, rows);
                    }}
                  >
                    上移
                  </Button>
                )}
                <Button
                  variant='outline'
                  onClick={() =>
                    updatePath(
                      i,
                      rows.filter((_, k) => k !== j)
                    )
                  }
                >
                  移除备用
                </Button>
              </div>
            )}
          </div>
          <div className='grid grid-cols-1 gap-2 sm:grid-cols-2'>
            <div className="sm:col-span-2">
              <div className="grid gap-2 sm:grid-cols-2">
            <NativeSelect
              aria-label={prefix + '发送平台 ' + label}
              value={b.platform}
              onChange={(e) => {
                const name = e.currentTarget.value;
                patch({ platform: name, botId: '', scope: choicesFor(name)[0], id: '' });
              }}
            >
              {platforms
                .filter((x) => choicesFor(x.platform).length)
                .map((x) => (
                  <option value={x.platform}>{x.platform}</option>
                ))}
            </NativeSelect>
            <Input
              list={listId}
              aria-label={prefix + '发送账号 ' + label}
              placeholder='选择或输入机器人 ID'
              value={b.botId}
              onInput={(e) => patch({ ...b, botId: e.currentTarget.value })}
            />
            <datalist id={listId}>
              {bots.map((x) => (
                <option value={x.botId}>{x.state}</option>
              ))}
            </datalist>
              </div>
            </div>
            <NativeSelect
              aria-label={prefix + '提醒类型 ' + label}
              value={b.scope}
              onChange={(e) =>
                patch({ platform: b.platform, botId: b.botId, scope: e.currentTarget.value as AlertTarget['scope'], id: '' })
              }
            >
              {choicesFor(b.platform).map((k) => (
                <option value={k}>{targetLabels[k]}</option>
              ))}
            </NativeSelect>
            <Input
              aria-label={prefix + '提醒对象 ID ' + label}
              placeholder={b.scope === 'direct' ? '频道私信会话 ID' : targetLabels[b.scope] + ' ID'}
              value={b.id}
              onInput={(e) => patch({ ...b, id: e.currentTarget.value })}
            />
            {b.scope === 'channel' && b.platform === 'heybox' && (
              <Input
                aria-label={prefix + '房间 ID ' + label}
                placeholder='房间 ID'
                value={b.guildId ?? ''}
                onInput={(e) => patch({ ...b, guildId: e.currentTarget.value })}
              />
            )}
            {b.scope !== 'user' && b.platform === 'zulip' && (
              <Input
                aria-label={prefix + '话题 ' + label}
                placeholder='话题'
                value={b.topic ?? ''}
                onInput={(e) => patch({ ...b, topic: e.currentTarget.value || undefined })}
              />
            )}
          </div>
        </div>
      );
    }
    function replace(index: number, target: AlertTarget) {
      change({ targets: p.targets.map((t, i) => (i === index ? target : t)) });
    }
    return (
      <>
        {' '}
        <small>每个提醒对象可按顺序添加 5 个备用账号。离线或明确失败时切换，回执不确定时停止。跨平台请填写该平台的收件人 ID。</small>
        {p.targets.map((t, i) => (
          <section className='stack rounded-md border p-3 min-w-0'>
            <div className='flex items-center justify-between'>
              <strong>提醒对象 {i + 1}</strong>
              <Button variant='outline' onClick={() => change({ targets: p.targets.filter((_, k) => k !== i) })}>
                移除对象
              </Button>
            </div>
            {paths(t).map((b, j) => row(t, i, b, j))}
            <Button
              variant='outline'
              disabled={(t.backups?.length ?? 0) >= 5}
              onClick={() => {
                const rows = paths(t);
                updatePath(i, [...rows, { platform: rows[0].platform, botId: '', scope: rows[0].scope, id: '' }]);
              }}
            >
              添加备用账号
            </Button>
          </section>
        ))}
        <Button
          variant='outline'
          disabled={p.targets.length >= 50}
          onClick={() => change({ targets: [...p.targets, { scope: choices[0] ?? 'user', id: '' }] })}
        >
          {prefix ? '添加报表接收对象' : '添加提醒对象'}
        </Button>
      </>
    );
  }
  function change(patch: Partial<SyncNotifications>) {
    markDirty(true);
    set({ capabilities, settings: { ...p, ...patch } });
    notify('');
    fail('');
  }
  async function save() {
    const list = p.targets
      .map((t) =>
        paths(t)
          .map((b) => b.platform + ' / ' + b.botId + ' → ' + targetLabels[b.scope] + ' ' + b.id)
          .join('，备用 ')
      )
      .join('。');
    if ((p.enabled && !p.targets.length) || p.targets.some((t) => paths(t).some((b) => !b.id.trim() || !b.botId.trim())))
      return fail('请填写发送账号和对应的提醒对象 ID');
    if (
      !(await ask({
        title: '确认同步通知',
        description:
          scope.platform +
          ' / ' +
          scope.botId +
          ' · ' +
          formatKind(scope) +
          (p.enabled
            ? '名单发生异常后，将按以下顺序主动通知。' + list + '。' + (p.notifyRecovery ? '恢复时也会通知。' : '')
            : '名单将停止外发提醒。'),
        action: '确认保存通知'
      }))
    )
      return;
    lock(true);
    fail('');
    notify('');
    try {
      const settings = await admin<SyncNotifications>(sessionId, 'push', '', {
        method: 'setContactSyncNotifications',
        input: { ...scope, ...p, confirm: true }
      });
      set({ settings, capabilities });
      markDirty(false);
      notify('通知设置已保存');
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <fieldset disabled={busy} className="stack min-w-0" hidden={section==='定时报表与发送记录'}>
        <section hidden={section!=='主动消息提醒'} className="stack">
          <small>
            仅用于 {scope.platform} / {scope.botId} 的{formatKind(scope)}名单，独立保存。达到连续失败阈值后发送，阈值为 0 时不发送。
          </small>
          <label>
            <input type='checkbox' checked={p.enabled} onChange={(e) => change({ enabled: e.currentTarget.checked })} /> 启用主动提醒
          </label>
          <label>
            <input
              type='checkbox'
              checked={p.suppressDuplicates}
              onChange={(e) => change({ suppressDuplicates: e.currentTarget.checked })}
            />{' '}
            同一轮异常只提醒一次
          </label>
          <label>
            提醒间隔（秒）
            <Input
              type='number'
              min={60}
              max={86400}
              aria-label='提醒间隔（秒）'
              value={p.intervalSeconds}
              onInput={(e) => change({ intervalSeconds: e.currentTarget.valueAsNumber })}
            />
          </label>
          <small>未开启重复抑制时按间隔再次提醒。发送失败按此间隔重试，确认异常可停止后续提醒。</small>
          <label>
            <input type='checkbox' checked={p.notifyRecovery} onChange={(e) => change({ notifyRecovery: e.currentTarget.checked })} />{' '}
            恢复后通知已发送成功的对象
          </label>
        </section>
        <section className="sync-targets" hidden={section!=='提醒对象'}>
          {renderTargets(p.targets, (targets) => change({ targets }), '')}
        </section>
        {section!=='通知记录' && <Button onClick={save}>保存通知设置</Button>}
          {message && <p role='status'>{message}</p>}
          {error && (
            <p role='alert'>
              {error}{' '}
              <Button variant='outline' onClick={() => reload(version + 1)}>
                重新读取通知
              </Button>
            </p>
          )}
          <section hidden={section!=='通知记录'}><NotificationHistory
            key={JSON.stringify([scope.platform, scope.botId, scope.kind, p.revision])}
            scope={scope}
            settings={p}
            dirty={dirty}
            paths={paths}
            platforms={senders.map((x) => x.platform)}
          /></section>
        </fieldset>
      {visitedReport && can('push.history') && can('contacts.export') && (
        <section hidden={section!=='定时报表与发送记录'}><ReportPlans scope={scope} paths={paths} renderTargets={renderTargets} saved={result.settings.targets} dirty={dirty} /></section>
      )}
    </>
  );
}

const outcomes = {
  pending: '处理中',
  waiting: '等待发送',
  sending: '发送中',
  confirmed: '发送成功',
  failed: '发送失败',
  unconfirmed: '回执不确定',
  cancelled: '已取消'
};
function NotificationHistory({
  platforms,
  scope,
  settings,
  dirty,
  paths
}: {
  scope: ListScope;
  settings: SyncNotifications;
  dirty: boolean;
  paths: (t: AlertTarget) => AlertBackup[];
  platforms: string[];
}) {
  const { sessionId, can } = useConsole(),
    ask = useConfirm();
  const history = can('push.history');
  const [index, select] = useState(0),
    [open, show] = useState(false),
    [offset, page] = useState(0),
    [version, refresh] = useState(0);
  const [filter, filterBy] = useState(''),
    [error, fail] = useState(''),
    [message, notify] = useState(''),
    [busy, lock] = useState(false);
  const [records, set] = useState<NotificationResults>();
  const initial = {
    allSources: false,
    sourcePlatform: '',
    sourceBotId: '',
    senderPlatform: '',
    senderBotId: '',
    type: '',
    from: '',
    until: ''
  };
  const [filters, updateFilters] = useState(initial),
    [selection, selectRows] = useState<NotificationRecord[]>([]);
  const [retention, retain] = useState<{ revision: number; days: number }>(),
    [days, editDays] = useState('');
  const stats = records?.statistics;
  const [period, setPeriod] = useState<NotificationPeriod>('day');
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  function patch(values: Partial<typeof initial>) {
    updateFilters({ ...filters, ...values });
    page(0);
    selectRows([]);
    fail('');
  }
  const query = {
    ...filters,
    period,
    timeZone,
    state: filter || undefined,
    type: filters.type || undefined,
    sourcePlatform: (filters.allSources && filters.sourcePlatform) || undefined,
    sourceBotId: (filters.allSources && filters.sourceBotId) || undefined,
    senderPlatform: filters.senderPlatform || undefined,
    senderBotId: filters.senderBotId || undefined,
    from: filters.from ? new Date(filters.from).getTime() : undefined,
    until: filters.until ? new Date(filters.until).getTime() : undefined
  };

  const call = <T,>(method: string, input: object) => admin<T>(sessionId, 'push', '', { method, input: { ...scope, ...input } });
  const limit = 5;
  useEffect(() => {
    if (!open) return;
    let live = true;
    call<{ days: number; revision: number }>('getContactSyncNotificationRetention', {})
      .then((x) => {
        if (live) {
          retain(x);
          editDays(String(x.days));
        }
      })
      .catch((e) => {
        if (live) fail(String(e));
      });
    return () => {
      live = false;
    };
  }, [open, sessionId]);
  async function operate(fn: () => Promise<void>) {
    fail('');
    notify('');
    lock(true);
    try {
      await fn();
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  async function saveDays() {
    if (
      !retention ||
      !(await ask({
        title: '确认通知保留期',
        description:
          scope.platform +
          ' / ' +
          scope.botId +
          ' · ' +
          formatKind(scope) +
          '名单。' +
          (Number(days) ? '每小时自动清理超过 ' + days + ' 天的已结束通知，删除后无法恢复。' : '长期保留通知记录。'),
        action: '确认保留期'
      }))
    )
      return;
    await operate(async () => {
      const result = await call<{ days: number; revision: number }>('setContactSyncNotificationRetention', {
        confirm: true,
        revision: retention.revision,
        days: Number(days)
      });
      retain(result);
      notify('通知保留期已保存');
    });
  }
  async function report(format: 'csv' | 'xlsx') {
    await operate(async () => {
      const args = { ...scope, ...query, format } as NotificationReportQuery;
      const data = await call<{ tables: ReportTable[]; total: number }>('exportContactSyncNotificationReport', args);
      const bytes = await writeReportTables(data.tables, format);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], {
          type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        })
      );
      link.download = '通知统计-' + scope.kind + '-' + period + '-' + Date.now() + '.' + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      notify('统计报表已导出 · ' + data.total + ' 条通知');
    });
  }
  async function download() {
    await operate(async () => {
      let cursor: NotificationExport['cursor'],
        count = 0;
      const parts: string[] = [];
      const until = query.until ?? Date.now() + 1;
      do {
        const result = await call<{ content: string; next?: NotificationExport['cursor']; count: number }>(
          'exportContactSyncNotifications',
          { ...query, until, cursor }
        );
        parts.push(result.content);
        count += result.count;
        cursor = result.next;
      } while (cursor);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob(parts, { type: 'text/csv;charset=utf-8' }));
      link.download = '同步通知-' + scope.kind + '-' + Date.now() + '.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      notify('已导出 ' + count + ' 条通知');
    });
  }
  async function batch() {
    if (
      !selection.length ||
      !(await ask({
        title: '批量重试失败通知',
        description:
          '将重新发送选中的 ' +
          selection.length +
          ' 条通知，含测试消息。后台会跳过已失效或已处理的记录。来源为 ' +
          [...new Set(selection.map((r) => r.source.platform + ' / ' + r.source.botId))].join('、'),
        action: '确认批量重试'
      }))
    )
      return;
    await operate(async () => {
      const result = await call<{ id: string; retryId?: string; reason?: string }[]>('retryContactSyncNotifications', {
        items: selection.map((r) => ({ ...r.source, id: r.id, revision: r.revision })),
        confirm: true
      });
      const skipped = result.filter((x) => !x.retryId);
      notify(
        '已入队 ' +
          (result.length - skipped.length) +
          ' 条，跳过 ' +
          skipped.length +
          ' 条' +
          (skipped.length ? '。请核对状态和配置版本。编号 ' + skipped.map((x) => x.id.slice(0, 12)).join('、') : '')
      );
      selectRows([]);
      refresh(version + 1);
    });
  }
  useEffect(() => {
    if (!open) return;
    let live = true;
    const read = async () => {
      try {
        const result = await call<NotificationResults>('listContactSyncNotifications', {
          ...query,
          offset,
          limit,
          state: filter || undefined
        });
        if (live) set(old=>({...result,items:appendRows(old?.items,result.items,offset,r=>r.id)}));
      } catch (e) {
        if (live) fail(String(e));
      }
    };
    if(!offset) set(undefined);
    const start = setTimeout(() => void read(), 180);
    const timer = setInterval(() => void read(), 10000);
    return () => {
      live = false;
      clearTimeout(start);
      clearInterval(timer);
    };
  }, [open, offset, version, filter, filters, sessionId, period, timeZone]);
  async function send(record?: NotificationRecord) {
    const target = settings.targets[index];
    const list = record
      ? [...record.attempts]
          .sort((a, b) => a.role - b.role)
          .map((x) => x.platform + ' / ' + x.botId + ' → ' + targetLabels[x.scope] + ' ' + x.id)
      : paths(target).map((x) => x.platform + ' / ' + x.botId + ' → ' + targetLabels[x.scope] + ' ' + x.id);
    if (
      !(await ask({
        title: record ? '确认重试通知' : '确认测试发送',
        description:
          (record ? '将重新尝试这条失败通知，恢复通知优先使用上次成功账号。' : '即使未启用自动提醒，也会真实发送一条标有「测试」的消息。') +
          list.join('，备用 '),
        action: record ? '确认重试' : '确认测试'
      }))
    )
      return;
    lock(true);
    fail('');
    notify('');
    try {
      const result = await call<NotificationRecord>(record ? 'retryContactSyncNotification' : 'testContactSyncNotification', {
        confirm: true,
        revision: record?.revision ?? settings.revision,
        ...(record
          ? { ...record.source, id: record.id }
          : { targetIndex: index, requestId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-') })
      });
      notify((record ? '重试' : '测试') + ' · ' + outcomes[result.state]);
      selectRows([]);
      filterBy('');
      page(0);
      show(history);
      refresh(version + 1);
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <fieldset disabled={busy} className='stack min-w-0 border-t pt-3'>
      {history && <ToggleGroup label="通知操作" value={open ? 'records' : 'test'}
        items={[{value:'test',label:'发送测试'}, {value:'records',label:'发送记录'}]}
        onValueChange={value=>show(value==='records')} />}
      {dirty && <small>请先保存通知设置再测试或重试。</small>}
      {!open && !!settings.targets.length && (
        <div className='flex gap-2 flex-wrap'>
          <NativeSelect aria-label='测试提醒对象' value={String(index)} onChange={(e) => select(Number(e.currentTarget.value))}>
            {settings.targets.map((t, i) => (
              <option value={i}>
                对象 {i + 1} · {t.sender?.platform ?? scope.platform} · {targetLabels[t.scope]} {t.id}
              </option>
            ))}
          </NativeSelect>
          <Button disabled={dirty || !settings.targets[index]} variant='outline' onClick={() => send()}>
            测试发送
          </Button>
        </div>
      )}
      {error && <p role='alert'>{error}</p>}
      {message && <p role='status'>{message}</p>}
      {open && (
        <>
          <DetailView title="自动清理" label={<>自动清理 · {retention?.days ? retention.days + ' 天' : '长期保留'}</>}>
            <small>
              仅作用于 {scope.platform} / {scope.botId} 的{formatKind(scope)}通知。0 为长期保留。在途、回执不确定和仍需处理的记录保留。
            </small>
            <label>
              通知保留天数
              <Input
                type='number'
                aria-label='通知保留天数'
                min={0}
                max={3650}
                value={days}
                onInput={(e) => editDays(e.currentTarget.value)}
              />
            </label>
            <Button variant='outline' disabled={!retention || !days || Number(days) === retention.days} onClick={saveDays}>
              保存保留期
            </Button>
          </DetailView>
          <label>
            <input type='checkbox' checked={filters.allSources} onChange={(e) => patch({ allSources: e.currentTarget.checked })} />{' '}
            查询所有平台的{formatKind(scope)}通知
          </label>
          <datalist id='sync-notice-platforms'>
            {platforms.map((name) => (
              <option value={name} />
            ))}
          </datalist>
          <div className='grid grid-cols-1 sm:grid-cols-2 gap-2'>
            {filters.allSources && (
              <>
                <Input
                  list='sync-notice-platforms'
                  aria-label='来源平台'
                  placeholder='来源平台'
                  value={filters.sourcePlatform}
                  onInput={(e) => patch({ sourcePlatform: e.currentTarget.value })}
                />
                <Input
                  aria-label='来源机器人'
                  placeholder='来源机器人 ID'
                  value={filters.sourceBotId}
                  onInput={(e) => patch({ sourceBotId: e.currentTarget.value })}
                />
              </>
            )}
            <Input
              list='sync-notice-platforms'
              aria-label='发送平台筛选'
              placeholder='发送平台'
              value={filters.senderPlatform}
              onInput={(e) => patch({ senderPlatform: e.currentTarget.value })}
            />
            <Input
              aria-label='发送机器人筛选'
              placeholder='发送机器人 ID'
              value={filters.senderBotId}
              onInput={(e) => patch({ senderBotId: e.currentTarget.value })}
            />
            <label>
              起始时间
              <Input type='datetime-local' value={filters.from} onInput={(e) => patch({ from: e.currentTarget.value })} />
            </label>
            <label>
              结束时间（不含）
              <Input type='datetime-local' value={filters.until} onInput={(e) => patch({ until: e.currentTarget.value })} />
            </label>
            <NativeSelect aria-label='通知类型' value={filters.type} onChange={(e) => patch({ type: e.currentTarget.value })}>
              <option value=''>全部类型</option>
              <option value='alert'>异常提醒</option>
              <option value='recovery'>恢复通知</option>
              <option value='test'>测试通知</option>
            </NativeSelect>
            <NativeSelect
              aria-label='通知结果'
              value={filter}
              onChange={(e) => {
                selectRows([]);
                filterBy(e.currentTarget.value);
                fail('');
                page(0);
              }}
            >
              <option value=''>全部结果</option>
              {(['pending', 'confirmed', 'failed', 'unconfirmed', 'cancelled'] as const).map((k) => (
                <option value={k}>{outcomes[k]}</option>
              ))}
            </NativeSelect>
            <Button
              variant='outline'
              onClick={() => {
                fail('');
                refresh(version + 1);
              }}
            >
              刷新记录
            </Button>
          </div>
          <div className='flex gap-2 flex-wrap'>
            <Button
              variant='outline'
              onClick={() => {
                patch(initial);
                filterBy('');
              }}
            >
              重置筛选
            </Button>
            {can('contacts.export') && (
              <Button variant='outline' disabled={!records?.total} onClick={download}>
                导出 CSV
              </Button>
            )}
            <Button disabled={!selection.length || dirty} onClick={batch}>
              批量重试（{selection.length}）
            </Button>
          </div>
          <div className='flex gap-2 flex-wrap items-center'>
            <NativeSelect aria-label='统计周期' value={period} onChange={(e) => setPeriod(e.currentTarget.value as NotificationPeriod)}>
              <option value='day'>按天</option>
              <option value='week'>按周</option>
              <option value='month'>按月</option>
            </NativeSelect>
            {can('contacts.export') && (
              <>
                <Button variant='outline' disabled={!stats?.total} onClick={() => report('xlsx')}>
                  导出 Excel 报表
                </Button>
                <Button variant='outline' disabled={!stats?.total} onClick={() => report('csv')}>
                  导出 CSV 报表
                </Button>
              </>
            )}
          </div>
          {stats && (
            <div className='rounded-md border p-3 stack'>
              <strong>
                通知 {stats.total} · 成功 {stats.confirmed} · 失败 {stats.failed}
                {stats.successRate !== null ? ' · 明确结果成功率 ' + (100 * stats.successRate).toFixed(1) + '%' : ''}
              </strong>
              <small>
                处理中 {stats.pending} · 回执不确定 {stats.unconfirmed} · 取消 {stats.cancelled} · 重试 {stats.retries}
              </small>
              <NotificationCharts stats={stats} />
            </div>
          )}
          {records && !records.total && <small>暂无通知记录</small>}
          {<WindowRows scope="ContactSyncPolicyrecords?.items" estimate={70} rows={records?.items ?? []} render={(r) => (
            <article key={r.id} className='stack rounded-md border p-3 break-all'>
              <strong>
                {{ alert: '异常提醒', recovery: '恢复通知', test: '测试通知' }[r.type]} · {outcomes[r.state]} · {time(r.createdAt)}
              </strong>
              <small>
                来源 {r.source.platform} / {r.source.botId} · 编号 {r.id.slice(0, 12)}
                {r.retryOf ? ' · ' + (r.trigger === 'manual' ? '手动' : '自动') + '重试自 ' + r.retryOf.slice(0, 12) : ''}
                {r.retriedBy ? ' · 已重试 ' + r.retriedBy.slice(0, 12) : ''}
              </small>
              {r.attempts.map((a, i) => (
                <div className='border-l-2 pl-2'>
                  <div>
                    {i ? '切换至 ' : ''}
                    {a.role ? '备用 ' + a.role : '主账号'} · {a.platform} / {a.botId} → {targetLabels[a.scope]} {a.id}
                  </div>
                  <small>
                    {time(a.endedAt ?? a.startedAt)} · {outcomes[a.result]}
                    {a.reason ? ' · ' + a.reason : ''}
                  </small>
                </div>
              ))}
              {r.state === 'failed' && !r.retriedBy && (
                <div className='flex justify-between items-center'>
                  <label>
                    <input
                      type='checkbox'
                      aria-label={'选择失败通知 ' + r.id.slice(0, 12)}
                      checked={selection.some((x) => x.id === r.id)}
                      disabled={selection.length >= 50 && !selection.some((x) => x.id === r.id)}
                      onChange={(e) => selectRows(e.currentTarget.checked ? [...selection, r] : selection.filter((x) => x.id !== r.id))}
                    />{' '}
                    选择重试
                  </label>
                  <Button disabled={dirty} variant='outline' onClick={() => send(r)}>
                    重试通知
                  </Button>
                </div>
              )}
              {r.state === 'unconfirmed' && <small>请先核实是否已送达，系统不会重复发送。</small>}
            </article>
          )}/>}
          {records && offset+limit<records.total && records.items.length>offset && <More token={offset} load={()=>page(offset+limit)}/>}
        </>
      )}
    </fieldset>
  );
}
