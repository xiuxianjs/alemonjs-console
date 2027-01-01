import { RefreshCw } from 'lucide-preact';
import { DetailView } from '@/components/ui/detail-view';
import { Loading } from '@/components/ui/skeleton';
import { useViewPreference } from './viewPreference';
import { List, useAccount } from './Client';
import { Avatar } from '@/components/ui/avatar';
import { Settings, Users, Send } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { admin, AdminError } from '@/api/console';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Dialog, useConsole } from './shared';
import { useDraft } from './drafts';
import type { pluginSettings } from '../../../src/app/settings';

type Snapshot = ReturnType<typeof pluginSettings>;
type Values = Snapshot['values'];
const flags = [
  ['recent', '最近会话', '机器人在后台记录群聊和私聊，正文可查近 30 天。关闭后停止采集。'],
  ['statistics', '消息统计', '采集后续消息与指令的统计数据。'],
  ['activity', '成员活跃度', '记录群成员发言情况，保存后重载插件。']
] as const;
const grantDetails = {
  groupReaders: [Users, '允许插件读取群数据'],
  pushers: [Send, '允许插件发起消息推送'],
  moderators: [Settings, '允许管理群聊，同时授予群数据读取权限']
} as const;
const grants = [
  ['groupReaders', '群数据读取'],
  ['pushers', '消息推送'],
  ['moderators', '群管理（含读取）']
] as const;
function form(values: Values) {
  return {
    ...values,
    groupReaders: values.groupReaders.join('\n'),
    pushers: values.pushers.join('\n'),
    moderators: values.moderators.join('\n')
  };
}
type Draft = ReturnType<typeof form>;
function PluginAccess({ draft, update }: { draft: Draft; update: (patch: Partial<Draft>) => void }) {
  const [bulk, setBulk] = useState<Draft>();
  const [grant, setGrant] = useState<typeof grants[number][0]>('groupReaders');
  const [selected, select] = useState('');
  const [name, type] = useState('');
  const [added, remember] = useState<string[]>([]);
  const names = (value: string) => value.split(/[\s,，]+/).filter(Boolean);
  const { state } = useConsole();
  const packages = [
    ...new Set([
      ...grants.flatMap(([key]) => names(draft[key])),
      ...added,
      ...(state.apps ?? []).map(app => app.name),
      ...(selected ? [selected] : [])
    ])
  ];
  const active = packages.includes(selected) ? selected : packages[0] || '';
  const candidate = name.trim();
  const valid = !!candidate && !/[\s,，]/.test(candidate);
  function add() {
    if (!valid) return;
    if (!packages.includes(candidate)) remember([...added, candidate]);
    select(candidate);
    type('');
  }
  return (
    <div className='plugin-access stack'>
      <label>
        授权对象
        <select value={active} onChange={e => select(e.currentTarget.value)} aria-label='授权插件'>
          {!packages.length && <option value=''>请先添加插件包名</option>}
          {packages.map(id => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </label>
      <div className='actions'>
        <Input
          aria-label='可信插件包名'
          placeholder='输入可信插件包名'
          value={name}
          onInput={e => type(e.currentTarget.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.isComposing) {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button variant='outline' disabled={!valid} onClick={add}>
          选择插件
        </Button>
      </div>
      <small>只授予所需权限，保存后生效。群管理已包含群数据读取。</small>
      <h3>社交管理</h3>
      <section className='settings-box'>
        {grants.map(([key, title]) => {
          const [Icon, description] = grantDetails[key];
          const current = names(draft[key]);
          const implied = key === 'groupReaders' && names(draft.moderators).includes(active);
          return (
            <div className='grant-row' key={key}>
              <i aria-hidden='true' className='scope-icon'>
                <Icon />
              </i>
              <span>
                {title}
                <small>{implied ? '已由群管理授予' : description}</small>
              </span>
              <Switch
                aria-label={title}
                checked={implied || current.includes(active)}
                disabled={!active || implied}
                onCheckedChange={on => {
                  select(active);
                  update({ [key]: (on ? [...current, active] : current.filter(v => v !== active)).join('\n') });
                }}
              />
            </div>
          );
        })}
      </section>
      <Button variant="outline" aria-haspopup="dialog" onClick={() => setBulk({...draft})}>批量编辑包名</Button>
      {bulk && <Dialog title="批量编辑包名" close={() => setBulk(undefined)}>
        <label>权限
          <select aria-label="批量编辑权限" value={grant} onChange={e=>setGrant(e.currentTarget.value as typeof grant)}>
            {grants.map(([key,title])=><option key={key} value={key}>{title}</option>)}
          </select>
        </label>
        <label>可信插件包名，每行一个
          <Textarea rows={5} value={bulk[grant]} onInput={e=>setBulk({...bulk,[grant]:e.currentTarget.value})}/>
        </label>
        <div className="actions">
          <Button onClick={()=>setBulk(undefined)}>取消</Button>
          <Button variant="default" onClick={()=>{
            update(Object.fromEntries(grants.map(([key])=>[key,bulk[key]])));
            setBulk(undefined);
          }}>应用到草稿</Button>
        </div>
      </Dialog>}
    </div>
  );
}
const sections = ['会话与统计', '基础配置', '通讯录同步', '插件授权'];
export default function PluginSettings({recordRequest = 0}: {recordRequest?: number}) {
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
  function grantSummary() {
    if (!draft || !initial) return '';
    const lines: string[] = [];
    for (const [key, label] of grants) {
      const before = new Set(initial[key].split(/[\s,，]+/).filter(Boolean));
      const after = new Set(draft[key].split(/[\s,，]+/).filter(Boolean));
      for (const [verb, delta] of [
        ['新增', [...after].filter(id => !before.has(id))],
        ['移除', [...before].filter(id => !after.has(id))]
      ] as const) {
        if (delta.length)
          lines.push(
            label + '将' + verb + ' ' + delta.slice(0, 5).join('、') + (delta.length > 5 ? ' 等 ' + delta.length + ' 项' : '') + '。'
          );
      }
    }
    return lines.join(' ');
  }
  const changes =
    draft && initial ? (Object.keys(initial) as (keyof Values)[]).filter(k => JSON.stringify(initial[k]) !== JSON.stringify(draft[k])) : [];
  const fieldLabels: Record<string, string> = {
    ...Object.fromEntries([...flags, ...grants].map(([key, title]) => [key, title])),
    database: '数据库实例名',
    legacyRoot: '旧插件根目录',
    syncSeconds: '同步间隔',
    syncAccounts: '同步账号'
  };
  const changedSections: number[] = changes.map(key => flags.some(([name]) => name === key) ? 0
    : grants.some(([name]) => name === key) ? 3 : key.startsWith('sync') ? 2 : 1);
  useDraft(changes.length > 0);
  async function load(save = false) {
    if (busy) return;
    if (save && invalidInterval) {
      changeSection(2);
      requestAnimationFrame(() => {
        interval.current?.focus();
        interval.current?.scrollIntoView({ block: 'center' });
      });
      return;
    }
    if (
      save &&
      !(await ask({
        title: '保存插件配置',
        description:
          '将修改 ' +
          changes.length +
          ' 项配置（' + changes.map(key => fieldLabels[key] || key).join('、') + '）。' +
          (changes.includes('database') ? '切换数据库不会迁移原有数据。' : '') +
          (grants.some(([k]) => changes.includes(k)) ? '请核对获得权限的插件包名。' + grantSummary() : ''),
        action: '确认保存'
      }))
    )
      return;
    if (!save && changes.length && !(await ask({ title: '重新读取配置', description: '将放弃当前修改。', action: '重新读取' }))) return;
    lock(true);
    report('');
    fail('');
    try {
      const patch = Object.fromEntries(
        changes.map(k => [
          k,
          grants.some(([g]) => g === k)
            ? String(draft![k])
                .split(/[\s,，]+/)
                .filter(Boolean)
            : draft![k]
        ])
      );
      const result = await admin<Snapshot>(sessionId, 'plugin-settings', saved?.revision, save ? { op: 'save', patch } : { op: 'read' });
      setConflict(false);
      setSaved(result);
      edit(form(result.values));
      if (save)
        report(
          changes.includes('database')
            ? '已保存，请重启服务以切换数据库。'
            : changes.some(k => k === 'activity' || k === 'syncAccounts')
              ? '已保存，请重载插件使启动配置生效。'
              : '配置已保存。'
        );
    } catch (e) {
      if (save && e instanceof AdminError && e.status === 409) setConflict(true);
      fail(e instanceof Error ? e.message : '配置请求失败');
    } finally {
      lock(false);
    }
  }
  async function reconcile() {
    if (busy || !initial || !draft) return;
    lock(true);
    try {
      const latest = await admin<Snapshot>(sessionId, 'plugin-settings', '', { op: 'read' });
      const merged = form(latest.values);
      const conflicts = changes.filter(
        key => JSON.stringify(merged[key]) !== JSON.stringify(initial[key]) && JSON.stringify(merged[key]) !== JSON.stringify(draft[key])
      );
      if (conflicts.length) {
        const accepted = await ask({
          title: '同一项配置已被修改',
          description: conflicts.map(key => fieldLabels[key]).join('、') + ' 有冲突。继续将把你的修改填入最新配置，确认保存后才写入。',
          action: '保留我的修改'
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
  useEffect(() => {
    void load();
  }, []);
  function update(patch: Partial<ReturnType<typeof form>>) {
    edit(current => current && { ...current, ...patch });
    report('');
    if (!conflict) fail('');
  }
  const { account, bots } = useAccount();
  const [section, changeSection] = useViewPreference<number>('settings.section', [0,1,2,3], 1);
  const fields = useRef<HTMLFieldSetElement>(null);
  const openedRequest = useRef(0);
  useEffect(() => {
    if (!recordRequest || !draft || openedRequest.current === recordRequest) return;
    openedRequest.current = recordRequest;
    openSection(0);
  }, [recordRequest, !!draft]);
  function openSection(index: number) {
    changeSection(index);
    fields.current?.closest('main')?.scrollTo(0, 0);
  }
  return (
    <div className='stack min-w-0 client-settings' data-section={section}>
      <List
        title='插件配置'
        entries={[1, 0, 2, 3].map(i => ({
          title: sections[i],
          active: section === i,
          icon: (['Database', 'Settings', 'RefreshCw', 'ShieldCheck'] as const)[i],
          hint: changedSections.includes(i) ? '未保存 · ' + changedSections.filter(n => n === i).length + ' 项' : ['消息记录与数据采集', '运行参数', '同步间隔与账号', '可信插件与访问权限'][i],
          run: () => openSection(i)
        }))}
      />
      <Card className='stack'>
        <div className='settings-heading'>
          <h2>
            <span className='section-caption'>{sections[section]}</span>
            <select className="mobile-caption" aria-label="配置分区" value={section}
              onChange={e=>openSection(Number(e.currentTarget.value))}>
              {[1,0,2,3].map(i=><option key={i} value={i}>{sections[i]}</option>)}
            </select>
          </h2>
          <Button className="settings-read" variant="outline" aria-label="重新读取" title="重新读取" disabled={busy} onClick={() => load()}>
            <RefreshCw size={16} aria-hidden="true"/><span>重新读取</span>
          </Button>
          {saved && (
            <Button className='settings-commit' disabled={busy || !changes.length || conflict} onClick={() => load(true)}>
              保存配置{changes.length ? ' · ' + changes.length : ''}
            </Button>
          )}
        </div>
        {changes.length > 0 && <p className='change-caption' role='status'>有 {changes.length} 项未保存的修改。保存将应用所有分区的修改。{changes.map(key => fieldLabels[key] || key).join('、')}</p>}
        {saved && (
          <div className='settings-secondary flex flex-wrap gap-2'>
            <Button disabled={busy || !changes.length} variant='outline' onClick={() => update(form(saved.values))}>
              撤销修改
            </Button>
            <Button disabled={busy} variant='outline' onClick={() => update(form(saved.defaults))}>
              恢复默认值
            </Button>
          </div>
        )}
        {conflict && (
          <Button variant='outline' disabled={busy} onClick={reconcile}>
            读取最新配置并保留修改
          </Button>
        )}
        {error && <p role='alert'>{error}</p>}
        {(busy || message) && <p role='status'>{busy ? '正在处理配置…' : message}</p>}
      </Card>
      {!draft && busy && <Loading variant="page">正在读取插件配置…</Loading>}
      {draft && (
        <fieldset ref={fields} disabled={busy} className='grid min-w-0 gap-4 lg:grid-cols-2'>
          <Card className='stack min-w-0' hidden={section !== 0}>
            <h3>会话与统计</h3>
            {flags.map(([k, title, hint]) => (
              <div key={k} className='flex items-center justify-between gap-3'>
                <div>
                  <strong>{title}</strong>
                  <p>{hint}</p>
                </div>
                <Switch aria-label={title} checked={draft[k]} onCheckedChange={v => update({ [k]: v })} />
              </div>
            ))}
            <small>最近会话与消息统计保存后即时生效。群成员活跃度需要重载插件。</small>
          </Card>
          <Card className='stack min-w-0' hidden={section !== 1}>
            <h3>基础配置</h3>
            <DetailView title="运行参数与机器人账号">
            <section className='settings-overview'>
              <div className='settings-product'>
                <Settings size={20} />
                <b>ALemonJS Console</b>
                <small>v{import.meta.env.FRAMEWORK_VERSION}</small>
              </div>
              {!!bots.length && (
                <>
                  <h3>机器人账号</h3>
                  <div className='settings-box'>
                    {bots.map(row => (
                      <div className='flex items-center gap-2 p-2' key={row.key}>
                        <Avatar groupId={row.key} name={row.Platform} />
                        <span>
                          {row.BotId} · {row.Platform}
                        </span>
                        <small>
                          {row.routingBlocked ? '路由受限' : row.state === 'ready' ? '在线' : row.state === 'offline' ? '离线' : '已记录'}
                          {account === row.key ? ' · 当前' : ''}
                        </small>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
            </DetailView>
            <h3>存储与迁移</h3>
            <label>
              数据库实例名
              <Input value={draft.database} placeholder='留空使用本地 SQLite' onInput={e => update({ database: e.currentTarget.value })} />
            </label>
            <small>默认使用本地 SQLite。修改后重启服务，不自动迁移数据。</small>
            <label>
              旧插件根目录
              <Input
                value={draft.legacyRoot}
                placeholder='自动查找 qq-group-admin'
                onInput={e => update({ legacyRoot: e.currentTarget.value })}
              />
            </label>
            <small>默认自动查找，下次导入旧数据时生效。</small>
          </Card>
          <Card className='stack min-w-0' hidden={section !== 2}>
            <h3>通讯录同步</h3>
            <label>
              同步间隔（秒）
              <Input
                ref={interval}
                required
                aria-invalid={!!invalidInterval}
                aria-describedby='sync-interval-help'
                type='number'
                min={60}
                max={86400}
                value={draft.syncSeconds || ''}
                onInput={e => update({ syncSeconds: Number(e.currentTarget.value) })}
              />
            </label>
            <small id='sync-interval-help' className={invalidInterval ? 'warn' : ''}>
              {invalidInterval
                ? '请输入 60 至 86400 之间的整数秒数。'
                : '默认 1800 秒，范围 60–86400 秒。下次调度生效，已设置的同步策略优先。'}
            </small>
            <strong>补充同步账号</strong>
            <small>默认自动发现。手动补充的账号在重载插件后生效。</small>
            <div className="sync-account-list">
            {draft.syncAccounts.map((a, i) => (
              <div key={i} className='flex items-center gap-2'>
                {(['platform', 'botId'] as const).map(k => (
                  <Input
                    key={k}
                    className='min-w-0'
                    aria-label={(k === 'platform' ? '平台' : '机器人 ID') + (i + 1)}
                    placeholder={k === 'platform' ? '平台' : '机器人 ID'}
                    value={a[k]}
                    onInput={e =>
                      update({ syncAccounts: draft.syncAccounts.map((row, j) => (i === j ? { ...row, [k]: e.currentTarget.value } : row)) })
                    }
                  />
                ))}
                <Button variant='outline' onClick={() => update({ syncAccounts: draft.syncAccounts.filter((_, j) => i !== j) })}>
                  移除
                </Button>
              </div>
            ))}
            </div>
            <Button variant='outline' onClick={() => update({ syncAccounts: [...draft.syncAccounts, { platform: '', botId: '' }] })}>
              添加账号
            </Button>
          </Card>
          <Card className='stack min-w-0' hidden={section !== 3}>
            <h3>插件授权</h3>
            <PluginAccess draft={draft} update={update} />
          </Card>
        </fieldset>
      )}
    </div>
  );
}
