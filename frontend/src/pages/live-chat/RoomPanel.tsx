import type { ChatSection } from '../GroupExtras';
import { WindowRows, More, appendRows } from '@/components/ui/continuous';
import { Loading } from '@/components/ui/skeleton';
import { viewRead, invalidateRoomPreview } from '@/api/viewReads';
import { admin } from '@/api/console';
import { useConfirm } from '@/components/ui/alert-dialog';
import { MemberActions } from './MemberActions';
import { useState, useEffect } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ArrowLeft, ChevronRight, Copy, Search } from 'lucide-preact';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DialogSurface, PanelHeader } from '@/components/ui/dialog';
import { contacts, type Row, type Bot, type Snapshot } from '@/api/contacts';
import { useConsole } from '../shared';

type GroupInfo = { name: string; memberCount: number; description: string; ownerId: string };
type Person = { id: string; name: string };
type Profile = { userId: string; name: string; role: string; joinedAt: number };
type PanelProps = {
  room: Row;
  bot: Bot;
  compact: boolean;
  close: () => void;
  actions: ComponentChildren;
  speakers: Person[];
  onMember: (person: Person) => void;
  edit: () => void;
  hasDraft: boolean;
  updateCount: (n:number)=>void;
  manageProfile?: () => void;
  onLeave: () => void;
};
export function useGroupData<T>(room: Row, bot: Bot, action: 'getGroupInfo' | 'getGroupMember' | 'getGroupCapabilities' | 'listJoinRequests', userId?: string, enabled=true) {
  const {sessionId,can} = useConsole();
  const [result, setResult] = useState<T>();
  const [warning, warn] = useState('');
  const allowed = enabled && room.scope === 'group' && room.destination?.scope === 'group' && room.destination.id === room.id && can('groups.'+action);
  useEffect(() => {
    if (!allowed) return;
    let live = true;
    warn('');
    setResult(undefined);
    const body = { platform: bot.Platform, botId: String(bot.BotId), groupId: room.id, userId, ...(action==='listJoinRequests'?{state:'pending',offset:0,limit:1}:{}) };
    const request = () => fetch('./api/groups/' + action,{
      method:'POST', headers:{'X-Panel-Session': sessionId,'Content-Type':'application/json'},
      body: JSON.stringify(body), signal:AbortSignal.timeout(9000)
    }).then(async res => {
      const response = await res.json();
      if (!res.ok) throw Error(response.message || '资料读取失败');
      return response.data as T;
    });
    const preview = viewRead(sessionId, ['room-preview',bot.key,room.id,action,userId], request, 4000);
    const response = action === 'getGroupMember' ? request() : preview.load();
    response.then(value => { if (live) setResult(value); })
      .catch(e => { if (live) warn(String(e)); });
    return () => { live = false; };
  },[allowed,bot.key,sessionId,room.id,userId,action]);
  return {result: allowed ? result : undefined,warning};
}

export function PersonProfile({ room,bot,person,moderate }: {moderate:boolean; room: Row; bot: Bot; person: Person}) {
  const {result} = useGroupData<Profile>(room,bot,'getGroupMember',person.id);
  return <>
    <div className="room-profile">
      <Avatar name={person.name || person.id} groupId={person.id} />
      <div><b>{result?.name || person.name || person.id}</b><p>{person.id}</p></div>
    </div>
    {result && <div className="qq-info-lines">
      {result.role && <p>群身份 <b>{roleName(result.role)}</b></p>}
      {result.joinedAt > 0 && <p>加入时间 <b>{new Date(result.joinedAt < 1e12 ? result.joinedAt*1000 : result.joinedAt).toLocaleDateString()}</b></p>}
    </div>}
    {moderate && <MemberActions key={person.id} room={room} bot={bot} user={person.id} name={result?.name || person.name} role={result?.role} />}
  </>;
}

function roleName(role?:string){
  return ({owner:'群主', admin:'管理员', member:'成员',unknown:'未知'} as Record<string,string>)[role || ''] || role;
}

