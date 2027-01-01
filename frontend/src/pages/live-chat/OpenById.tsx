import { useState } from 'preact/hooks';
import type { Bot, Row } from '@/api/contacts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog } from '../shared';

type Kind = NonNullable<Row['destination']>['scope'];
type Props = { bot: Bot; close: () => void; open: (row: Row) => void };

export function OpenById({ bot, close, open }: Props) {
  const types: [Kind, string][] = [];
  if (bot.features.includes('sendUser')) types.push(['user', '私聊']);
  if (bot.features.includes('sendGroup')) {
    if (!['discord','kook','heybox'].includes(bot.Platform)) types.push(['group','群聊']);
    if (bot.features.includes('channels') || ['discord','kook','qq-bot','heybox'].includes(bot.Platform)) types.push(['channel','频道']);
  }
  if (bot.Platform === 'qq-bot' && bot.features.includes('sendUser')) types.push(['direct','频道私信']);
  const [kind, select] = useState<Kind>(types[0]?.[0] ?? 'user');
  const [value, edit] = useState('');
  const [extra, change] = useState('');
  const label = types.find(([key])=>key===kind)?.[1] || '会话';
  const secondary = kind==='channel' ? '服务器 ID' : kind==='group' && bot.Platform==='zulip' ? '话题' : '';
  const id=value.trim();
  const context=extra.trim();
  const invalid=(v:string)=>!v || v.length>256 || /[\s,，;；\x00-\x1f\x7f]/.test(v);
  const required = kind==='channel' && bot.Platform==='heybox';
  const ready=!invalid(id) && (!context || !invalid(context)) &&
    (!required||!!context);
  if (!types.length) return null;
  return <Dialog title="按 ID 打开会话" close={close}>
    <form className="stack min-w-0" onSubmit={e=>{
      e.preventDefault();
      if(!ready)return;
      const destination: Row['destination'] = { scope:kind, id };
      if (context && kind==='channel') destination.guildId=context;
      if (context && secondary && kind==='group') destination.topic=context;
      const scope=kind==='user'||kind==='direct'?'user':'group';
      open({id,name:id,note:'',scope,destination,manual:true,temporary:true});
    }}>
      <small>{bot.Platform} · {bot.BotId}</small>
      <div className="flex flex-wrap gap-1" role="group" aria-label="会话类型">
        {types.map(([key,name])=><Button type="button" key={key} variant={kind===key?'secondary':'ghost'} aria-pressed={kind===key}
          onClick={()=>{if(key!==kind){select(key);edit('');change('');}}}>{name}</Button>)}
      </div>
      <label className="grid gap-2">{label} ID
        <Input autoFocus value={value} autoComplete="off" spellcheck={false}
          placeholder={kind==='user'?'输入用户 ID':kind==='group'?'输入群 ID':'输入'+label+' ID'}
          onPaste={e=>{
            const pasted=e.clipboardData?.getData('text/plain').trim();
            if(pasted && /[\r\n]/.test(pasted)){e.preventDefault();edit(pasted);}
          }} onInput={e=>edit(e.currentTarget.value)} />
      </label>
      {secondary && <label className="grid gap-2">{secondary}{required?'':'（选填）'}
        <Input maxLength={256} value={extra} onInput={e=>change(e.currentTarget.value)} />
      </label>}
      <small role="status">{id && !ready?'请核对目标信息，每次只能打开一个 ID。':'打开不会添加联系人或发送消息。临时会话和草稿仅保留到刷新或关闭。'}</small>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={close}>取消</Button>
        <Button type="submit" disabled={!ready}>打开会话</Button>
      </div>
    </form>
  </Dialog>;
}
