import { DialogContent } from '@/components/ui/dialog';
import { DetailView } from '@/components/ui/detail-view';
import { WindowRows, More, appendRows } from '@/components/ui/continuous';
import { Loading } from '@/components/ui/skeleton';
import {Pane} from './Client';
import { DialogSurface } from '@/components/ui/dialog';
import { GroupDiagnosis } from './GroupDiagnosis';
import { groupReplies, replyConflicts } from '../../../src/reply-conflicts';
import { ReplyWarnings } from './ReplyWarnings';
import { AnnualStats } from "./AnnualStats";
import {ReportDelivery} from "./ReportDelivery";
import { GroupReports, ReportPreview, kinds, titles } from './GroupReports';
import {InteractionStats} from './InteractionStats';
import { Allowed } from './shared';
import { DeliveryChannel } from './Community';
import { useState, useEffect, useRef } from 'preact/hooks';
import { GroupExtras, chatSections, type ChatSection, type Capabilities } from './GroupExtras';
import { LayoutDashboard, ChartColumn, UserCheck, SlidersHorizontal, ScrollText, Users } from 'lucide-preact';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { NativeSelect } from '@/components/ui/native-select';
import { Badge } from '@/components/ui/badge';
import { Empty } from '@/components/ui/empty';
import { useConfirm } from '@/components/ui/alert-dialog';
import { useDraft } from './drafts';
import { useConsole } from './shared';
import type { Group, Rules } from '../../../src/features/groups/rules';
import type { records } from '../../../src/features/groups/records';
type Room = Group & { name?: string; pending?: number };
type Page = Awaited<ReturnType<typeof records>>;
type Snapshot = { revision: number; rules: Rules };
const tabs = [
  '分群配置', '申请记录', '验证记录', '处置记录', '成员清理', '平台黑名单',
  '活跃统计', '平台审批', '手动发送', '群概览', '旧版迁移', '群聊互动', '昵称历史'
];
const sections = [
  { title: '群概览', icon: LayoutDashboard, ids: [9] },
  { title: '群管理设置', icon: SlidersHorizontal, ids: [0, 11, 10] },
  { title: '入群申请', icon: UserCheck, ids: [1, 2, 7] },
  { title: '成员管理', icon: Users, ids: [4, 5, 12] },
  { title: '活跃统计', icon: ChartColumn, ids: [6] },
  { title: '处置记录', icon: ScrollText, ids: [3] }
];
const methods = ['getGroupRules', 'listJoinRequests', 'listVerifications', 'listGuardLogs'];
const states: Record<string, string> = {
  scheduled: '等待发题',
  held: '验证禁言中',
  released: '已解除',
  pending: '待处理',
  approved: '已同意',
  rejected: '已拒绝',
  expired: '已过期',
  processing: '处理中',
  unconfirmed: '未确认，请核实平台结果',
  filtered: '需在平台处理',
  review: '待复核',
  removed: '已移出',
  passed: '已通过',
  left: '已离群',
  cancelled: '已取消',
  confirmed: '平台已确认',
  skipped: '已跳过',
  sending: '发送中'
};
const label = (g: Group) => [g.platform, g.botId, g.groupId].join(' / ');
const initial = { platform: 'onebot', botId: '', groupId: '' };
export default function GroupAdmin({ inboxAccount, requestsOnly, initialGroup, back, changeGroup, chatClose, chatSection, initialUser, initialTab = 9 }: {
  inboxAccount?: Pick<Group,'platform'|'botId'>;
  requestsOnly?: boolean;
  initialGroup?: Group;
  chatClose?: () => void;
  chatSection?: ChatSection;
  initialTab?: number;
  initialUser?: string;
  back?: () => void;
  changeGroup?: (g: Group) => void;
}) {
  const { sessionId, can: permitted, cardViews, state: panel, save: refreshPanel } = useConsole(),
    ask = useConfirm();
  const [switching, switchRoom] = useState(false);
  const [validation, editValidation] = useState<Rules>();
  const [prompt, selectPrompt] = useState(0);
  const [groups, setGroups] = useState<Room[]>([]),
    [target, choose] = useState<Group | undefined>(initialGroup),
    [manual, fill] = useState<Group>({...initial,...inboxAccount});
  useEffect(()=>{switchRoom(false);editValidation(undefined);},[target?.groupId,target?.botId,target?.platform]);
  const [tab, select] = useState(initialTab),
    [page, go] = useState(0),
    [revision, reload] = useState(0);
  const [saved, snapshot] = useState<Snapshot>(),
    [draft, set] = useState<Rules>(),
    [records, list] = useState<Page>();
  const [recordKey, setRecordKey] = useState('');
  const [message, notify] = useState(''),
    [loading, load] = useState(true),
    [busy, wait] = useState(false),
    [reason, reasonFor] = useState('');
  const [search, find] = useState(''),
    [state, filter] = useState(''),
    [verifyId, identify] = useState('');
  const queryKey = JSON.stringify([target && label(target), tab, state]);
  const matching = recordKey === queryKey;
  const [capRevision, refreshCapabilities] = useState(0);
  const [checking, check] = useState(false);
  const [profile, setProfile] = useState<Capabilities>();
  const caps = target && profile && label(profile) === label(target) ? profile : undefined;
  const feature = (key: string) => caps?.items.find((x) => x.key === key);
  const can = (key: string) => feature(key)?.status === 'available';
  function supportsTab(data: Capabilities | undefined, i: number) {
    if (chatClose && i === 10) return false;
    if (i === 11 && !permitted('groups.getGroupRules')) return false;
    if (i < 4 && !permitted('groups.' + methods[i])) return false;
    if (i === 5 && !permitted('groups.listPlatformBlacklist')) return false;
    if (i === 6 && !permitted('groups.listSpeakers')) return false;
    if (i === 12 && !permitted('groups.getNicknameHistory')) return false;
    if (i === 7 && !permitted('groups.getJoinPolicy')) return false;
    if (i === 8 && !cardViews.some((v) => data?.items.some((x) => x.key === 'approval') || !['requests', 'policy'].includes(v))) return false;
    if (i === 10 && !permitted('groups.listLegacyGroups')) return false;
    if (i === 4 && !permitted('groups.previewCleanup')) return false;
    if (i === 9) return true;
    if (!data?.items.some((x) => x.key === 'rules')) return false;
    if (i === 2) return data.items.some((x) => x.key === 'verification');
    if (i === 1 || i === 10) return data.items.some((x) => x.key === (i === 1 ? 'approval' : 'legacy'));
    const key = ({ 4: 'kick', 5: 'blacklist', 7: 'policy' } as Record<number, string>)[i];
    return !key || data.items.some((x) => x.key === key && x.status !== 'denied' && x.status !== 'offline');
  }
  const visible = (i: number) => supportsTab(caps, i);
  useEffect(() => {
    if (!target) return;
    let live = true;
    check(true);
    request<Capabilities>('getGroupCapabilities', target)
      .then((data) => {
        if (!live) return;
        setProfile(data);
        if (!supportsTab(data, tab) && !requestsOnly && !chatClose) select(9);
      })
      .catch((e) => {
        if (live) {
          setProfile(undefined);
          notify(String(e));
        }
      }).finally(() => { if (live) check(false); });
    return () => {
      live = false;
    };
  }, [target, capRevision]);
  const [legacy, setLegacy] = useState<{ account: string; items: { groupId: string; imported: boolean }[] }>();
  const account = JSON.stringify([target?.platform, target?.botId]);
  const checkLegacy = !chatClose && visible(10) && (tab === 0 || tab === 11 || tab === 10 || !visible(0));
  useEffect(() => {
    if (!target || !checkLegacy) return;
    let live = true;
    request<{ items: { groupId: string; imported: boolean }[] }>('listLegacyGroups', { platform: target.platform, botId: target.botId })
      .then(({ items }) => { if (live) setLegacy({ account, items }); })
      .catch(e => { if (live) notify(String(e)); });
    return () => { live = false; };
  }, [account, checkLegacy]);
  const oldGroups = legacy?.account === account ? legacy.items : [];
  const navigation = sections.map(section => ({
    ...section, ids: section.ids.filter(i => visible(i) && (i !== 10 || oldGroups.length > 0))
  })).filter(section => section.ids.length);
  const currentSection = navigation.find(section => section.ids.includes(tab));
  const matched = groups.filter((g) => (label(g) + ' ' + (g.name || '')).toLowerCase().includes(search.trim().toLowerCase()));
  const active = groups.find((g) => target && label(g) === label(target));
  const dirty = !!draft && JSON.stringify(saved?.rules) !== JSON.stringify(draft);
  const guard = useDraft(dirty || busy);
  async function request<T>(method: string, input: unknown): Promise<T> {
    const res = await fetch('./api/groups/' + method, {
      method: 'POST',
      headers: { 'X-Panel-Session': sessionId, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(35000)
    });
    const body = await res.json();
    if (!res.ok) throw Error(body.message || '操作失败');
    if (method === 'knownGroups' && inboxAccount)
      return body.data.filter((g: Room) => g.platform === inboxAccount.platform && String(g.botId) === inboxAccount.botId);
    return body.data;
  }
  useEffect(() => {
    let live = true;
    if (chatClose) return;
    request<Room[]>('knownGroups', {})
      .then((arr) => {
        if (live) {
          setGroups(arr);
          choose(current => current ?? arr[0]);
        }
      })
      .catch((e) => notify(String(e)))
      .finally(() => {
        if (live && !target) load(false);
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!target) return;
    let live = true;
    load(true);
    // Keep the current form and filter controls mounted during refresh.
    reasonFor('');
    const sourceTab=tab===11?0:tab;
    if (sourceTab >= 4 || !permitted('groups.' + methods[sourceTab])) {
      load(false);
      return;
    }
    request<Snapshot & Page>(methods[sourceTab], { ...target, ...(state ? { state } : {}), limit: 20, offset: page * 20 })
      .then((data) => {
        if (!live) return;
        if (!sourceTab) {
          snapshot(data);
          set(data.rules);
        } else {
          setRecordKey(queryKey);
          list(old=>({...data,items:appendRows(old?.items,data.items,page*20)}));
        }
      })
      .catch((e) => {
        if (live) {
          if (!page) list(undefined);
          set(undefined);
          snapshot(undefined);
          notify(String(e));
        }
      })
      .finally(() => {
        if (live) load(false);
      });
    return () => {
      live = false;
    };
  }, [target, tab, page, revision, state]);
  function move(g: Group, t: number, refresh = false) {
    const same = target && label(target) === label(g);
    if (same && tab === t && !refresh) return;
    if (busy || (chatClose && label(g) !== label(initialGroup!))) return;
    void guard(() => {
      notify('');
      if (refresh) {
        refreshCapabilities(n => n + 1);
        request<Room[]>('knownGroups', {})
          .then(setGroups)
          .catch((e) => notify(String(e)));
        go(0);
        reload(n => n + 1);
        return;
      }
      if (!same) {
        changeGroup?.(g);
        choose(g);
        find('');
      }
      list(undefined);
      set(undefined);
      snapshot(undefined);
      select(t);
      filter('');
      identify('');
      go(0);
    })();
  }
  async function restart(userId: string) {
    if (
      !target ||
      !userId ||
      busy ||
      !(await ask({
        title: '重新发起验证',
        description: label(target) + ' · ' + userId + '。原题将失效，成员会收到新题。',
        action: '确认发题',
        destructive: true
      }))
    )
      return;
    wait(true);
    try {
      const result = await request<{ state: string }>('restartVerification', { ...target, userId, confirm: true });
      notify(result.state === 'pending' ? '验证题已发出' : '请人工复核发题结果');
      filter('');
      go(0);
      reload((x) => x + 1);
    } catch (e) {
      notify(String(e));
    } finally {
      wait(false);
    }
  }
  async function save() {
    if (!target || !draft || !saved || !dirty || busy) return;
    if (
      !(await ask({
        title: '保存分群配置',
        description:
          label(target) +
          '。' +
          replyConflicts(panel.responses, [], groupReplies([draft])).join('') +
          (draft.verify && draft.penalty === 'kick' ? '验证失败会尝试移出成员。' : '') +
          (draft.autoApprove ? '启用本地审批后，白名单内的新申请可能自动通过。' : '') +
          (draft.blacklist.some(Boolean) ? '黑名单将拒绝后续申请。' : '') +
          (draft.interaction && !saved.rules.interaction ? '从现在开始汇总本群发言，群内成员可使用已开启的互动指令。' : '') +
          (draft.interaction?kinds.filter(k=>draft[k].enabled&&draft[k].automatic).map(k=>titles[k]+'将在'+(k==='weekly'?'每周'+'一二三四五六日'[draft[k].day-1]:k==='monthly'?'每月'+draft[k].day+'日':'每天')+draft[k].time+'推送至本群。').join(''):'')+
          (draft.chat ? '已授权成员可以使用聊天管理指令。' : '') +
          (draft.guard ? '自动群管将按新规则执行。' : '') +
          (!draft.verify && saved.rules.verify ? '将取消本群未完成的验证。' : ''),
        action: '确认保存',
        destructive: draft.guard || draft.penalty === 'kick'
      }))
    )
      return;
    wait(true);
    notify('');
    try {
      const value = await request<Snapshot>('updateGroupRules', {
        ...target,
        patch: {
          ...draft,
          allow: draft.allow.map((v) => v.trim()).filter(Boolean),
          admins: draft.admins.map((v) => v.trim()).filter(Boolean),
          blacklist: draft.blacklist.map((v) => v.trim()).filter(Boolean),
          words: draft.words.map((v) => v.trim()).filter(Boolean),
          exempt: draft.exempt.map((v) => v.trim()).filter(Boolean)
        },
        revision: saved.revision,
        confirm: true
      });
      snapshot(value);
      set(value.rules);
      notify('本群配置已保存');
      if (permitted('view.events')) await refreshPanel('state', undefined);
    } catch (e) {
      notify(String(e));
    } finally {
      wait(false);
    }
  }
  async function resolve(row: Page['items'][number], yes: boolean) {
    const join = tab === 1,
      action = join ? (yes ? '同意入群' : '拒绝申请') : yes ? '人工放行' : '取消验证';
    if (
      !target ||
      busy ||
      !(await ask({
        title: action,
        description:
          label(target) +
          ' · ' +
          row.name +
          '（' +
          row.userId +
          '）' +
          (!join && !yes ? '，不会移出成员' : '') +
          (join && !yes && reason ? ' · ' + reason : ''),
        action,
        destructive: !yes
      }))
    )
      return;
    wait(true);
    notify('');
    try {
      const result = await request<{ state: string }>(join ? 'decideJoinRequest' : 'reviewVerification', {
        ...target,
        id: row.id,
        confirm: true,
        ...(join ? { approve: yes, reason: yes ? '' : reason } : { accept: yes })
      });
      notify(states[result.state]);
      if (join) setGroups(await request<Room[]>('knownGroups', {}));
      reload((x) => x + 1);
    } catch (e) {
      notify(String(e));
    } finally {
      wait(false);
    }
  }
  const toggle = (
    key: 'interaction'|'annualGroup'|'annualPersonal'|'interactionMenu'|'activityRanking'|'memberProfile'|'publicRanking'|'personalStats'|'groupOverview'|'welcomeMention' | 'muteDuring' | 'ownerApproval' | 'autoApprove' | 'chat' | 'guard' | 'notify' | 'verify',
    title: string
  ) => (
    <label className="rule-toggle">
      <Checkbox checked={draft![key]} onInput={(e) => set({ ...draft!, [key]: e.currentTarget.checked })} />
      {title}
    </label>
  );
  const number = (key: keyof Rules, title: string, min: number, max: number) => (
    <label className='grid gap-1'>
      {title}
      <Input
        type='number'
        min={min}
        max={max}
        value={String(draft![key])}
        onInput={(e) => set({ ...draft!, [key]: e.currentTarget.valueAsNumber })}
      />
    </label>
  );
  const content = (
    <div className="stack group-workspace">
      {target && !requestsOnly && !chatClose && <h2 className="section-heading">{currentSection?.title || tabs[tab]}</h2>}
      <Card>
        <div className='room-heading'>
          <div className='min-w-0'>
            <h2 className='break-all'>{active?.name || target?.groupId || (requestsOnly ? '选择群聊查看入群申请' : '选择管理群聊')}</h2>
            <small className='break-all'>
              {target ? label(target) + (chatClose?'':' · ') : ''}
              {!chatClose && <>{groups.length} 个已知群 · {active?.pending || 0} 条待审</>}
            </small>
          </div>
          {!chatClose && <Button disabled={busy} variant="outline" aria-haspopup="dialog" onClick={()=>switchRoom(true)}>切换群聊</Button>}
          {back && <Button variant='outline' disabled={busy} onClick={back}>返回群列表</Button>}
          {target && !chatClose && (
            <Button disabled={busy || checking || loading} onClick={() => move(target, tab, true)}>
              刷新本群
            </Button>
          )}
        </div>
        {!chatClose && <fieldset disabled={busy} className='grid min-w-0 gap-3 mt-3 border-0 m-0 p-0'>
          {switching && <DialogContent title="切换群聊" close={()=>switchRoom(false)}>
          {groups.length > 0 && (
            <div className='grid gap-2 sm:grid-cols-2 min-w-0'>
              <Input
                aria-label='搜索群聊'
                placeholder='搜索群名或群 ID'
                value={search}
                onInput={(e) => find(e.currentTarget.value)}
              />
              <NativeSelect
                aria-label='选择群聊'
                className='w-full max-w-full'
                value={matched.findIndex((g) => target && label(g) === label(target))}
                onChange={(e) => {
                  const g = matched[Number(e.currentTarget.value)];
                  if (g) { switchRoom(false); move(g, tab); }
                }}
              >
                <option value='-1' disabled>
                  {matched.length ? '选择已知群聊' : '无匹配群聊'}
                </option>
                {matched.map((g, i) => (
                  <option key={i} value={i}>
                    {g.name ? g.name + ' · ' : ''}
                    {label(g)}
                    {g.pending ? '（待审 ' + g.pending + '）' : ''}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}

            <div className='grid gap-2 mt-3'>
              <label>群 ID
                <Input value={manual.groupId} onInput={e => fill({ ...manual, groupId: e.currentTarget.value.trim() })} />
              </label>
            </div>
            <Button className='mt-3' disabled={!manual.platform || !manual.botId || !manual.groupId} onClick={() => {switchRoom(false); move(manual, requestsOnly ? 1 : 0);}}>
              载入群聊
            </Button>
          </DialogContent>}
          {!chatClose && caps && (
            <div className='flex flex-wrap items-center gap-2 text-sm'>
              <strong>{caps.protocol}</strong>
              <span>
                {!caps.online
                  ? '离线或账号不唯一'
                  : !feature('rules')
                  ? '仅资料查询'
                  : ({ owner: '机器人 · 群主', admin: '机器人 · 管理员', member: '机器人 · 普通成员' } as Record<string, string>)[caps.role] ||
                    '机器人权限待核实'}
              </span>
              <Button variant='ghost' disabled={busy || checking} onClick={() => refreshCapabilities(n => n + 1)}>
                刷新能力
              </Button>
            </div>
          )}
          {!chatClose && !requestsOnly && target && (
            <>
              <Pane inline={!!chatClose}><div role='group' aria-label='群管理功能' className='grid grid-cols-2 gap-1 rounded-surface bg-muted p-1 sm:grid-cols-3 xl:grid-cols-6'>
                {navigation.map(({ title, ids, icon: Icon }) => (
                  <Button key={title} disabled={busy} className='px-1 text-sm' aria-pressed={ids.includes(tab)}
                    variant={ids.includes(tab) ? 'selected' : 'ghost'} onClick={() => { if (!ids.includes(tab)) move(target, ids[0]); }}>
                    <Icon />{ids.length === 1 && ids[0] === 2 ? '验证记录' : title}
                  </Button>
                ))}
              </div></Pane>
              {currentSection && currentSection.ids.length > 1 && (
                <div className='flex flex-wrap items-center gap-2'>
                  {currentSection.ids.filter(i => i !== 10).map(i => (
                    <Button key={i} variant={tab === i ? 'selected' : 'ghost'} aria-pressed={tab === i}
                      onClick={() => move(target, i)}>{tabs[i]}</Button>
                  ))}
                  {currentSection.ids.includes(10) && (
                    <>
                      <Button variant='outline' onClick={() => move(target, 10)}>旧版迁移</Button>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </fieldset>}
      </Card>
      {chatClose && caps && !visible(tab) && <small>当前机器人或操作账号无法使用此功能。</small>}
      {requestsOnly && target && caps && !visible(1) && <p>此群暂不可查看入群申请</p>}
      {message && <p role='status'>{message}</p>}
      {(loading || (checking && !caps)) && !draft && !records && <Loading>正在读取群管数据…</Loading>}
      {target && visible(0) && tab === 0 && draft && !permitted('groups.updateGroupRules') && (
        <Card>
          <h2>分群配置</h2>
          <pre className='whitespace-pre-wrap break-all'>{JSON.stringify(draft, null, 2)}</pre>
        </Card>
      )}
      {target && visible(0) && tab === 0 && draft && permitted('groups.updateGroupRules') && (
        <fieldset className='stack min-w-0 border-0 m-0 p-0' disabled={busy || loading}>
          {feature('verification') && (
            <>
              <Card>
                <h2>入群与离群</h2>
                <div className='grid gap-3 mt-3'>
                  {feature('channels') && permitted('groups.listGroupChannels') && (
                    <DeliveryChannel
                      key={label(target)}
                      group={target}
                      request={request}
                      value={draft.channelId}
                      set={(channelId) => set({ ...draft, channelId })}
                    />
                  )}
                  {feature('approval') && toggle('notify', '收到申请时在群内通知')}
                  {feature('approval') && draft.notify && (
                    <label>
                      申请通知模板
                      <Textarea rows={4} maxLength={2000} value={draft.requestTemplate ?? ''} onInput={(e) => set({ ...draft, requestTemplate: e.currentTarget.value })} />
                      <small>留空使用默认通知。群内所有成员可见，请谨慎使用验证消息和问答。支持 {'{name} {openid} {openid8} {verify} {qa} {source} {risk} {bot}'}。</small>
                    </label>
                  )}
                  {feature('approval') && toggle('ownerApproval', '聊天审批仅限群主或机器人主人')}
                  {can('welcomeMention') && toggle('welcomeMention', '欢迎或验证成功时提及新成员')}
                  {(['welcome', 'leave'] as const).map((k, i) => (
                    <label key={k}>
                      {i ? '离群提示' : '欢迎语'}
                      <Textarea rows={2} maxLength={500} value={draft[k]} onInput={(e) => set({ ...draft, [k]: e.currentTarget.value })} />
                    </label>
                  ))}
                  <small>
                    留空不发送。可用 {'{user}'} 表示昵称，{'{id}'} 表示成员 ID。启用验证后，答对才发送欢迎语。
                  </small>
                </div>
              </Card>
              <Card>
                <div className='grid gap-3'>
                  {toggle('verify', '启用入群验证')}
                  {draft.verify && (
                    <>
                      <p>新成员需回复「入群验证」和随机字符。{can('buttons') ? '也可依次点选按钮。' : ''}只统计格式正确的答题消息。</p>
                      <div className='grid gap-3 sm:grid-cols-3'>
                        {number('timeout', '验证时限（秒）', 30, 86400)}
                        {number('attempts', '可答次数', 1, 20)}
                        {number('delaySeconds', '延迟发题（秒）', 0, 300)}
                        {can('buttons') && number('choiceCount', '按钮数量', 4, 12)}
                        {number('choiceTargets', '答案长度', 1, 4)}
                        {number('reminder', '提前提醒（秒，0 关闭）', 0, 86399)}
                      </div>
                      <div>
                        验证字符集
                        <div className='actions flex-wrap'>
                          {Object.entries({ upper: '大写字母', lower: '小写字母', digit: '数字', cn: '汉字' }).map(([k, v]) => (
                            <label className='flex items-center gap-2'>
                              <Checkbox
                                checked={draft.choiceSets.includes(k)}
                                onInput={(e) =>
                                  set({
                                    ...draft,
                                    choiceSets: e.currentTarget.checked ? [...draft.choiceSets, k] : draft.choiceSets.filter((x) => x !== k)
                                  })
                                }
                              />
                              {v}
                            </label>
                          ))}
                        </div>
                      </div>
                      {can('buttons') && toggle('muteDuring', '按钮题送达后临时禁言，已有禁言或状态未知时跳过')}
                      <Button variant="outline" aria-haspopup="dialog" onClick={()=>editValidation({...draft})}>自定义验证消息</Button>
                      {validation && <DialogContent title="自定义验证消息" close={()=>editValidation(undefined)}>
                        <NativeSelect aria-label="验证阶段" value={prompt} onChange={e=>selectPrompt(Number(e.currentTarget.value))}>
                          {['验证题','验证成功','即将超时','超时移出后','答错移出后'].map((title,i)=><option key={i} value={i}>{title}</option>)}
                        </NativeSelect>
                        <small>留空使用默认行为。支持 {'{user} {id} {group} {answer} {time} {left} {remaining}'}。</small>
                        {(['choicePrompt', 'successText', 'remindText', 'timeoutText', 'failKickText'] as const).map((key,i)=>i===prompt && (
                          <Textarea key={key} aria-label="验证消息" rows={4} maxLength={500}
                            value={validation[key]} onInput={e=>editValidation({...validation,[key]:e.currentTarget.value})}/>
                        ))}
                        <Button variant="default" onClick={()=>{set(validation);editValidation(undefined);}}>应用到草稿</Button>
                      </DialogContent>}
                      <label>
                        超时或次数用尽
                        <NativeSelect value={draft.penalty} onChange={(e) => set({ ...draft, penalty: e.currentTarget.value })}>
                          <option value='review'>转人工复核</option>
                          {feature('kick') && <option value='kick'>移出群聊</option>}
                        </NativeSelect>
                      </label>
                    </>
                  )}
                </div>
              </Card>
            </>
          )}
          <Card>
            <div className='grid gap-3'>
              {toggle('guard', '启用自动群管')}
              {draft.guard && (
                <>
                  <label>
                    违禁词（每行一个）
                    <Textarea
                      rows={4}
                      value={draft.words.join('\n')}
                      onInput={(e) => set({ ...draft, words: e.currentTarget.value.split('\n') })}
                    />
                  </label>
                  <div className='grid gap-3 sm:grid-cols-2'>
                    {feature('mute') && number('wordMute', '违禁词禁言秒数', 0, 2592000)}
                    {feature('mute') && number('floodMute', '刷屏禁言秒数', 0, 2592000)}
                    {number('floodSeconds', '统计窗口（秒）', 1, 120)}
                    {number('floodCount', '窗口允许条数（0 关闭）', 0, 100)}
                  </div>
                  <small>{feature('mute') ? '禁言秒数填 0 仅警告。' : '本平台自动群管仅发送警告。'}同一成员每 60 秒最多处置一次。</small>
                </>
              )}
              <label>
                验证与自动群管豁免 ID（每行一个）
                <Textarea value={draft.exempt.join('\n')} onInput={(e) => set({ ...draft, exempt: e.currentTarget.value.split('\n') })} />
              </label>
            </div>
          </Card>
          <Card>
            <h2>本群权限与黑名单</h2>
            <div className='grid gap-3 mt-3'>
              {feature('approval') && (
                <>
                  {toggle('autoApprove', '自动通过本群白名单申请')}
                  <label>
                    审批白名单 ID（每行一个）
                    <Textarea value={draft.allow.join('\n')} onInput={(e) => set({ ...draft, allow: e.currentTarget.value.split('\n') })} />
                  </label>
                  <small>只处理收到的新申请，黑名单优先，有风险提示的申请留待人工处理。{feature('policy') ? '平台审批独立生效。' : ''}</small>
                </>
              )}
              {toggle('chat', '开启聊天管理指令')}
              <small>
                群内始终可发送 /柠檬管理帮助 查看指令，开启后可使用其他管理指令。
                {feature('legacy')
                  ? '群主、机器人主人、平台管理员和下方授权成员可执行管理操作。'
                  : '可核实的群主、机器人主人和本群授权成员可使用管理指令。'}
                授权仅在本群有效。
              </small>
              <label>
                本群管理员 ID（每行一个）
                <Textarea value={draft.admins.join('\n')} onInput={(e) => set({ ...draft, admins: e.currentTarget.value.split('\n') })} />
              </label>
              {feature('approval') && (
                <>
                  <label>
                    本地黑名单 ID（每行一个）
                    <Textarea
                      value={draft.blacklist.join('\n')}
                      onInput={(e) => set({ ...draft, blacklist: e.currentTarget.value.split('\n') })}
                    />
                  </label>
                  <small>
                    拒绝后续入群申请。{feature('kick') ? '重新入群时尝试移出。保存名单不会立即踢人。' : ''}
                    {feature('blacklist') ? '也不会修改平台黑名单。' : ''}
                  </small>
                </>
              )}
            </div>
          </Card>
          <ReplyWarnings state={panel} groups={groupReplies([draft])} rules={[]} />
          <div className='row footer saveBar'>
            <small>{dirty ? '有未保存的修改' : '已读取版本 ' + saved?.revision}</small>
            <div className='actions'>
              <GroupDiagnosis target={target} />
              <Allowed action='groups.updateGroupRules'>
                <Button variant='default' disabled={!dirty} onClick={save}>
                  保存分群配置
                </Button>
              </Allowed>
            </div>
          </div>
        </fieldset>
      )}
      {target && visible(11) && tab===11 && draft && saved && <>
        <Card>
          <h2>群聊互动</h2>
          <p>仅对当前群生效。开启后从收到的群消息开始统计，无需开启管理指令。</p>
          <fieldset disabled={busy || !permitted('groups.updateGroupRules')} className='grid gap-3 border-0 p-0 m-0 mt-3 min-w-0'>
            {toggle('interaction','启用本群互动与发言统计')}
            {draft.interaction && <>
              {feature('channels') && <>
                <small>只在选定的文字频道统计和回复。此选择与入群通知共用，换频道后独立统计。</small>
                {permitted('groups.listGroupChannels') && <DeliveryChannel key={label(target)} group={target} request={request} value={draft.channelId} set={channelId=>set({...draft,channelId})}/>}
              </>}
              <div className='grid gap-3 sm:grid-cols-3'>
                {toggle('interactionMenu','/柠檬互动 · 本群菜单')}
                {toggle('activityRanking','/柠檬活跃榜 · 持续参与')}
                {toggle('memberProfile','/柠檬我的群名片 · 个人足迹')}
                {toggle('publicRanking','/柠檬发言榜 · 公开排名')}
                {toggle('personalStats','/柠檬我的发言 · 本人查询')}
                {toggle('annualGroup','/柠檬群年度报告 · 全群回顾')}
                {toggle('annualPersonal','/柠檬我的年度报告 · 本人回顾')}
                {toggle('groupOverview','/柠檬群概况 · 群聊汇总')}
              </div>
              {(draft.annualGroup||draft.annualPersonal)&&<small>开启任一年度报告后，按成员保存本年与前两个自然年的发言计数，自动归档仍在库的小时统计。个人报告仅本人可发起，回复群内可见。支持今年、去年、前年或四位年份。</small>}
              {draft.activityRanking&&<small>活跃榜按活跃天数、发言覆盖的小时数、消息量依次排序。活跃榜与群名片默认展示近 7 天。</small>}
              {draft.interactionMenu&&<small>菜单仅显示本群已启用的查询及报表。至少启用一项查询或报表。</small>}
              <div className='grid gap-3 sm:grid-cols-2'>
                {number('interactionZone','时区偏移（UTC 小时）',-12,14)}
                {number('rankingSize','每页排行人数',3,10)}
              </div>
              <GroupReports draft={draft} set={set}/>
              <small>按当地自然日统计，周一为每周起点。消息含指令，排除已识别的机器人。小时明细保留 90 天，不保存聊天正文。</small>
              <small>回复在群内可见。{(draft.publicRanking||draft.activityRanking)&&<>发送 /柠檬{draft.publicRanking?'发言榜':'活跃榜'} 退出 可同时隐藏两个公开榜的排名，发送 /柠檬{draft.publicRanking?'发言榜':'活跃榜'} 加入 恢复。退出不影响群汇总。</>}</small>
            </>}
            <Allowed action='groups.updateGroupRules'><Button variant='default' disabled={!dirty} onClick={save}>保存分群配置</Button></Allowed>
          </fieldset>
        </Card>
        {saved.rules.interaction && !dirty && permitted('groups.getGroupReport') && <ReportPreview key={label(target)+'-'+saved.revision} group={target} rules={saved.rules}/>}
        <ReportDelivery key={label(target)+"-"+saved.revision} group={target} rules={saved.rules} revision={saved.revision} request={request} dirty={dirty}/>
        {saved.rules.interaction && saved.rules.annualGroup && permitted("groups.getGroupAnnualReport") && <AnnualStats key={label(target)+"-"+saved.revision} group={target} request={request}/>}
        {saved.rules.interaction && permitted('groups.getGroupInteraction') && <InteractionStats key={label(target)+'-'+saved.revision} group={target} request={request} ranking={saved.rules.publicRanking}/>}
      </>}
      {target && caps && visible(tab) && (tab === 9 || tab === 10) && (
        <GroupExtras
          compactAdmin={!!chatClose}
          chatSection={chatSection}
          initialUser={initialUser}
          key={label(target) + tab + '-' + revision}
          group={target}
          caps={caps}
          migrate={tab === 10}
          legacyGroups={oldGroups}
          request={request}
          busy={busy}
          wait={wait}
          move={move}
          refresh={() => request<Room[]>('knownGroups', {}).then(setGroups)}
        />
      )}
      {!chatClose && target && tab === 9 && visible(8) && (
        <DetailView title="手动发送群消息" key={label(target) + revision}>
          <GroupInsights approval={!!feature('approval')} group={target} tab={8} request={request} wait={wait} busy={busy} />
        </DetailView>
      )}
      {chatClose && target && tab === 8 && visible(8) && <GroupInsights approval={!!feature('approval')} group={target}
        tab={8} request={request} wait={wait} busy={busy}/>}
      {target && visible(tab) && [6, 7, 12].includes(tab) && (
        <GroupInsights
          approval={!!feature('approval')}
          key={label(target) + tab + '-' + revision}
          group={target}
          tab={tab}
          request={request}
          wait={wait}
          busy={busy}
        />
      )}
      {target && visible(tab) && tab >= 4 && tab < 6 && (
        <MemberTools key={label(target) + tab + '-' + revision} group={target} cleanup={tab === 4} request={request} wait={wait} busy={busy} />
      )}
      {target && visible(tab) && tab < 4 && records && (
        <Card>
          <div className='row'>
            <h2>
              {tabs[tab]} · {matching ? records.total : '…'}
            </h2>
            <NativeSelect
              aria-label='筛选记录状态'
              value={state}
              disabled={busy}
              onChange={(e) => {
                go(0);
                filter(e.currentTarget.value);
              }}
            >
              <option value=''>全部状态</option>
              {(tab === 1
                ? ['pending', 'approved', 'rejected', 'unconfirmed', 'expired', 'filtered']
                : tab === 2
                ? ['scheduled', 'pending', 'review', 'passed', 'cancelled', 'left', 'removed']
                : ['confirmed', 'unconfirmed', 'skipped']
              ).map((x) => (
                <option value={x}>{states[x]}</option>
              ))}
            </NativeSelect>
          </div>
          {(tab===1||tab===3) && <div className="record-tabs">
            {(tab===1?['','pending','approved','rejected']:['','confirmed','unconfirmed','skipped']).map(key=>
              <button key={key} disabled={busy} aria-pressed={state===key} onClick={()=>{go(0);filter(key)}}>{key?states[key]:'全部'}</button>)}
          </div>}
          {tab === 1 && can('syncRequests') && (
            <Allowed action='groups.syncJoinRequests'>
              <Button
                disabled={busy}
                onClick={async () => {
                  wait(true);
                  try {
                    const data = await request<{ inserted: number; total: number }>('syncJoinRequests', target);
                    notify('平台返回 ' + data.total + ' 条，新增 ' + data.inserted + ' 条。未触发自动审批。');
                    setGroups(await request<Room[]>('knownGroups', {}));
                    reload((x) => x + 1);
                  } catch (e) {
                    notify(String(e));
                  } finally {
                    wait(false);
                  }
                }}
              >
                补录平台申请
              </Button>
            </Allowed>
          )}
          {tab === 1 && permitted('groups.decideJoinRequest') && target.platform !== 'douyin' && (
            <label>
              拒绝理由（可选，审批时核对）
              <Input disabled={busy} maxLength={200} value={reason} onInput={(e) => reasonFor(e.currentTarget.value)} />
            </label>
          )}
          {tab === 2 && permitted('groups.restartVerification') && (can('directory') || can('roomMember')) && (
            <div className='grid sm:grid-cols-[1fr_auto] gap-2 my-3'>
              <Input aria-label='需重新验证的成员 ID' placeholder='输入需重新验证的成员 ID' value={verifyId} onInput={(e) => identify(e.currentTarget.value.trim())} />
              <Allowed action='groups.restartVerification'>
                <Button disabled={busy || !verifyId} onClick={() => restart(verifyId)}>
                  重新发题
                </Button>
              </Allowed>
            </div>
          )}
          {!matching && <Loading>正在读取记录…</Loading>}
          {matching && !records.items.length && <Empty>本群暂无记录</Empty>}
          {matching && <WindowRows scope={"GroupAdminrecords.items:"+(queryKey)} estimate={90} rows={records.items} render={(r) => (
            <div key={r.id} className='py-4 border-b break-words'>
              <div className='row'>
                <b>
                  {r.name} · {r.userId}
                </b>
                <Badge variant='secondary'>{states[r.state] || r.state}</Badge>
              </div>
              <p>
                {r.detail} {r.reason}{' '}
                {r.action &&
                  ({
                    verifyMute: '验证临时禁言',
                    recall: '撤回',
                    unmute: '解禁',
                    ban: '平台拉黑',
                    unban: '平台解除拉黑',
                    muteAll: '全员禁言',
                    unmuteAll: '解除全员禁言',
                    warn: '警告',
                    kick: '移出',
                    mute: '禁言'
                  }[r.action] ||
                    r.action)}{' '}
                {r.seconds ? r.seconds + ' 秒' : ''}
              </p>
              <small>
                {new Date(r.createdAt).toLocaleString()} {r.actor && ' · ' + r.actor}{' '}
                {r.state === 'pending' && r.expiresAt > 0 && ' · 截止 ' + new Date(r.expiresAt).toLocaleString()}{' '}
                {tab === 2 && r.state === 'pending' && ' · 剩余 ' + r.remaining + ' 次'}
              </small>
              {permitted(tab === 1 ? 'groups.decideJoinRequest' : 'groups.reviewVerification') &&
                ((tab === 1 && feature('approval')?.status !== 'denied' && caps?.online && r.state === 'pending') ||
                  (tab === 2 && ['scheduled', 'pending', 'review'].includes(r.state))) && (
                  <div className='actions mt-2'>
                    <Button disabled={busy || loading} onClick={() => resolve(r, true)}>
                      {tab === 1 ? '同意入群' : '人工放行'}
                    </Button>
                    <Button disabled={busy || loading} onClick={() => resolve(r, false)}>
                      {tab === 1 ? '拒绝申请' : '取消验证'}
                    </Button>
                  </div>
                )}
            </div>
          )}/>}
          {matching && (page+1)*20<records.total && records.items.length>page*20 && <More token={page} paused={busy||loading} load={()=>go(page+1)}/>}
        </Card>
      )}
    </div>
  );
  if (!chatClose) return content;
  const closePanel = guard(chatClose);
  const title = chatSection ? chatSections[chatSection] : tabs[initialTab];
  return <DialogSurface aria-label={title} className="qq-float qq-group-console" close={() => { if (!busy) void closePanel(); }}>
    <header className="room-head">
      <b>{title}</b>
      <Button variant="ghost" disabled={busy} onClick={closePanel}>返回聊天</Button>
    </header>
    {content}
  </DialogSurface>;
}

type Plan = {
  id: string;
  total: number;
  expiresAt: number;
  since: number;
  items: { userId: string; name: string; joinedAt: number; lastSeen: number }[];
};
type Blocked = { next: string; items: { userId: string; name: string; bannedAt: string }[] };
function MemberTools({
  group,
  cleanup,
  request,
  wait,
  busy
}: {
  group: Group;
  cleanup: boolean;
  request: <T>(method: string, input: unknown) => Promise<T>;
  wait: (busy: boolean) => void;
  busy: boolean;
}) {
  const { can: permitted } = useConsole();
  const platformAccess = (action: string) => permitted('groups.platformAction') || permitted('groups.platformAction.' + action);
  const ask = useConfirm();
  const [days, change] = useState(30),
    [plan, preview] = useState<Plan>(),
    [status, report] = useState(''),
    [blocked, list] = useState<Blocked>(),
    [user, fill] = useState('');
  async function run(task: () => Promise<void>) {
    if (busy) return;
    wait(true);
    report('');
    try {
      await task();
    } catch (e) {
      report(String(e));
    } finally {
      wait(false);
    }
  }
  async function finish(execute: boolean) {
    if (!plan) return;
    if (
      execute &&
      !(await ask({
        title: '确认移出 ' + plan.items.length + ' 名成员',
        description: label(group) + '。确认后将逐人复核并移出符合条件的成员，无法撤销。',
        action: '确认移出',
        destructive: true
      }))
    )
      return;
    preview(undefined);
    const r = await request<{ items: { userId: string; state: string }[] }>('resolveCleanup', {
      ...group,
      id: plan.id,
      execute,
      confirm: true
    });
    report(execute ? r.items.map((x) => x.userId + ' ' + (states[x.state] || x.state)).join(' · ') : '已取消清理');
  }
  async function read(after = '') {
    const batch=await request<Blocked>('listPlatformBlacklist', { ...group, after });
    list(old=>({...batch,items:appendRows(old?.items,batch.items,after ? old?.items.length??0 : 0,x=>x.userId)}));
  }
  async function act(userId: string, ban: boolean) {
    const title = ban ? '移出并加入 QQ 黑名单' : '解除 QQ 平台拉黑';
    if (!(await ask({ title, description: label(group) + ' · ' + userId, action: '确认操作', destructive: ban }))) return;
    const r = await request<{ state: string }>('platformAction', {
      ...group,
      userId,
      action: ban ? 'ban' : 'unban',
      requestId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
      confirm: true
    });
    report(states[r.state] || r.state);
    fill('');
    list(undefined);
  }
  return (
    <Card>
      <fieldset disabled={busy} className='grid gap-3 min-w-0 border-0 m-0 p-0'>
        {cleanup ? (
          <>
            <h2>清理未发言成员</h2>
            <small>需启用 activity。只列出统计开始后入群且身份明确的普通成员。每批最多 20 人，确认前再次核对。0 天表示从未发言。</small>
            <label>
              未发言天数
              <Input
                type='number'
                min={0}
                max={3650}
                value={days}
                onInput={(e) => {
                  change(e.currentTarget.valueAsNumber);
                  preview(undefined);
                }}
              />
            </label>
            <Allowed action='groups.previewCleanup'>
              <Button
                disabled={!Number.isInteger(days)}
                onClick={() =>
                  run(async () => {
                    preview(undefined);
                    preview(await request<Plan>('previewCleanup', { ...group, days }));
                  })
                }
              >
                生成清理预览
              </Button>
            </Allowed>
            {plan && (
              <>
                <p>
                  符合条件 {plan.total} 人，本批 {plan.items.length} 人
                </p>
                <small>
                  统计起点 {new Date(plan.since).toLocaleString()} · 有效至 {new Date(plan.expiresAt).toLocaleTimeString()}
                </small>
                {plan.items.map((x) => (
                  <div key={x.userId} className='break-all'>
                    {x.name} · {x.userId}
                    <br />
                    <small>
                      入群 {new Date(x.joinedAt).toLocaleString()} ·{' '}
                      {x.lastSeen ? '最后发言 ' + new Date(x.lastSeen).toLocaleString() : '未见发言'}
                    </small>
                  </div>
                ))}
                <div className='actions flex-wrap'>
                  <Allowed action='groups.resolveCleanup'>
                    <Button onClick={() => run(() => finish(false))}>取消清理</Button>
                  </Allowed>
                  <Allowed action='groups.resolveCleanup'>
                    <Button disabled={!plan.items.length} onClick={() => run(() => finish(true))}>
                      确认清理
                    </Button>
                  </Allowed>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <h2>QQ 平台黑名单</h2>
            <small>操作直接提交 QQ 平台。本地黑名单在分群配置中维护。</small>
            <Input aria-label='成员 ID' placeholder='成员 ID' value={user} onInput={(e) => fill(e.currentTarget.value)} />
            <div className='actions flex-wrap'>
              {platformAccess('ban') && (
                <Button disabled={!user.trim()} onClick={() => run(() => act(user.trim(), true))}>
                  移出并拉黑
                </Button>
              )}
              <Button onClick={() => run(() => read())}>读取平台名单</Button>
            </div>
            {blocked && !blocked.items.length && <Empty>平台黑名单为空</Empty>}
            {<WindowRows scope="GroupAdminblocked?.items" estimate={70} rows={blocked?.items ?? []} render={(x) => (
              <div key={x.userId} className='break-all'>
                {x.name} · {x.userId} {x.bannedAt}{' '}
                {platformAccess('unban') && <Button onClick={() => run(() => act(x.userId, false))}>解除拉黑</Button>}
              </div>
            )}/>}
            {blocked?.next && <More token={blocked.next} paused={busy} load={()=>run(()=>read(blocked.next))}/>}
          </>
        )}
        {status && (
          <p className='break-all' role='status'>
            {status}
          </p>
        )}
      </fieldset>
    </Card>
  );
}

type Speakers = { enabled: boolean; total: number; items: { name: string; userId: string; lastSeen: number; messages: number }[] };
type Policy = { id: string; enabled: boolean; shared: boolean; expiresAt: string; remark: string; whitelistCount: number };
type History = { enabled: boolean; userId: string; items: { at: number; name: string }[] };
function GroupInsights({
  approval,
  group,
  tab,
  request,
  wait,
  busy
}: {
  group: Group;
  approval: boolean;
  tab: number;
  request: <T>(method: string, input: unknown) => Promise<T>;
  wait: (busy: boolean) => void;
  busy: boolean;
}) {
  const ask = useConfirm(),
    { sessionId, cardViews } = useConsole();
  const [status, report] = useState(''),
    [days, change] = useState(7),
    [inactive, mode] = useState(false),
    [page, go] = useState(0),
    [data, list] = useState<Speakers>(),
    [id, fill] = useState(''),
    [history, show] = useState<History>(),
    [policy, read] = useState<Policy>(),
    [blob, preview] = useState<Blob>(),
    [image, setImage] = useState(''),
    [view, select] = useState(() => cardViews.find((v) => approval || !['requests', 'policy'].includes(v)) ?? '');
  // Only mounted views create object URLs, even if a slow response arrives after navigation.
  useEffect(() => {
    if (!blob) {
      setImage('');
      return;
    }
    const url = URL.createObjectURL(blob);
    setImage(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    report('');
    try {
      await fn();
    } catch (e) {
      report(String(e));
    } finally {
      wait(false);
    }
  }
  const rankingRequested = useRef(false);
  useEffect(() => {
    if(tab!==6)return;
    let active=true;
    request<Speakers>('listSpeakers',{ ...group,days,inactive:false,offset:0,limit:20 })
      .then(rows=>{if(active&&!rankingRequested.current)list(rows)})
      .catch(e=>{if(active&&!rankingRequested.current)report(String(e))});
    return ()=>{active=false};
  },[tab]);
  async function rank(isInactive: boolean, index = 0) {
    rankingRequested.current=true;
    if(!index) list(undefined);
    mode(isInactive);
    go(index);
    const batch=await request<Speakers>('listSpeakers', { ...group, days, inactive: isInactive, offset: index * 20, limit: 20 });
    list(old=>({...batch,items:appendRows(old?.items,batch.items,index*20)}));
  }
  async function nick(userId: string) {
    fill(userId);
    show(undefined);
    show(await request<History>('getNicknameHistory', { ...group, userId }));
  }
  async function update() {
    if (
      !policy ||
      !(await ask({
        title: policy.enabled ? '关闭 QQ 平台自动审批' : '开启 QQ 平台自动审批',
        description: label(group) + '。此操作直接修改 QQ 平台策略，平台可能先于本地规则处理申请。',
        action: '确认修改',
        destructive: true
      }))
    )
      return;
    read(undefined);
    read(await request<Policy>('setJoinPolicy', { ...group, id: policy.id, enabled: !policy.enabled, confirm: true }));
    report('平台已确认修改');
  }
  async function render() {
    preview(undefined);
    const r = await fetch('./api/groups/previewCard', {
      method: 'POST',
      headers: { 'X-Panel-Session': sessionId, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...group, days, view }),
      signal: AbortSignal.timeout(30000)
    });
    if (!r.ok) throw Error((await r.json()).message);
    preview(await r.blob());
  }
  async function send() {
    if (
      !(await ask({
        title: '发送群管卡片',
        description: label(group) + '。将按最新数据生成，群内所有成员均可看到。',
        action: '确认发送',
        destructive: false
      }))
    )
      return;
    const r = await request<{ mode: string; state: string }>('sendGroupCard', { ...group, view, days, confirm: true });
    report((states[r.state] || r.state) + ' · ' + (r.mode === 'buttons' ? '图片与按钮' : r.mode === 'image' ? '图片' : '文字'));
  }
  const windowInput = (
    <label>
      统计天数
      <Input
        type='number'
        min={1}
        max={3650}
        value={days}
        onInput={(e) => {
          change(e.currentTarget.valueAsNumber);
          list(undefined);
          preview(undefined);
        }}
      />
    </label>
  );
  return (
    <Card>
      <fieldset className='grid gap-3 min-w-0 border-0 m-0 p-0' disabled={busy}>
        {tab === 6 || tab === 12 ? (
          <>
            <h2>{tabs[tab]}</h2>
            {tab === 6 && (
            <Allowed action='groups.listSpeakers'>
              <small>发言榜按累计次数排序，天数筛选活跃成员。潜水榜只含有发言记录的人。需启用 activity。</small>
              {windowInput}
              <div className='actions flex-wrap'>
                <Button onClick={() => run(() => rank(false))}>发言榜</Button>
                <Button onClick={() => run(() => rank(true))}>潜水榜</Button>
              </div>
            </Allowed>
            )}
            {tab === 12 && (
            <Allowed action='groups.getNicknameHistory'>
              <label>
                成员 ID
                <Input
                  value={id}
                  onInput={(e) => {
                    fill(e.currentTarget.value);
                    show(undefined);
                  }}
                />
              </label>
              <Button disabled={!id.trim()} onClick={() => run(() => nick(id.trim()))}>
                查询昵称历史
              </Button>
            </Allowed>
            )}
            {history && (
              <section>
                <b>昵称历史 · {history.userId}</b>
                {!history.items.length && <p>{history.enabled ? '暂无昵称记录' : '未开启统计'}</p>}
                {history.items.map((x) => (
                  <p className='break-all'>
                    {x.name} · {x.at ? new Date(x.at).toLocaleString() : '旧版导入'}
                  </p>
                ))}
              </section>
            )}
            {data && (
              <>
                <h3>
                  {inactive ? '潜水榜' : '发言榜'} · {data.total} 人
                </h3>
                {!data.enabled && <small>统计已暂停</small>}
                {<WindowRows scope={"speakers"+inactive+days} rows={data.items} render={(x,i)=>(
                  <div className='row border-b py-2 break-all speaker-row' key={x.userId}>
                    <meter min={0} max={Math.max(1,...data.items.map(item=>item.messages))} value={x.messages} aria-label={x.name+' 发言次数'}/>
                    <div>
                      <b>
                        {i + 1}. {x.name} · {x.messages} 次
                      </b>
                      <p>
                        {x.userId} · {new Date(x.lastSeen).toLocaleString()}
                      </p>
                    </div>
                    <Allowed action='groups.getNicknameHistory'>
                      <Button onClick={() => run(() => nick(x.userId))}>查昵称</Button>
                    </Allowed>
                  </div>
                )}/>}
                {(page+1)*20<data.total && data.items.length>page*20 && <More token={page} paused={busy} load={()=>run(()=>rank(inactive,page+1))}/>}
              </>
            )}
          </>
        ) : tab === 7 ? (
          <>
            <h2>QQ 平台自动审批</h2>
            <small>本地审批白名单在分群配置中维护。平台策略可在机器人离线时生效。多群共享策略仅展示。</small>
            <Button
              onClick={() =>
                run(async () => {
                  read(undefined);
                  read(await request<Policy>('getJoinPolicy', group));
                })
              }
            >
              读取平台策略
            </Button>
            {policy && (
              <>
                <b>{policy.id ? (policy.enabled ? '已开启' : '已关闭') : '尚未创建'}</b>
                <p className='break-all'>
                  {policy.remark} {policy.id} · 平台白名单 {policy.whitelistCount} 人 {policy.expiresAt}
                </p>
                {policy.shared ? (
                  <p>多群共享，请在平台管理。</p>
                ) : (
                  <Allowed action='groups.setJoinPolicy'>
                    <Button onClick={() => run(update)}>{policy.enabled ? '关闭平台审批' : '开启平台审批'}</Button>
                  </Allowed>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <h2>选择发送内容</h2>
            <NativeSelect
              aria-label='选择发送内容'
              value={view}
              onChange={(e) => {
                select(e.currentTarget.value);
                preview(undefined);
              }}
            >
              {Object.entries({
                panel: '管理面板',
                help: '管理帮助',
                ranking: '发言榜',
                inactive: '潜水榜',
                ...(approval ? { requests: '入群申请', policy: '审批策略' } : {})
              })
                .filter(([v]) => cardViews.includes(v))
                .map(([v, title]) => (
                  <option value={v}>{title}</option>
                ))}
            </NativeSelect>
            {['ranking', 'inactive'].includes(view) && windowInput}
            <small>预览不会发送消息。发送方式由平台能力和本群设置决定。</small>
            <div className='actions flex-wrap'>
              {view && <Button onClick={() => run(render)}>预览卡片</Button>}
              {view && (
                <Allowed action='groups.sendGroupCard'>
                  <Button onClick={() => run(send)}>发送到本群</Button>
                </Allowed>
              )}
            </div>
            {blob && image && <img className='w-full max-w-lg' src={image} alt='管理卡片预览' />}
          </>
        )}
        {status && <p role='status'>{status}</p>}
      </fieldset>
    </Card>
  );
}