export function RoomPanel({room, bot, updateCount, manageProfile, hasDraft, onLeave, compact, close, actions, speakers, onMember, edit}:PanelProps) {
  const {can,sessionId} = useConsole();
  const [view, go] = useState<'home'|'members'|'profile'>('home');
  const [filter, search] = useState('');
  const [offset, page] = useState(0);
  const [snapshot, show] = useState<Snapshot>();
  const [copied, copiedCard] = useState(false);
  const [error, report] = useState('');
  const [reading, load] = useState(false);
  const group = room.scope === 'group' && room.destination?.scope === 'group' && room.destination.id === room.id;
  const confirm = useConfirm();
  const [pending, submitting] = useState(false);
  const [newName, rename] = useState('');
  const [editedName, edited] = useState('');
  const [notice, inform] = useState('');
  const supported = (op:string) => group && can('view.groups') &&
    can('social.'+op) && bot.features.includes(op) && !bot.routingBlocked && ['ready','observed'].includes(bot.state);
  async function change(op:'rename'|'leave') {
    if (pending || !supported(op) || (op==='leave' && hasDraft)) return;
    const value = newName.trim();
    if (op==='rename' && !value) return;
    submitting(true);
    try {
      const ok = await confirm({
        title: op==='leave' ? '让机器人退出群聊' : '修改群名称',
        description: [bot.Platform, '机器人 '+bot.BotId, name + ' ('+room.id+')',
          op==='leave' ? '退出后将无法继续接收本群消息，重新加入可能需要平台批准。' : '新群名：'+value].join(' · '),
        action: op==='leave' ? '确认退出群聊' : '确认修改群名',
        destructive: true
      });
      if (!ok) return;
      report('');
      await admin(sessionId,'social','',{bot:bot.key,op,id:room.id,group:room.id,confirm:true,
        ...(op==='rename' ? {value} : {})});
      invalidateRoomPreview(sessionId, bot.key, room.id);
      if (op==='leave') { onLeave(); return; }
      rename('');
      edited(value);
      inform('修改已提交，请重新获取群资料核对平台结果。');
    } catch (e) {
      report(e instanceof Error ? e.message : String(e));
    } finally {
      submitting(false);
    }
  }
  const directory = group && bot.features.includes('members') && can('view.groups');
  const {result, warning} = useGroupData<GroupInfo>(room,bot,'getGroupInfo');
  const title = view === 'members' ? '群聊成员' : view === 'profile' ? '群资料设置' : compact ? group ? '群名片' : '联系人名片' : '会话资料';
  useEffect(() => {
    if (!directory || view === 'profile') return;
    let active=true;
    load(true);
    report('');
    const timer=setTimeout(() => {
      const request = () => contacts<Snapshot>(sessionId,'members',bot,false,filter,offset,room.id);
      const response = filter || offset ? request() :
        viewRead(sessionId, ['room-preview',bot.key,room.id,'members'],request,4000).load();
      response
        .then(value => { if(active) show(old=>({...value,items:appendRows(old?.items,value.items,offset*30,x=>x.id)})); })
        .catch(e => { if(active) report(String(e)); })
        .finally(() => { if(active) load(false); });
    },filter ? 220 : 0);
    return () => {active=false;clearTimeout(timer)};
  },[directory,bot.key,sessionId,filter,offset,room.id,view === 'profile']);
  const canList = directory && !!snapshot?.total;
  const recent = speakers.filter(x => (x.name + ' ' + x.id).toLowerCase().includes(filter.trim().toLowerCase()));
  const items = canList ? snapshot.items : recent;
  const count = result?.memberCount || (!filter && snapshot?.total && !snapshot.partial ? snapshot.total : undefined);
  useEffect(()=>{
    if (group && count && count > 0) updateCount(count);
  },[group,count,updateCount]);
  const name=editedName || result?.name || room.name || room.id;
  const back = () => { go('home'); if (filter || offset) show(undefined); search(''); page(0); };
  const profile = <div className="room-profile">
    <Avatar name={name} groupId={group ? room.id : undefined} />
    <div><b>{name}</b><p>{bot.Platform} · {room.id}{count ? '（'+count+'人）':''}</p></div>
  </div>;
  const fields = <div className="qq-info-lines">
    {room.note && <p>备注<b>{room.note}</b></p>}
    {result?.ownerId && <p>群主 ID<b>{result.ownerId}</b></p>}
    {result?.description && <p>群介绍<b>{result.description}</b></p>}
    {room.destination?.topic && <p>话题<b>{room.destination.topic}</b></p>}
  </div>;
  return <DialogSurface className={compact ? 'qq-float qq-room-pop console-panel' : 'qq-float qq-room-drawer console-panel'} aria-label={title} close={()=>{if (!pending) close()}}>
    <PanelHeader title={title} disabled={pending} close={close}
      before={view !== 'home' && <Button size="icon" variant="ghost" aria-label="返回群详情" disabled={pending} onClick={back}><ArrowLeft /></Button>}
    />
    {view === 'home' && <>
      {profile}
      {compact ? <>
        {fields}
        <div className="room-options">
          <Button variant="outline" onClick={() => void (navigator.clipboard?.writeText(room.id) ?? Promise.reject()).then(close,() => report('请手动复制 ID'))}><Copy />复制 ID</Button>
          {group && <Button variant="outline" onClick={async()=>{
            try {
              await navigator.clipboard.writeText([name,'群号：'+room.id,result?.description].filter(Boolean).join('\n'));
              copiedCard(true);
            } catch { report('复制失败，请手动复制群号。'); }
          }}>{copied ? '已复制群名片' : '复制群名片'}</Button>}
          <Button onClick={edit}>发消息</Button>
        </div>
      </> : <>
        {!compact && group && <div className="room-section">
          <button className="room-next" onClick={() => go('members')}><b>群聊成员</b><span>{canList ? '已收录 ' + snapshot.total + ' 人' : '查看发言成员'}<ChevronRight size={14}/></span></button>
          <div className="room-grid">
            {items.slice(0,10).map(person => <button key={person.id} onClick={() => onMember(person)} title={person.name}>
              <Avatar name={person.name || person.id} groupId={person.id} /><small>{person.name || person.id}</small>
            </button>)}
          </div>
          {!items.length && (reading ? <Loading>正在读取群成员…</Loading> : <small>当前没有成员记录</small>)}
        </div>}
        {group && <button className="room-next" onClick={() => go('profile')}>群资料设置<ChevronRight size={16}/></button>}
        {actions}
      </>}
    </>}
    {view === 'members' && <>
      <label className="chat-search"><Search size={14}/><Input type="search" aria-label="搜索群成员" placeholder="搜索名字或 ID" value={filter}
        onInput={e=>{search(e.currentTarget.value);page(0);show(undefined)}} /></label>
      <p className="room-caption">{canList ? '通讯录成员 · '+snapshot.total : '已加载消息的发言成员 · '+recent.length}</p>
      <div className="room-members" aria-busy={reading}>
        {reading && !snapshot ? <Loading>正在读取群成员…</Loading> : <WindowRows scope={"live-chat/RoomPanelitems:"+(room.id+filter)} estimate={54} rows={items} render={person => <button key={person.id} onClick={() => onMember(person)}>
          <Avatar name={person.name || person.id} groupId={person.id}/><span>{person.name || person.id}</span>
          <small className="person-role">{person.id === result?.ownerId ? '群主' : 'role' in person ? roleName(String(person.role || '')) : person.id}</small>
        </button>}/>}
        {!reading && !items.length && <p>暂无匹配成员</p>}
        {snapshot && (offset+1)*30<snapshot.total && snapshot.items.length>offset*30 && <More token={offset} paused={reading} load={()=>page(offset+1)}/>}
      </div>
    </>}
    {view === 'profile' && <>
      {profile}{fields}
      {manageProfile && <button className="room-next" disabled={pending} onClick={manageProfile}>群资料与机器人权限<ChevronRight size={16}/></button>}
      <p className="room-caption">机器人 {bot.BotId} · {room.id}</p>
      {supported('rename') && <section className="room-section">
        <label className="qq-room-alias">群聊名称
          <Input value={newName} disabled={pending} placeholder={name} maxLength={128} onInput={e=>rename(e.currentTarget.value)}/>
        </label>
        <Button disabled={pending || !newName.trim() || newName.trim()===name} onClick={()=>change('rename')}>修改群名</Button>
      </section>}
      {notice && <p role="status">{notice}</p>}
      {supported('leave') && <>
        <Button variant="destructive" className="w-full mt-4" disabled={pending || hasDraft} onClick={()=>change('leave')}>退出群聊</Button>
        {hasDraft && <small>请先处理当前会话的草稿或发送任务。</small>}
      </>}
    </>}
    {error && <small role="alert">{error}</small>}
    {warning && group && view === 'profile' && <small>{warning}</small>}
  </DialogSurface>;
}


