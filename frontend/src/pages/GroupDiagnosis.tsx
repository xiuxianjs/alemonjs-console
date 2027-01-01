import { useAccount } from './Client';
import { useState } from 'preact/hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { admin } from '@/api/console';
import { Dialog, useConsole } from './shared';

type Scope = { platform: string; botId: string; groupId: string };
type Result = {
  channel: string;
  configured: boolean;
  pending: boolean;
  checked: number;
  warnings: string[];
  hits: { trigger: string; command: string; reasons: string[] }[];
};

export function GroupDiagnosis({ target }: { target?: Scope }) {
  const { can } = useConsole();
  const [open, setOpen] = useState(false);
  if (!['view.commands', 'view.events', 'view.moderation', 'groups.getGroupRules'].every(can)) return null;
  return (
    <>
      <Button type='button' title='检查指定群的指令与回复规则是否冲突，不发送消息' onClick={() => setOpen(true)}>
        按群诊断
      </Button>
      {open && <Diagnosis target={target} close={() => setOpen(false)} />}
    </>
  );
}
function Diagnosis({ target, close }: { target?: Scope; close: () => void }) {
  const { sessionId } = useConsole();
  const { current } = useAccount();
  const [scope, set] = useState({
    platform: target?.platform ?? current?.Platform ?? '',
    botId: target?.botId ?? current?.BotId ?? '',
    groupId: target?.groupId ?? '',
    channelId: '',
    userId: '',
    master: '',
    mention: ''
  });
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [result, show] = useState<Result>();
  const change = (key: string, value: string) => {
    set({ ...scope, [key]: value });
    show(undefined);
    fail('');
  };
  async function diagnose() {
    wait(true);
    fail('');
    show(undefined);
    try {
      const condition = (v: string) => (v === '' ? undefined : v === 'yes');
      show(await admin<Result>(sessionId, 'reply-diagnose', '', { ...scope, master: condition(scope.master), mention: condition(scope.mention) }));
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog title='按群诊断' close={close}>
      <p>只检查已保存的配置，不发送消息。未指定成员或身份时，列出可能命中的规则。</p>
      {!target && !current && <p role="status">请先在左上角选择机器人。</p>}
      <fieldset className='grid gap-3 sm:grid-cols-2' disabled={busy}>
        {(
          [
            ['groupId', '群或服务器 ID'],
            ['channelId', '频道 ID（选填）'],
            ['userId', '成员 ID（选填）']
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {label}
            <Input value={scope[key]} onInput={e => change(key, e.currentTarget.value.trim())} />
          </label>
        ))}
        {(
          [
            ['master', '机器人主人'],
            ['mention', '@机器人']
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {label}
            <select className='w-full rounded-md border bg-background p-2' value={scope[key]} onChange={e => change(key, e.currentTarget.value)}>
              <option value=''>不限</option>
              <option value='yes'>是</option>
              <option value='no'>否</option>
            </select>
          </label>
        ))}
      </fieldset>
      <Button variant='default' disabled={busy || !scope.platform || !scope.botId || !scope.groupId} onClick={diagnose}>
        {busy ? '检查中…' : '检查冲突'}
      </Button>
      {error && <p role='alert'>{error}</p>}
      {result && (
        <section role='status' className='stack break-all'>
          <strong>
            会话 {result.channel} · 符合条件的指令 {result.checked} 条
          </strong>
          {!result.configured && <p>本群没有已保存的分群规则，仅检查全局响应和指令。</p>}
          {result.pending && <p>尚未迁移的历史规则未参与检查。</p>}
          {!result.warnings.length && !result.hits.length && <p>当前条件下未发现已知冲突。</p>}
          {result.warnings.map(w => (
            <p key={w} className='warn'>
              {w}
            </p>
          ))}
          {result.hits.map(h => (
            <div key={h.trigger}>
              <b>{h.trigger}</b>
              {h.command !== h.trigger ? '（' + h.command + ' 的别名）' : ''} · {h.reasons.join('、')}
            </div>
          ))}
        </section>
      )}
    </Dialog>
  );
}
