import { WindowRows, More } from '@/components/ui/continuous';
import { useEffect, useState } from 'preact/hooks';
import { admin } from '@/api/console';
import type { Bot } from '@/api/contacts';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Item, ItemActions, ItemContent } from '@/components/ui/item';
import { Loading } from '@/components/ui/skeleton';
import { useConsole } from './shared';

type Entry = {
  id: string; name: string; note: string; state: string; time: number;
  groupId?: string; userId?: string; requestKind?: string;
};
const states: Record<string,string> = {
  pending: '待处理', approved: '已同意', accepted: '已同意', rejected: '已拒绝',
  expired: '已过期', processing: '处理中', unconfirmed: '请在平台核实', filtered: '需在平台处理'
};

export function GroupInbox({ bot }: { bot: Bot }) {
  const { can, sessionId } = useConsole();
  const ask = useConfirm();
  const [rows, setRows] = useState<Entry[]>([]);
  const [offset, more] = useState(0);
  const [last, finish] = useState(false);
  const [version, reload] = useState(0);
  const [error, fail] = useState('');
  const [loading, wait] = useState(true);
  const [saving, lock] = useState(false);
  const [reject, setReject] = useState('');
  const [reason, setReason] = useState('');
  const joins = can('groups.listJoinRequests');
  const invites = can('view.requests') && bot.features.includes('requests');
  const account = { platform: bot.Platform, botId: String(bot.BotId) };
  async function group<T>(method: string, input: object) {
    const response = await fetch('./api/groups/' + method, {
      method: 'POST', headers: { 'X-Panel-Session': sessionId, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...account, ...input }), signal: AbortSignal.timeout(35000)
    });
    const body = await response.json();
    if (!response.ok) throw Error(body.message || '操作失败');
    return body.data as T;
  }
  useEffect(() => {
    let live = true;
    wait(true);
    fail('');
    async function invitations() {
      const all = new Map<string, Entry>();
      if (!invites || offset) return [];
      for (let start = 0; live; start += 200) {
        const result = await admin<Entry[]>(sessionId, 'social', '', { bot: bot.key, op: 'requests', history: true, offset: start });
        const size = all.size;
        for (const item of result) all.set(item.id, item);
        if (result.length < 200 || all.size === size) break;
      }
      return [...all.values()].filter(row => row.requestKind === 'invitation');
    }
    void Promise.allSettled([joins ? group<Entry[]>('joinInbox', { offset }) : Promise.resolve([]), invitations()]).then(([a, b]) => {
      if (!live) return;
      const list = a.status === 'fulfilled' ? a.value : [];
      const invites = b.status === 'fulfilled' ? b.value : [];
      finish(list.length < 50);
      setRows(previous => {
        const records = new Map<string, Entry>();
        for (const row of [...(offset ? previous : []), ...list, ...invites]) records.set((row.requestKind || 'join') + row.id, row);
        return [...records.values()].sort((x,y) => y.time - x.time);
      });
      fail([a,b].map(result => result.status === 'rejected' ? String(result.reason) : '').filter(Boolean).join(' · '));
      wait(false);
    });
    return () => { live = false; };
  }, [sessionId, bot.key, joins, invites, version, offset]);
  async function decide(row: Entry, approve: boolean) {
    const invite = row.requestKind === 'invitation';
    const action = approve ? '同意' : '拒绝';
    if (!await ask({ title: action + (invite ? '群邀请' : '入群申请'), description: invite ? row.note : row.name + ' · 群 ' + row.groupId,
      action, destructive: !approve })) return;
    lock(true);
    try {
      if (invite) await admin(sessionId, 'social', '', { bot: bot.key, op: 'decide', id: row.id, confirm: true, value: approve });
      else await group('decideJoinRequest', { groupId: row.groupId, id: row.id, approve, confirm: true, reason: approve ? '' : reason });
      setReject('');
      setReason('');
      more(0);
      reload(n => n + 1);
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  if (!joins && !invites) return <p>当前账号没有可查看的群聊申请。</p>;
  return <div className="group-inbox">
    {error && <p role="alert">{error} <Button onClick={() => reload(n => n + 1)}>重新读取</Button></p>}
    {loading && !rows.length && <Loading>正在读取申请…</Loading>}
    {!loading && !error && !rows.length && <p className="text-center text-muted-foreground">暂无新群聊记录</p>}
    {<WindowRows scope="GroupInboxrows" estimate={70} rows={rows} render={row => {
      const invite = row.requestKind === 'invitation';
      const enabled = !saving && !loading && !error;
      return <Item key={(row.requestKind || 'join') + row.id}>
        <ItemContent>
          <b>{invite ? '群邀请' : row.name + ' 申请加入群 ' + row.groupId}</b>
          {!invite && <small>{row.userId} · {new Date(row.time).toLocaleString()}</small>}
          {row.note && <p>{row.note}</p>}
        </ItemContent>
        <ItemActions>
          <small>{states[row.state] || row.state}</small>
          {row.state === 'pending' && !bot.routingBlocked && bot.state !== 'offline' && can(invite ? 'social.decide' : 'groups.decideJoinRequest') &&
            (reject === row.id && !invite ? <>
              <Input placeholder="拒绝理由（选填）" value={reason} onInput={e => setReason(e.currentTarget.value)} />
              <Button disabled={!enabled} onClick={() => setReject('')}>取消</Button>
              <Button disabled={!enabled} onClick={() => decide(row, false)}>确认拒绝</Button>
            </> : <>
              <Button disabled={!enabled} onClick={() => decide(row, true)}>同意</Button>
              <Button disabled={!enabled} onClick={() => { if (invite) void decide(row, false); else {setReject(row.id);setReason('');} }}>拒绝</Button>
            </>)}
        </ItemActions>
      </Item>;
    }}/>}
    {!last && !error && <More token={offset} paused={loading} load={()=>more(n=>n+50)}/>}
  </div>;
}