export function ManagementLinks({room,bot,open}:{room:Row;bot:Bot;open:(tab:number,section?:ChatSection)=>void}){
  const {can,cardViews}=useConsole();
  const {result}=useGroupData<{items:{key:string;status:string}[]}>(room,bot,'getGroupCapabilities');
  const feature=(name:string)=>result?.items.find(item=>item.key===name);
  const available=(name:string)=>feature(name)?.status==='available';
  const usable=(name:string)=>feature(name) && !['denied','offline'].includes(feature(name)!.status);
  const rules=!!feature('rules');
  const requests=rules && !!feature('approval') && can('groups.listJoinRequests');
  const {result:pending}=useGroupData<{total:number}>(room,bot,'listJoinRequests',undefined,requests);
  const link=(tab:number,title:string,count?:number,section?:ChatSection)=><button className="room-next" onClick={()=>open(tab,section)}>
    {title}<span>{!!count && <b className="text-primary">{count} 条待处理</b>}<ChevronRight size={16}/></span>
  </button>;
  return <section className="qq-management">
    <h3>群管理</h3>
    {link(9,'平台能力',undefined,'capabilities')}
    {(can('groups.getGroupInfo') || can('groups.getGroupBotInfo')) && (available('directory')||available('roomInfo')) &&
      link(9,'群资料与机器人权限',undefined,'info')}
    {available('directory') && can('groups.refreshGroupMembers') && link(9,'刷新群成员',undefined,'refresh')}
    {feature('muteAll') && (can('groups.getGroupMuteState') || can('groups.platformAction') ||
      can('groups.platformAction.muteAll') || can('groups.platformAction.unmuteAll')) && link(9,'全员禁言',undefined,'mute')}
    {(available('roomMembers') || available('directory') || available('roomInfo')) &&
      ((feature('memberSearch') && can('groups.searchGroupMembers')) || (feature('roomMembers') && can('groups.listCommunityMembers')) ||
       (feature('roles') && can('groups.listGroupRoles')) || (feature('channels') && can('groups.listGroupChannels'))) &&
      link(9,feature('channels') || feature('roles') ? '频道与身份组' : '查找群成员',undefined,'community')}
    {(feature('card') || feature('title')) && (can('groups.platformAction') || can('groups.platformAction.card') ||
      can('groups.platformAction.title')) && link(9,'群名片与头衔',undefined,'card')}
    {feature('admin') && (can('groups.platformAction') || can('groups.platformAction.grantAdmin') ||
      can('groups.platformAction.revokeAdmin')) && link(9,'平台管理员',undefined,'admin')}
    {rules && can('groups.groupStats') && link(9,'群管理统计',undefined,'summary')}
    {rules && can('groups.getGroupRules') && link(11,'群聊互动')}
    {rules && feature('verification') && can('groups.listVerifications') && link(2,'验证记录')}
    {rules && usable('policy') && can('groups.getJoinPolicy') && link(7,'入群策略')}
    {rules && usable('kick') && can('groups.previewCleanup') && link(4,'成员清理')}
    {rules && usable('blacklist') && can('groups.listPlatformBlacklist') && link(5,'平台黑名单')}
    {rules && cardViews.some(view=>feature('approval') || !['requests','policy'].includes(view)) && link(8,'手动发送群消息')}
    {rules && can('groups.getGroupRules') && link(0,'机器人群管规则')}
    {requests && link(1,'入群申请',pending?.total)}
    {rules && can('groups.listSpeakers') && link(6,'发言统计')}
    {rules && can('groups.getNicknameHistory') && link(12,'昵称历史')}
    {rules && can('groups.listGuardLogs') && link(3,'处置记录')}
  </section>;
}
