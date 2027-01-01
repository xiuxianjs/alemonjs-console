import { DialogContent } from '@/components/ui/dialog';
import { DetailView } from '@/components/ui/detail-view';
import { useConsole } from './shared';
import { Allowed } from './shared';
import { Community } from './Community';
import { useEffect, useState, useRef } from 'preact/hooks';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { useConfirm } from '@/components/ui/alert-dialog';
import type { Group, Rules } from '../../../src/features/groups/rules';

type Request = <T>(method: string, input: unknown) => Promise<T>;
import type { GroupCapabilities as Capabilities } from '../../../src/features/groups/capabilities';
export type { Capabilities };
export const chatSections = {
  info: '群资料与机器人权限',
  refresh: '刷新群成员',
  capabilities: '平台能力',
  summary: '群管理统计',
  mute: '全员禁言与禁言状态',
  member: '成员资料',
  community: '频道与身份组',
  rename: '修改群名',
  card: '群名片与头衔',
  admin: '平台管理员'
};
export type ChatSection = keyof typeof chatSections;

type Props = {
  compactAdmin?: boolean;
  chatSection?: ChatSection;
  initialUser?: string;
  caps: Capabilities;
  group: Group;
  migrate: boolean;
  legacyGroups: { groupId: string; imported: boolean }[];
  request: Request;
  wait: (v: boolean) => void;
  busy: boolean;
  move: (g: Group, t: number) => void;
  refresh: () => Promise<void>;
};
const metrics = { muted: '禁言', kicked: '移出', approved: '同意申请', rejected: '拒绝申请', verified: '验证通过', recalled: '撤回' };
type Totals = Record<keyof typeof metrics, number>;
type Legacy = {
  actor: string;
  fingerprint: string;
  imported: boolean;
  at: number;
  preserveRules: boolean;
  stats: Totals;
  rules: Rules;
  ignoredRoles: number;
  conflicts: number;
  speakers: number;
  names: number;
};
const on = (v: boolean) => (v ? '开启' : '关闭');
function Counters({ stats }: { stats: Totals }) {
  return (
    <div className='grid grid-cols-2 sm:grid-cols-3 gap-2'>
      {(Object.keys(metrics) as (keyof Totals)[]).map((k) => (
        <div key={k} className='rounded-lg p-3 bg-muted'>
          <small>{metrics[k]}</small>
          <div className='font-semibold text-2xl tabular-nums'>{stats[k]}</div>
        </div>
      ))}
    </div>
  );
}
export function GroupExtras({ chatSection, compactAdmin, initialUser, caps, group: g, migrate, legacyGroups, request, wait, busy, move, refresh }: Props) {
  const [pickOld, openOld] = useState(false);
  const ask = useConfirm();
  const [status, report] = useState(''),
    [data, show] = useState<Legacy>(),
    [summary, count] = useState<Totals>(),
    [options, place] = useState(legacyGroups),
    [search, find] = useState('');
  const [meta, describe] = useState<{ name: string; memberCount: number; description: string; ownerId: string }>(),
    [bot, identity] = useState<{ role: string; permissions: string[]; receiveMode: string; proactive: string }>(),
    [member, detail] = useState<{ name: string; role: string; joinedAt: number }>(),
    [uid, fill] = useState(initialUser || '');
  const [rules, configure] = useState<Rules>();
  const { can: permitted } = useConsole();
  const memberField = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!initialUser || !compactAdmin) return;
    const frame = requestAnimationFrame(()=>{
      const field = memberField.current?.querySelector('input');
      if (field && field.value===initialUser) {
        field.scrollIntoView({block:'center'});
        field.focus({preventScroll:true});
      }
    });
    return ()=>cancelAnimationFrame(frame);
  },[initialUser,compactAdmin]);
  const refreshMembers = caps.items.some(x=>x.key==='directory' && x.status==='available') && permitted('groups.refreshGroupMembers') && (
    <Button onClick={() => run(async () => {
      await request('refreshGroupMembers', g);
      report('已请求刷新成员');
    })}>刷新成员</Button>
  );
  const displays = (part:ChatSection) => !chatSection || part===chatSection;
  const memberTarget = displays('member') || displays('card') || displays('admin');
  const profile = displays('refresh') || displays('info') || displays('rename') || displays('community') || memberTarget;
  const title = [g.platform, g.botId, g.groupId].join(' / ');
  useEffect(() => {
    let live = true;
    if ((!chatSection || chatSection==='summary') && !migrate && caps.items.some((x) => x.key === 'rules'))
      Promise.all([
        permitted('groups.groupStats') ? request<Totals>('groupStats', g) : undefined,
        permitted('groups.getGroupRules') ? request<{ rules: Rules }>('getGroupRules', g) : undefined
      ])
        .then(([s, r]) => {
          if (live) {
            if (s) count(s);
            if (r) configure(r.rules);
          }
        })
        .catch((e) => {
          if (live) report(String(e));
        });
    return () => {
      live = false;
    };
  }, []);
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
  async function apply() {
    if (
      !data ||
      !(await ask({
        title: '确认导入当前群',
        description:
          title +
          '。' +
          (data.preserveRules ? '保留本群现有规则。' : '导入后本群立即使用预览中的规则。') +
          '请确认这是旧插件使用的机器人，并停用重复规则。',
        action: '确认导入',
        destructive: true
      }))
    )
      return;
    const imported = await request<Legacy>('importLegacyGroup', { ...g, fingerprint: data.fingerprint, confirm: true });
    show(imported);
    place(options.map((x) => (x.groupId === g.groupId ? { ...x, imported: true } : x)));
    report('已导入，源文件保持不变。');
    await refresh();
  }
  const feature = (key: string) => caps.items.find((x) => x.key === key);
  const can = (key: string) => feature(key)?.status === 'available';
  const [value, change] = useState('');
  const [mute, setMute] = useState<{ mode: string; members: { name: string; userId: string; expiresAt: string }[] }>();
  async function execute(action: string, label: string) {
    const target = ['card', 'title', 'grantAdmin', 'revokeAdmin'].includes(action) ? uid : '';
    const edit = ['rename', 'card', 'title'].includes(action);
    if (
      !(await ask({
        title: label,
        description: [title, target, edit ? value.trim() || '清空内容' : ''].filter(Boolean).join(' · '),
        action: '确认执行',
        destructive: true
      }))
    )
      return;
    const result = await request<{ state: string }>('platformAction', {
      ...g,
      action,
      ...(target ? { userId: target } : {}),
      ...(edit ? { value } : {}),
      requestId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
      confirm: true
    });
    report(result.state === 'confirmed' ? '平台已确认 · ' + label : '请核实平台执行结果');
    setMute(undefined);
    detail(undefined);
    describe(undefined);
    change('');
  }
  function operation(key: string, action: string, label: string, disabled = false) {
    if (!permitted('groups.platformAction') && !permitted('groups.platformAction.' + action)) return null;
    const f = feature(key);
    return (
      f && (
        <Button variant='outline' title={f.reason} disabled={disabled || !can(key)} onClick={() => run(() => execute(action, label))}>
          {label}
        </Button>
      )
    );
  }
  async function liveInfo() {
    const [a, b] = await Promise.allSettled([
      permitted('groups.getGroupInfo') ? request<NonNullable<typeof meta>>('getGroupInfo', g) : Promise.resolve(undefined),
      permitted('groups.getGroupBotInfo') && feature('botInfo')
        ? request<NonNullable<typeof bot>>('getGroupBotInfo', g)
        : Promise.resolve(undefined)
    ]);
    describe(a.status === 'fulfilled' ? a.value : undefined);
    identity(b.status === 'fulfilled' ? b.value : undefined);
    if (a.status === 'rejected' || b.status === 'rejected')
      report([a, b].flatMap((x) => (x.status === 'rejected' ? [String(x.reason)] : [])).join(' · '));
  }
  const matches = options.filter((x) => x.groupId.includes(search));
  const capabilities = (
  <div className='grid gap-2 sm:grid-cols-2 lg:grid-cols-3'>
    {caps.items.map((x) => (
      <div key={x.key} className='rounded-lg bg-muted px-3 py-2 text-sm'>
        {x.label}
        <small className='block'>
          {x.reason || (x.source === 'local' ? '插件本地' : x.source === 'derived' ? '由成员资料推算' : '平台接口')}
        </small>
      </div>
    ))}
  </div>
  );
  return (
    <Card>
      <fieldset className='grid min-w-0 gap-3 break-words border-0 m-0 p-0' disabled={busy}>
        {migrate ? (
          <>
            <div className='row'>
              <h2>从 qq-group-admin 导入</h2>
              <Badge variant='secondary'>按群迁移</Badge>
            </div>
            <p>旧文件没有机器人账号。先核对目标账号，再预览对应群的数据。导入完成前不会修改本群。</p>
            <div className='rounded-lg bg-muted p-3 break-all'>目标 · {title}</div>
            {options.length > 0 && (
              <>
                <Button onClick={()=>openOld(true)}>选择旧群 · 共 {options.length} 个</Button>
                {pickOld && <DialogContent title="选择旧群" close={()=>openOld(false)}>
                <Input placeholder='搜索旧群 ID' value={search} onInput={(e) => find(e.currentTarget.value.trim())} />
                <div className='grid gap-1 max-h-56 overflow-auto'>
                  {matches.slice(0, 100).map((x) => (
                    <Button
                      className='truncate'
                      aria-pressed={g.groupId === x.groupId}
                      variant={g.groupId === x.groupId ? 'selected' : 'ghost'}
                      onClick={() => { openOld(false); move({ platform: g.platform, botId: g.botId, groupId: x.groupId }, 10); }}
                    >
                      {x.groupId} · {x.imported ? '已导入' : '未导入'}
                    </Button>
                  ))}
                </div>
                {matches.length > 100 && <small>只显示前 100 个，请搜索群 ID。</small>}
                </DialogContent>}
              </>
            )}
            <Allowed action='groups.previewLegacyGroup'>
              <Button
                onClick={() =>
                  run(async () => {
                    show(undefined);
                    show(await request<Legacy>('previewLegacyGroup', g));
                  })
                }
              >
                预览当前群
              </Button>
            </Allowed>
            {data && (
              <>
                <h3>{data.imported ? '导入记录 · ' + new Date(data.at).toLocaleString() : '待导入数据'}</h3>
                {data.imported && data.actor && <p className='break-all'>导入操作者 · {data.actor}</p>}
                <p>
                  发言记录 {data.speakers} 人 · 昵称 {data.names} 人 · 已有成员 {data.conflicts} 人
                </p>
                <Counters stats={data.stats} />
                <div className='grid gap-2 rounded-lg border p-3'>
                  <b>{data.preserveRules ? '保留本群全部现有规则，下列旧设置仅供核对' : '本群采用下列旧版设置'}</b>
                  <p>
                    自动群管 {on(data.rules.guard)} · 入群验证 {on(data.rules.verify)} · 申请通知 {on(data.rules.notify)}
                  </p>
                  <p>
                    违禁词 {data.rules.words.length} 项 · 命中禁言 {data.rules.wordMute} 秒 · {data.rules.floodSeconds} 秒允许{' '}
                    {data.rules.floodCount} 条 · 刷屏禁言 {data.rules.floodMute} 秒
                  </p>
                  <p>
                    验证 {data.rules.attempts} 次 · {data.rules.timeout} 秒 · 延迟 {data.rules.delaySeconds} 秒 · {data.rules.choiceCount} 选{' '}
                    {data.rules.choiceTargets} · 失败转人工复核
                  </p>
                  {data.rules.requestTemplate && !data.preserveRules && (
                    <div>
                      <strong>申请通知模板 · 启用通知后内容将发到群内</strong>
                      <p className='whitespace-pre-wrap break-all'>{data.rules.requestTemplate}</p>
                    </div>
                  )}
                  <DetailView title="查看词条和消息">
                    <p>{data.rules.words.join('、') || '无词条'}</p>
                    <p>欢迎提及 · {on(data.rules.welcomeMention)}（平台支持时生效）</p>
                    <p>欢迎语 · {data.rules.welcome || '关闭'}</p>
                    <p>离群语 · {data.rules.leave || '关闭'}</p>
                    <p>验证题 · {data.rules.choicePrompt || '使用默认题目'}</p>
                    <p>验证成功 · {data.rules.successText || '使用欢迎语'}</p>
                    <p>新建规则默认开启聊天管理指令，管理操作仍需授权。验证临时禁言和自动审批默认关闭。</p>
                    <p>
                      聊天审批 · {data.rules.ownerApproval ? '仅群主及机器人主人' : '管理员'} · 按钮 {on(data.rules.requestButtons)}
                    </p>
                  </DetailView>
                </div>
                <small>
                  重叠成员保留当前昵称，累计发言和最后发言时间分别取较大值。跳过 {data.ignoredRoles}{' '}
                  条角色缓存，清理统计起点保持不变。每个目标群只导入一次。
                </small>
                {!data.imported && (
                  <Allowed action='groups.importLegacyGroup'>
                    <Button variant='default' onClick={() => run(apply)}>
                      导入此群
                    </Button>
                  </Allowed>
                )}
              </>
            )}
            <small>
              默认查找宿主 node_modules、apps、plugins 下的 qq-group-admin。其他目录请在宿主配置 alemonjs-console.legacyRoot 后重载。
            </small>
          </>
        ) : (
          <>
            {displays('capabilities') && (chatSection ? capabilities : <DetailView title="平台能力">{capabilities}</DetailView>)}
            {!chatSection && !feature('rules') && <p>当前适配器未接入群管事件和处置流程。</p>}
            {displays('summary') && feature('rules') && (
              <>
                <div className='row'>
                  <h2>累计处置</h2>
                  {!chatSection && <Allowed action='groups.listGuardLogs'>
                    <Button onClick={() => move(g, 3)}>查看记录</Button>
                  </Allowed>}
                </div>
                {summary && <Counters stats={summary} />}
                {rules && (
                  <div className='actions flex-wrap'>
                    {[
                      ['聊天指令', rules.chat],
                      ['入群验证', rules.verify],
                      ['自动群管', rules.guard],
                      ...(feature('approval') ? [['白名单审批', rules.autoApprove]] : [])
                    ].map(([k, v]) => (
                      <Badge variant={v ? 'default' : 'secondary'}>
                        {k} · {on(!!v)}
                      </Badge>
                    ))}
                  </div>
                )}
              </>
            )}
            {displays('mute') && feature('muteAll') && (
              <div className='actions flex-wrap'>
                {operation('muteAll', 'muteAll', '全员禁言')}
                {operation('muteAll', 'unmuteAll', '解除全员禁言')}
                <Allowed action='groups.getGroupMuteState'>
                  <Button
                    disabled={!caps.online}
                    onClick={() =>
                      run(async () => {
                        setMute(undefined);
                        setMute(await request('getGroupMuteState', g));
                      })
                    }
                  >
                    查询禁言状态
                  </Button>
                </Allowed>
              </div>
            )}
            {mute && (
              <div>
                全员禁言 · {({ none: '关闭', always: '开启', schedule: '定时' } as Record<string, string>)[mute.mode] || '未知'} · 禁言成员{' '}
                {mute.members.length} 人
                <div className='max-h-60 overflow-auto'>
                  {mute.members.map((m) => (
                    <p>
                      {m.name} · {m.userId} · {m.expiresAt}
                    </p>
                  ))}
                </div>
              </div>
            )}
            {profile && (can('directory') || can('roomMembers') || can('roomInfo')) && (
              <>
                {displays('info') && <>
                <h3>实时群资料</h3>
                <div className='actions flex-wrap'>
                  {(permitted('groups.getGroupInfo') || (permitted('groups.getGroupBotInfo') && feature('botInfo'))) &&
                    (can('directory') || can('roomInfo')) && <Button onClick={() => run(liveInfo)}>读取群资料与权限</Button>}
                  {!chatSection && refreshMembers}
                </div>
                {meta && (
                  <p>
                    {meta.name} · {meta.memberCount >= 0 ? meta.memberCount + ' 人' : '人数未知'} · 群主 {meta.ownerId || '未知'}
                    <br />
                    {meta.description}
                  </p>
                )}
                {bot && (
                  <p>
                    机器人角色 {bot.role || '未知'}
                    {feature('botInfo')?.source === 'native' && (
                      <>
                        {' '}
                        · 接收模式 {bot.receiveMode || '未知'} · 主动消息{' '}
                        {bot.proactive === 'yes' ? '允许' : bot.proactive === 'no' ? '禁止' : '未知'}
                        <br />
                        {bot.permissions.join('、')}
                      </>
                    )}
                  </p>
                )}
                </>}
                {chatSection==='refresh' && refreshMembers}
                {memberTarget && <div ref={memberField} className='grid gap-2 sm:grid-cols-[1fr_auto]'>
                  <Input
                    aria-label='成员 ID' placeholder='成员 ID'
                    value={uid}
                    onInput={(e) => {
                      fill(e.currentTarget.value.trim());
                      detail(undefined);
                    }}
                  />
                  {permitted('groups.getGroupMember') && (can('directory') || can('roomMember')) && (
                    <Button disabled={!uid} onClick={() => run(async () => detail(await request('getGroupMember', { ...g, userId: uid })))}>
                      查询成员
                    </Button>
                  )}
                </div>}
                {displays('community') && (feature('memberSearch') || feature('roomMembers')) && (
                  <Community
                    group={g}
                    caps={caps}
                    request={request}
                    run={run}
                    uid={uid}
                    setUid={(x) => {
                      fill(x);
                      detail(undefined);
                    }}
                    report={report}
                  />
                )}
                {((displays('rename') && feature('rename')) || (displays('card') && (feature('card') || feature('title'))) ||
                    (displays('admin') && feature('admin'))) && (
                  <>
                    {!chatSection && <h3>{feature('card') ? '群与成员设置' : '修改群名'}</h3>}
                    {displays('card') && feature('card') && <small>成员操作使用上方成员 ID。名片和头衔留空可清除。</small>}
                    {chatSection!=='admin' && <Input
                      aria-label={chatSection==='card' ? '新名片或头衔' : !chatSection && feature('card') ? '新群名、名片或头衔' : '新群名'}
                      placeholder={chatSection==='card' ? '新名片或头衔' : !chatSection && feature('card') ? '新群名、名片或头衔' : '新群名'}
                      maxLength={128}
                      value={value}
                      onInput={(e) => change(e.currentTarget.value)}
                    />}
                    <div className='actions flex-wrap'>
                      {displays('rename') && operation('rename', 'rename', '修改群名', !value.trim())}
                      {displays('card') && operation('card', 'card', '修改名片', !uid)}
                      {displays('card') && operation('title', 'title', '设置头衔', !uid)}
                      {displays('admin') && operation('admin', 'grantAdmin', '设为平台管理员', !uid)}
                      {displays('admin') && operation('admin', 'revokeAdmin', '撤销平台管理员', !uid)}
                    </div>
                  </>
                )}
              </>
            )}
            {memberTarget && member && (
              <p>
                {member.name} · {member.role || '角色未知'} · {member.joinedAt ? new Date(member.joinedAt).toLocaleString() : '入群时间未知'}
              </p>
            )}
          </>
        )}
        {busy && <small>正在处理…</small>}
        {status && <p role='status'>{status}</p>}
      </fieldset>
    </Card>
  );
}
