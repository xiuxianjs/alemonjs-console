import { DetailView } from '@/components/ui/detail-view';
import { invalidateRoomPreview } from '@/api/viewReads';
import { useRef, useState } from 'preact/hooks';
import { admin } from '@/api/console';
import type { Bot, Row } from '@/api/contacts';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useConsole } from '../shared';

type Action = 'mute' | 'kick' | 'card' | 'admin';
type Props = { room: Row; bot: Bot; user: string; name: string; role?: string };

export function MemberActions({room, bot, user, name, role}: Props) {
  const {sessionId, can} = useConsole();
  const ask = useConfirm();
  const [seconds, duration] = useState(600);
  const [card, edit] = useState('');
  const [status, report] = useState('');
  const [done, finish] = useState(false);
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const available = (action: Action) => can('social.' + action) && bot.features.includes(action);
  if (!user || bot.routingBlocked || !['ready','observed'].includes(bot.state) ||
      !can('view.groups') || role === 'owner' || role === '群主') return null;
  const isAdmin = ['admin','administrator','管理员'].includes(role || '');
  const needsRole = bot.requiresMemberRole ?? bot.features.includes('admin');
  if (needsRole && !isAdmin && !['member','normal','ordinary','成员'].includes(role || '')) return null;
  if (isAdmin ? !available('admin') : !(['mute','kick','card','admin'] as const).some(available)) return null;
  async function perform(op: Action, label: string, value?: number | string | boolean) {
    if (lock.current || done || !available(op)) return;
    lock.current = true;
    wait(true);
    try {
      const confirmed = await ask({
        title: label,
        description: [bot.Platform + ' · ' + bot.BotId, (room.name || '群聊') + ' (' + room.id + ')',
          (name || '成员') + ' (' + user + ')', op === 'card' ? '新名片：' + value : ''].filter(Boolean).join(' · '),
        action: '确认执行', destructive: true
      });
      if (!confirmed) return;
      report('');
      await admin(sessionId, 'social', '', {bot:bot.key, op, group:room.id, id:user, user, value, confirm:true});
      invalidateRoomPreview(sessionId, bot.key, room.id);
      finish(true);
      report(label + '已提交，请刷新成员列表核对。');
    } catch (error) {
      report(error instanceof Error ? error.message : String(error));
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  return <DetailView title="管理成员"><div className="qq-member-actions">
    <fieldset disabled={busy || done}>
      {!isAdmin && available('mute') && <>
        <select aria-label="禁言时长" value={seconds} onChange={e=>duration(Number(e.currentTarget.value))}>
          {[60,600,3600,86400,604800].map(n=><option key={n} value={n}>{n<3600?n/60+' 分钟':n<86400?n/3600+' 小时':n/86400+' 天'}</option>)}
        </select>
        <Button onClick={()=>perform('mute','禁言 '+seconds+' 秒',seconds)}>禁言</Button>
        <Button variant="outline" onClick={()=>perform('mute','解除禁言',0)}>解除禁言</Button>
      </>}
      {!isAdmin && available('card') && <>
        <input aria-label="新群名片" placeholder="新群名片" value={card} maxLength={64} onInput={e=>edit(e.currentTarget.value)} />
        <Button variant="outline" disabled={!card.trim()} onClick={()=>perform('card','修改名片',card.trim())}>修改名片</Button>
      </>}
      {available('admin') && <Button variant="outline" onClick={()=>perform('admin',isAdmin?'取消管理员':'设为管理员',!isAdmin)}>{isAdmin?'取消管理员':'设为管理员'}</Button>}
      {!isAdmin && available('kick') && <Button variant="destructive" onClick={()=>perform('kick','移出群聊')}>移出群聊</Button>}
    </fieldset>
    {status && <p role="status">{status}</p>}
  </div></DetailView>;
}
