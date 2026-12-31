import { useEffect, useRef, useState } from 'preact/hooks';
import { admin, AdminError } from '@/api/console';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useConfirm } from '@/components/ui/alert-dialog';
import { useConsole } from './shared';
import { useDraft } from './drafts';
import type { pluginSettings } from '../../../src/app/settings';

type Snapshot = ReturnType<typeof pluginSettings>;
type Values = Snapshot['values'];
const flags = [
  ['recent', '最近会话', '机器人在后台记录群聊和私聊，正文可查近 30 天。关闭后停止采集。'],
  ['statistics', '消息统计', '采集后续消息与指令的统计数据。'],
  ['activity', '成员活跃度', '记录群成员发言情况，保存后重载插件。']
] as const;
const grants = [['groupReaders', '群数据读取'], ['pushers', '消息推送'], ['moderators', '群管理（含读取）']] as const;
function form(values: Values) {
  return { ...values, groupReaders: values.groupReaders.join('\n'), pushers: values.pushers.join('\n'), moderators: values.moderators.join('\n') };

}
export default function PluginSettings() {
  const { sessionId } = useConsole();
  const ask = useConfirm();
  const [saved, setSaved] = useState<Snapshot>();
  const [draft, edit] = useState<ReturnType<typeof form>>();
  const [busy, lock] = useState(false);
  const [message, report] = useState('');
  const [error, fail] = useState('');
  const [conflict, setConflict] = useState(false);
  const interval = useRef<HTMLInputElement>(null);
  const invalidInterval = draft && (!Number.isInteger(draft.syncSeconds) || draft.syncSeconds < 60 || draft.syncSeconds > 86400);
  const initial = saved && form(saved.values);
  const changes = draft && initial ? (Object.keys(initial) as (keyof Values)[]).filter(k => JSON.stringify(initial[k]) !== JSON.stringify(draft[k])) : [];
  useDraft(changes.length > 0);
  async function load(save = false) {
    if (busy) return;
    if (save && invalidInterval) {
      interval.current?.focus();
      interval.current?.scrollIntoView({ block: 'center' });
      return;
    }
    if (save && !(await ask({ title: '保存插件配置', description: '将修改 ' + changes.length + ' 项配置。' +
      (changes.includes('database') ? '切换数据库不会迁移原有数据。' : '') +
      (grants.some(([k]) => changes.includes(k)) ? '请核对获得权限的插件包名。' : ''), action: '确认保存' }))) return;
    if (!save && changes.length && !(await ask({ title: '重新读取配置', description: '将放弃当前修改。', action: '重新读取' }))) return;
    lock(true);
    report('');
    fail('');
    try {
      const patch = Object.fromEntries(changes.map(k => [k, grants.some(([g]) => g === k) ? String(draft![k]).split(/[\s,，]+/).filter(Boolean) : draft![k]]));
      const result = await admin<Snapshot>(sessionId, 'plugin-settings', saved?.revision, save ? { op: 'save', patch } : { op: 'read' });
      setConflict(false);
      setSaved(result);
      edit(form(result.values));
      if (save) report(changes.includes('database') ? '已保存，请重启服务以切换数据库。' :
        changes.some(k => k === 'activity' || k === 'syncAccounts') ? '已保存，请重载插件使启动配置生效。' : '配置已保存。');
    } catch (e) {
      if (save && e instanceof AdminError && e.status === 409) setConflict(true);
      fail(e instanceof Error ? e.message : '配置请求失败');
    }
    finally { lock(false); }
  }
  async function reconcile() {
    if (busy || !initial || !draft) return;
    lock(true);
    try {
      const latest = await admin<Snapshot>(sessionId, 'plugin-settings', '', { op: 'read' });
      const merged = form(latest.values);
      const conflicts = changes.filter(key => JSON.stringify(merged[key]) !== JSON.stringify(initial[key]) &&
        JSON.stringify(merged[key]) !== JSON.stringify(draft[key]));
      if (conflicts.length) {
        const labels: Record<string,string> = { ...Object.fromEntries([...flags,...grants].map(([key,title]) => [key,title])),
          database:'数据库实例名', legacyRoot:'旧插件根目录', syncSeconds:'同步间隔', syncAccounts:'同步账号' };
        const accepted = await ask({
          title:'同一项配置已被修改',
          description: conflicts.map(key => labels[key]).join('、') + ' 有冲突。继续将把你的修改填入最新配置，确认保存后才写入。',
          action:'保留我的修改'
        });
        if (!accepted) return;
      }
      setSaved(latest);
      edit(Object.assign(merged, Object.fromEntries(changes.map(key => [key, draft[key]]))));
      setConflict(false);
      fail('');
      report('已读取最新配置并保留你的修改，请核对后保存。');
    } catch (e) {
      fail(e instanceof Error ? e.message : '无法读取最新配置');
    } finally {
      lock(false);
    }
  }
  useEffect(() => { void load(); }, []);
  function update(patch: Partial<ReturnType<typeof form>>) {
    edit(current => current && { ...current, ...patch });
    report('');
    if (!conflict) fail('');
  }
  return <div className='stack min-w-0'>
    <Card className='stack'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2>插件配置</h2>
        <Button variant='outline' disabled={busy} onClick={() => load()}>重新读取</Button>
      </div>
      <p>仅修改 alemonjs-console。恢复默认值后仍需保存。</p>
      {saved && <div className='flex flex-wrap gap-2'>
        <Button disabled={busy || !changes.length || conflict} onClick={() => load(true)}>保存配置{changes.length ? ' · ' + changes.length : ''}</Button>
        <Button disabled={busy || !changes.length} variant='outline' onClick={() => update(form(saved.values))}>撤销修改</Button>
        <Button disabled={busy} variant='outline' onClick={() => update(form(saved.defaults))}>恢复默认值</Button>
      </div>}
      {conflict && <Button variant='outline' disabled={busy} onClick={reconcile}>读取最新配置并保留修改</Button>}
      {error && <p role='alert'>{error}</p>}
      {(busy || message) && <p role='status'>{busy ? '正在处理配置…' : message}</p>}
    </Card>
    {draft && <fieldset disabled={busy} className='grid min-w-0 gap-4 lg:grid-cols-2'>
      <Card className='stack min-w-0'>
        <h3>会话与统计</h3>
        {flags.map(([k, title, hint]) => <div key={k} className='flex items-center justify-between gap-3'>
          <div><strong>{title}</strong><p>{hint}</p></div>
          <Switch aria-label={title} checked={draft[k]} onCheckedChange={v => update({ [k]: v })} />
        </div>)}
        <small>默认全部关闭。最近会话与消息统计即时生效。</small>
      </Card>
      <Card className='stack min-w-0'>
        <h3>基础配置</h3>
        <label>数据库实例名<Input value={draft.database} placeholder='留空使用本地 SQLite' onInput={e => update({ database: e.currentTarget.value })} /></label>
        <small>默认使用本地 SQLite。修改后重启服务，不自动迁移数据。</small>
        <label>旧插件根目录<Input value={draft.legacyRoot} placeholder='自动查找 qq-group-admin' onInput={e => update({ legacyRoot: e.currentTarget.value })} /></label>
        <small>默认自动查找，下次导入旧数据时生效。</small>
      </Card>
      <Card className='stack min-w-0'>
        <h3>通讯录同步</h3>
        <label>同步间隔（秒）<Input ref={interval} required aria-invalid={!!invalidInterval} aria-describedby='sync-interval-help' type='number' min={60} max={86400} value={draft.syncSeconds || ''} onInput={e => update({ syncSeconds: Number(e.currentTarget.value) })} /></label>
        <small id='sync-interval-help' className={invalidInterval ? 'warn' : ''}>
          {invalidInterval ? '请输入 60 至 86400 之间的整数秒数。' : '默认 1800 秒，范围 60–86400 秒。下次调度生效，已设置的同步策略优先。'}
        </small>
        <strong>补充同步账号</strong>
        <small>默认自动发现。手动补充的账号在重载插件后生效。</small>
        {draft.syncAccounts.map((a, i) => <div key={i} className='flex items-center gap-2'>
          {(['platform', 'botId'] as const).map(k => <Input key={k} className='min-w-0' aria-label={(k === 'platform' ? '平台' : '机器人 ID') + (i+1)} placeholder={k === 'platform' ? '平台' : '机器人 ID'} value={a[k]} onInput={e => update({ syncAccounts: draft.syncAccounts.map((row,j) => i === j ? { ...row, [k]: e.currentTarget.value } : row) })} />)}
          <Button variant='outline' onClick={() => update({ syncAccounts: draft.syncAccounts.filter((_,j) => i !== j) })}>移除</Button>
        </div>)}
        <Button variant='outline' onClick={() => update({ syncAccounts: [...draft.syncAccounts, { platform: '', botId: '' }] })}>添加账号</Button>
      </Card>
      <Card className='stack min-w-0'>
        <h3>插件授权</h3>
        <small>每行一个可信插件包名。默认不授权，保存后即时生效。</small>
        {grants.map(([k, title]) => <label key={k}>{title}<Textarea rows={2} value={draft[k]} onInput={e => update({ [k]: e.currentTarget.value })} /></label>)}
      </Card>
    </fieldset>}
  </div>;
}
