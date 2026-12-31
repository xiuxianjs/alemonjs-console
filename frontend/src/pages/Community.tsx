import { useConsole } from './shared';
import { useState, useEffect } from 'preact/hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { useConfirm } from '@/components/ui/alert-dialog';
import type { Capabilities } from './GroupExtras';
import type { Group } from '../../../src/features/groups/rules';
import type { CommunityCommand } from '../../../src/features/groups/community';

type Item = { id: string; name: string; text?: boolean; locked?: boolean };
type Page = { items: Item[]; partial: boolean };
type Request = <T>(method: string, input: unknown) => Promise<T>;
export function DeliveryChannel({ group, value, set, request }: { group: Group; value: string; set: (id: string) => void; request: Request }) {
  const [data, show] = useState<Page>(),
    [error, report] = useState('');
  useEffect(() => {
    let live = true;
    request<Page>('listGroupChannels', group)
      .then((x) => {
        if (live) show(x);
      })
      .catch((e) => {
        if (live) report(String(e));
      });
    return () => {
      live = false;
    };
  }, [group]);
  const channels = data?.items.filter((x) => x.text) ?? [];
  return (
    <label>
      通知频道
      <NativeSelect value={value} onChange={(e) => set(e.currentTarget.value)}>
        <option value=''>未设置</option>
        {value && !channels.some((x) => x.id === value) && <option value={value}>{value} · 待核实</option>}
        {channels.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name} · {x.id}
          </option>
        ))}
      </NativeSelect>
      <small>
        {error || '用于入群验证、欢迎语、离群提示和主动发送的管理卡片。聊天回复发回原频道。'}
        {data?.partial ? ' 仅列出平台返回的部分频道。' : ''}
      </small>
    </label>
  );
}
export function Community({
  group: g,
  caps,
  request,
  run,
  uid,
  setUid,
  report
}: {
  group: Group;
  caps: Capabilities;
  request: Request;
  run: (fn: () => Promise<void>) => Promise<void>;
  uid: string;
  setUid: (id: string) => void;
  report: (s: string) => void;
}) {
  const { can: permitted } = useConsole();
  const has = (key: string) => caps.items.some((x) => x.key === key);
  const ask = useConfirm();
  const [keyword, search] = useState(''),
    [people, list] = useState<Page>(),
    [roles, showRoles] = useState<Page>(),
    [channels, showChannels] = useState<Page>(),
    [role, setRole] = useState(''),
    [channel, setChannel] = useState(''),
    [messageId, setMessage] = useState(''),
    [value, change] = useState(''),
    [seconds, duration] = useState(600);
  function action(a: CommunityCommand['action'], label: string, member = false, resourceId = '', name = false) {
    if (!permitted('groups.communityAction') && !permitted('groups.communityAction.' + a)) return null;
    const needsRole = ['assignRole', 'removeRole', 'renameRole', 'deleteRole'].includes(a);
    const message = ['pin', 'unpin', 'deleteMessage'].includes(a);
    const needsChannel = (message && has('channels')) || ['renameChannel', 'deleteChannel'].includes(a);
    const disabled =
      (message && !messageId) ||
      (member && !uid) ||
      ((needsRole || needsChannel) && !resourceId) ||
      (name && !value.trim() && a !== 'card') ||
      (a === 'timeout' && (!Number.isInteger(seconds) || seconds < 1 || seconds > 2419200));
    return (
      <Button
        variant='outline'
        disabled={disabled}
        onClick={() =>
          run(async () => {
            const target = (needsRole ? roles : channels)?.items.find((x) => x.id === resourceId);
            if (
              !(await ask({
                title: label,
                description: [
                  g.platform,
                  g.botId,
                  g.groupId,
                  member ? '成员 ' + uid : '',
                  message ? messageId : '',
                  target ? target.name + ' ' + target.id : '',
                  name ? value.trim() || '清空昵称' : '',
                  a === 'timeout' ? seconds + ' 秒' : '',
                  a.startsWith('delete') ? '删除后无法恢复' : ''
                ]
                  .filter(Boolean)
                  .join(' · '),
                destructive: true,
                action: '确认执行'
              }))
            )
              return;
            const result = await request<{ state: string }>('communityAction', {
              ...g,
              ...(message ? { messageId } : {}),
              action: a,
              requestId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
              confirm: true,
              ...(member ? { userId: uid } : {}),
              ...(resourceId ? { resourceId } : {}),
              ...(name ? { value } : {}),
              ...(a === 'timeout' ? { seconds } : {})
            });
            report(result.state === 'confirmed' ? '平台已确认 · ' + label : '请核实平台执行结果');
            if (a.endsWith('Role')) {
              showRoles(undefined);
              setRole('');
            }
            if (a.endsWith('Channel')) {
              showChannels(undefined);
              setChannel('');
            }
            if (name) change('');
          })
        }
      >
        {label}
      </Button>
    );
  }
  function picker(isRole: boolean) {
    const page = isRole ? roles : channels,
      set = isRole ? setRole : setChannel;
    const title = isRole ? '身份组' : '文字频道';
    return (
      <div className='grid gap-2'>
        <div className='actions flex-wrap'>
          <Button
            onClick={() =>
              run(async () => {
                set('');
                (isRole ? showRoles : showChannels)(await request<Page>(isRole ? 'listGroupRoles' : 'listGroupChannels', g));
              })
            }
          >
            读取{title}
          </Button>
          <NativeSelect aria-label={title} value={isRole ? role : channel} onChange={(e) => set(e.currentTarget.value)}>
            <option value=''>选择{title}</option>
            {page?.items
              .filter((x) => isRole || x.text)
              .map((x) => (
                <option key={x.id} value={x.id} disabled={x.locked}>
                  {x.name} · {x.id}
                </option>
              ))}
          </NativeSelect>
        </div>
        {page?.partial && <small>平台仅返回部分结果。</small>}
        <div className='actions flex-wrap'>
          {isRole ? (
            <>
              {action('assignRole', '授予身份组', true, role)}
              {action('removeRole', '撤销身份组', true, role)}
              {action('createRole', '新建身份组', false, '', true)}
              {action('renameRole', '重命名身份组', false, role, true)}
              {action('deleteRole', '删除身份组', false, role)}
            </>
          ) : (
            <>
              {action('createChannel', '新建文字频道', false, '', true)}
              {action('renameChannel', '重命名频道', false, channel, true)}
              {action('deleteChannel', '删除频道', false, channel)}
            </>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className='grid gap-3'>
      <h3>成员搜索与管理</h3>
      {permitted(has('roomMembers') ? 'groups.listCommunityMembers' : 'groups.searchGroupMembers') &&
        (has('roomMembers') ? (
          <Button onClick={() => run(async () => list(await request<Page>('listCommunityMembers', g)))}>
            {has('tgAdmin') ? '读取管理员列表' : '读取频道成员'}
          </Button>
        ) : (
          <div className='grid gap-2 sm:grid-cols-[1fr_auto]'>
            <Input
              placeholder='输入成员关键词'
              value={keyword}
              onInput={(e) => {
                search(e.currentTarget.value);
                list(undefined);
              }}
            />
            <Button
              disabled={!keyword.trim()}
              onClick={() => run(async () => list(await request<Page>('searchGroupMembers', { ...g, keyword })))}
            >
              搜索成员
            </Button>
          </div>
        ))}
      {people && (
        <div className='actions flex-wrap'>
          {!people.items.length && '未找到成员'}
          {people.items.map((x) => (
            <Button variant='outline' onClick={() => setUid(x.id)}>
              {x.name} · {x.id}
            </Button>
          ))}
          {people.partial && <small>仅显示部分成员，请缩小搜索范围。</small>}
        </div>
      )}
      <small>当前成员 · {uid || '请搜索或填写上方成员 ID'}。操作权限由平台在提交时核验。</small>
      <div className='actions flex-wrap'>
        {has('roomMuteAll') && (
          <>
            {' '}
            {action('muteAll', '全员禁言')}
            {action('unmuteAll', '解除全员禁言（开放发送权限）')}
            <small>解除时开放普通成员的消息和媒体发送权限，不恢复此前的自定义权限。</small>
          </>
        )}
        {has('serverKick') && action('kick', has('roomMembers') ? '移出成员' : '移出服务器', true)}
        {has('serverBan') && (
          <>
            {action('ban', '封禁成员', true)}
            {action('unban', '解除封禁', true)}
          </>
        )}
        {has('voiceMute') && (
          <>
            {action('voiceMute', '关闭麦克风', true)}
            {action('voiceUnmute', '解除麦克风禁言', true)}
            <small>只限制语音，需手动解除。</small>
          </>
        )}
      </div>
      {has('timeout') && (
        <div className='actions flex-wrap'>
          <label>
            禁言秒数
            <Input type='number' min={1} max={2419200} value={seconds} onInput={(e) => duration(e.currentTarget.valueAsNumber)} />
          </label>
          {action('timeout', '限时禁言', true)}
          {action('clearTimeout', '解除禁言', true)}
        </div>
      )}
      {has('tgAdmin') && (
        <div className='actions flex-wrap'>
          {action('promote', '设为管理员', true)}
          {action('demote', '撤销管理员', true)}
          <small>仅管理员可设置头衔。限时禁言至少 60 秒。</small>
        </div>
      )}
      {(has('serverRename') || has('roles')) && (
        <>
          <h3>名称设置</h3>
          <Input
            value={value}
            placeholder={has('roles') ? '新的服务器、成员、身份组或频道名称' : '新群名'}
            maxLength={100}
            onInput={(e) => change(e.currentTarget.value)}
          />
          <div className='actions flex-wrap'>
            {has('serverRename') && action('rename', has('roles') ? '修改服务器名称' : '修改群名', false, '', true)}
            {has('serverCard') && action('card', '修改成员昵称', true, '', true)}
          </div>
          {has('tgAdmin') && action('adminTitle', '设置管理员头衔', true, '', true)}
        </>
      )}
      {has('roles') && permitted('groups.listGroupRoles') && picker(true)}
      {has('channels') && permitted('groups.listGroupChannels') && picker(false)}
      {(has('messageAdmin') || has('roomPins') || has('roomDelete')) && (
        <>
          <h3>频道消息</h3>
          {has('channels') && <small>先在上方选择文字频道，再输入消息 ID。</small>}
          <Input placeholder='消息 ID' value={messageId} onInput={(e) => setMessage(e.currentTarget.value.trim())} />
          <div className='actions flex-wrap'>
            {(has('messageAdmin') || has('roomPins')) && action('pin', '置顶消息', false, channel)}
            {(has('messageAdmin') || has('roomPins')) && action('unpin', '取消置顶', false, channel)}
            {(has('roomDelete') || has('messageAdmin')) && action('deleteMessage', '删除消息', false, channel)}
          </div>
        </>
      )}
    </div>
  );
}
