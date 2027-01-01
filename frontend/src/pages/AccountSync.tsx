import { contacts, type Bot, type Snapshot } from '@/api/contacts';
import { useEffect, useState } from 'preact/hooks';
import { Dialog, useConsole } from './shared';

const directories = [['friends','好友'],['groups','群聊'],['recent','最近会话']] as const;

function SyncRecord({ bot, kind, name }: { bot:Bot; kind:typeof directories[number][0]; name:string }) {
  const { sessionId } = useConsole();
  const [snapshot, set] = useState<Snapshot>();
  const [error, fail] = useState(false);
  useEffect(()=>{
    let live=true;
    // Read the local snapshot only. Opening the profile must never start a remote sync.
    contacts<Snapshot>(sessionId,kind,bot,false,'',0,'',false,false,undefined,1)
      .then(result=>{if(live)set(result);})
      .catch(()=>{if(live)fail(true);});
    return ()=>{live=false;};
  },[sessionId,bot.key,kind]);
  const supported=kind==='recent'||bot.features.includes(kind);
  return <section className="grid gap-1 py-2">
    <div className="flex items-center justify-between gap-2">
      <b>{name}</b>
      <small>{kind==='recent' ? snapshot && (snapshot.recentEnabled?'正在记录':'记录已关闭') :
        supported ? '支持平台同步' : '无远程列表'}</small>
    </div>
    <small>{error ? '暂时无法读取本地名单' : !snapshot ? '正在读取…' :
      snapshot.total+' 条 · '+(snapshot.updatedAt ? new Date(snapshot.updatedAt).toLocaleString() : '暂无更新时间')+
      (snapshot.partial?' · 名单不完整':'')}</small>
  </section>;
}

export default function AccountSync({bot,close}:{bot:Bot;close:()=>void}) {
  const {can}=useConsole();
  const state = bot.routingBlocked ? '账号无法唯一定位，仅可读取本地记录' :
    bot.state==='ready' ? '在线' : bot.state==='observed' ? '已收到事件，连接状态未知' : '离线快照 · 只读';
  return <Dialog title="账号状态与同步详情" close={close}>
    <div className="stack min-w-0">
      <div>
        <b className="block break-all">{bot.Platform} · {bot.BotId}</b>
        <div className="text-sm">{state}</div>
        <small>{bot.seen && bot.seen>0 ? '最近记录 · '+new Date(bot.seen).toLocaleString() : '暂无最近记录'}</small>
      </div>
      <div className="divide-y">
        {directories.map(([kind,name])=>can('view.'+kind) && <SyncRecord key={kind} name={name} bot={bot} kind={kind}/>)}
      </div>
    </div>
  </Dialog>;
}
