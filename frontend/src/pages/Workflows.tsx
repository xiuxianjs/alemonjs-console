import { DetailView } from '@/components/ui/detail-view';
import { WindowRows, More, appendRows } from '@/components/ui/continuous';
import { useWorkspaceValue } from '@/lib/workspaceState';
import {Pane, useAccount} from './Client';
import { ListChecks } from 'lucide-preact';
import { TimerLedger } from './TimerLedger';
import { Allowed } from './shared';
import { SearchInput } from '@/components/ui/input-group';
import { ButtonGroup } from '@/components/ui/button-group';
import { Field, FieldGroup } from '@/components/ui/field';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { useDraft } from './drafts';

import { ToggleGroup } from '@/components/ui/toggle-group';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { resolveAPIUrl } from '@/api/runtime';
import { useRef, useState } from 'preact/hooks';
import {
  admin,
  type Predicate,
  type FlowSample,
  type Condition,
  type Operation,
  type Workflow,
  type Destination,
  type FlowReport,
  type Trigger
} from '@/api/console';
import { FlowMessage, ResultSample, type DraftData } from './FlowMessage';
import { Dialog, Picture, useConsole } from './shared';
import './workflow.scss';

const triggerNames = { webhook: 'Webhook', timer: '定时触发' };
const fields = {
  targetId: '目标 ID',
  scope: '会话类型',
  platform: '平台',
  botId: '机器人 ID',
  result: '插件结果',
  time: '时间 HH:mm',
  trigger: '触发方式'
};
const operators = { eq: '等于', ne: '不等于', contains: '包含', prefix: '开头为', gt: '数字大于', lt: '数字小于' };
const rooms = { group: '群聊', channel: '频道', c2c: '单聊', direct: '频道私信' };
const weekdays = [1, 2, 3, 4, 5, 6, 0];
const blank: Destination = { scope: 'group', targetId: '', botId: '', platform: 'qq-bot' };
const webhook: Trigger = { kind: 'webhook', target: blank };
const clock: Trigger = { kind: 'timer', at: '09:00', days: weekdays, target: blank };
const send = (text = ''): Operation => ({ kind: 'send', text });
const condition = (): Condition => ({
  kind: 'if',
  field: 'scope',
  operator: 'eq',
  value: 'group',
  yes: [send('群聊通知')],
  no: [send('通知')]
});
const defaultsFor = (kind: Trigger['kind']) =>
  kind === 'timer'
    ? { name: '每日提醒', steps: [send('早上好，新的一天开始了！')] }
    : { name: 'Webhook 通知', steps: [send('{{payload.text}}')] };
function makeDraft(target: Destination, timer = false): Workflow {
  return {
    id: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
    ...defaultsFor(timer ? 'timer' : 'webhook'),
    enabled: false,
    trigger: { ...(timer ? clock : webhook), target }
  };
}
function sample(w: Workflow): FlowSample {
  const now = new Date();
  const date = new Date(+now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return {
    body: JSON.stringify({ text: '构建完成', status: 'ok' }, null, 2),
    date: date + 'T' + (w.trigger.kind === 'timer' ? w.trigger.at : '09:00')
  };
}
function Target({ value: v, set }: { value: Destination; set: (v: Destination) => void }) {
  return (
    <FieldGroup className='wfFields'>
      <Field label='会话'>
        {(control) => (
          <NativeSelect {...control} value={v.scope} onChange={(e) => set({ ...v, scope: e.currentTarget.value as Destination['scope'] })}>
            {Object.entries(rooms).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field label={fields.targetId} required error={!v.targetId.trim() ? '请填写' + fields.targetId : undefined}>
        {(control) => <Input {...control} placeholder='必填' value={v.targetId} onInput={(e) => set({ ...v, targetId: e.currentTarget.value })} />}
      </Field>
      <small>{v.botId ? '发送账号 · ' + v.platform + ' · ' + v.botId : '请先在左上角选择机器人'}</small>
    </FieldGroup>
  );
}
function Endpoint({ id }: { id: string }) {
  const ask = useConfirm();
  const { state, sessionId, save } = useConsole();
  const [secret, set] = useState('');
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const exists = !!secret || state.configuredHooks?.includes(id);
  async function rotate() {
    if (
      exists &&
      !(await ask({
        title: '更新令牌',
        description: '更新令牌后，原调用方将无法再使用旧令牌。继续更新？',
        action: '更新令牌',
        destructive: true
      }))
    )
      return;
    wait(true);
    fail('');
    try {
      set((await admin<{ secret: string }>(sessionId, 'rotate-hook', state.revision, { id })).secret);
      await save('state', undefined);
    } catch (e) {
      fail(e instanceof Error ? e.message : '生成失败');
    } finally {
      wait(false);
    }
  }
  return (
    <div className='wfHook'>
      <label>
        POST · JSON 请求地址
        <Input readOnly onFocus={(e) => e.currentTarget.select()} value={resolveAPIUrl('api/console/hooks/' + id)} />
      </label>
      <Allowed action='rotate-hook'>
        <Button onClick={rotate} disabled={busy}>
          {exists ? '更新独立令牌' : '生成独立令牌'}
        </Button>
      </Allowed>
      {secret && (
        <label>
          Authorization 请求头 · 仅本次显示
          <Input readOnly onFocus={(e) => e.currentTarget.select()} value={'Bearer ' + secret} />
        </label>
      )}
      {error && <small className='warn'>{error}</small>}
    </div>
  );
}
function Start({ value: t, set }: { value: Trigger; set: (v: Trigger) => void }) {
  const { state } = useConsole();
  return (
    <section className='wfNode wfStart'>
      <div className='row'>
        <strong>触发器</strong>
        <ToggleGroup
          label='触发器类型'
          value={t.kind}
          items={(['webhook', 'timer'] as const).map((value) => ({ value, label: triggerNames[value] }))}
          onValueChange={(kind) => set({ ...(kind === 'timer' ? clock : webhook), target: t.target })}
        />
      </div>
      {t.kind === 'webhook' ? (
        <>
          <Target value={t.target} set={(target) => set({ ...t, target })} />
          <small>保存后生成独立令牌。仅接收扁平 JSON，对外发送目标固定。</small>
        </>
      ) : (
        <>
          <DetailView title="执行时间与日期" label={`执行时间 · ${t.at} · ${t.days.length === 7 ? '每天' : t.days.length ? '每周 ' + t.days.length + ' 天' : '未选日期'}`}>
          <div className='actions'>
            <Input type='time' aria-label='执行时间' value={t.at} onInput={(e) => set({ ...t, at: e.currentTarget.value })} />
            <small>服务器时区 · {state.timezone}</small>
          </div>
          <small>同一任务每分钟只登记一次。重启、执行失败或中断后，本分钟不会自动重试。</small>
          <div className='wfDays'>
            <div className='row'>
              <span>执行日期</span>
              <small>{t.days.length === 7 ? '每天' : t.days.length ? '每周 ' + t.days.length + ' 天' : '请至少选择一天'}</small>
            </div>
            <ToggleGroup
              multiple
              label='执行日期'
              value={t.days}
              items={weekdays.map((value) => ({ value, label: '周' + '日一二三四五六'[value] }))}
              onValueChange={(days) => set({ ...t, days })}
            />
          </div>
          </DetailView>
          <Target value={t.target} set={(target) => set({ ...t, target })} />
          <small>主动发送需要平台支持。启用前请核对机器人与目标 ID。</small>
        </>
      )}
    </section>
  );
}
type Node = Operation | Condition;
const initialRule: Predicate = { field: 'targetId', operator: 'eq', value: '' };
type RuleGroup = { mode: 'all' | 'any'; rules: Predicate[] };
function Tests({ group, set, trigger }: { trigger: Trigger['kind']; group: RuleGroup; set: (g: RuleGroup) => void }) {
  return (
    <div className='wfTests'>
      <div className='actions'>
        <NativeSelect
          aria-label='条件关系'
          value={group.mode}
          onChange={(e) => set({ ...group, mode: e.currentTarget.value as RuleGroup['mode'] })}
        >
          <option value='all'>全部满足</option>
          <option value='any'>任一满足</option>
        </NativeSelect>
        <Button disabled={group.rules.length >= 8} onClick={() => set({ ...group, rules: [...group.rules, initialRule] })}>
          ＋ 添加条件
        </Button>
      </div>
      {group.rules.map((r, i) => {
        const patch = (v: Partial<Predicate>) => set({ ...group, rules: group.rules.map((o, j) => (j === i ? { ...o, ...v } : o)) });
        const dynamic = r.field.includes('.');
        return (
          <div className='wfCompare' key={i}>
            <NativeSelect
              aria-label='判断字段'
              value={dynamic ? r.field.split('.')[0] + '.' : r.field}
              onChange={(e) => patch({ field: e.currentTarget.value as Predicate['field'] })}
            >
              {Object.entries({
                ...fields,
                ...(trigger === 'webhook' || r.field.startsWith('payload.') ? { 'payload.': 'Webhook 字段' } : {}),
                'result.': '结果字段'
              }).map(([k, t]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label='判断方式'
              value={r.operator}
              onChange={(e) => patch({ operator: e.currentTarget.value as Predicate['operator'] })}
            >
              {Object.entries(operators).map(([k, t]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
            </NativeSelect>
            <Input aria-label='比较值' value={r.value} placeholder='比较值' onInput={(e) => patch({ value: e.currentTarget.value })} />
            <Button
              title='移除条件'
              disabled={group.rules.length === 1}
              onClick={() => set({ ...group, rules: group.rules.filter((_, j) => j !== i) })}
            >
              ×
            </Button>
            {dynamic && (
              <Input
                className='wfKey'
                placeholder='字段名，如 status'
                aria-label='字段名'
                value={r.field.split('.')[1]}
                onInput={(e) => patch({ field: (r.field.split('.')[0] + '.' + e.currentTarget.value) as Predicate['field'] })}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
function Branches({ s, patch, data }: { s: Condition; patch: (s: Condition) => void; data: DraftData }) {
  const branches = s.branches ?? [];
  const first = { field: s.field, operator: s.operator, value: s.value };
  return (
    <>
      <small>按顺序判断，执行首个匹配的分支，随后继续主流程。</small>
      <Tests
        trigger={data.trigger}
        group={{ mode: s.mode ?? 'all', rules: [first, ...(s.extra ?? [])] }}
        set={(v) => patch({ ...s, ...v.rules[0], mode: v.mode, extra: v.rules.slice(1) })}
      />
      <div className={'wfFork ' + (branches.length ? 'multi' : '')}>
        <div>
          <b>满足</b>
          <Actions data={data} branch items={s.yes} set={(ops) => patch({ ...s, yes: ops as Operation[] })} />
        </div>
        {branches.map((b, i) => {
          const edit = (v: Partial<typeof b>) => patch({ ...s, branches: branches.map((x, j) => (i === j ? { ...x, ...v } : x)) });
          return (
            <div key={i}>
              <div className='row'>
                <b>否则如果 · 分支 {i + 2}</b>
                <Button onClick={() => patch({ ...s, branches: branches.filter((_, j) => i !== j) })}>删除分支</Button>
              </div>
              <Tests trigger={data.trigger} group={b} set={edit} />
              <Actions data={data} branch items={b.then} set={(ops) => edit({ then: ops as Operation[] })} />
            </div>
          );
        })}
        <div>
          <b>{branches.length ? '默认分支' : '不满足'}</b>
          <Actions data={data} branch items={s.no} set={(ops) => patch({ ...s, no: ops as Operation[] })} />
        </div>
      </div>
      <Button
        disabled={branches.length >= 6}
        onClick={() => patch({ ...s, branches: [...branches, { mode: 'all', rules: [initialRule], then: [send()] }] })}
      >
        ＋ 否则如果
      </Button>
    </>
  );
}
function Actions({ items, set, data, branch = false }: { data: DraftData; items: Node[]; set: (nodes: Node[]) => void; branch?: boolean }) {
  const { state } = useConsole();
  const actions = state.actions;
  const move = (i: number, j: number) => {
    const next = [...items];
    next.splice(j, 0, ...next.splice(i, 1));
    set(next);
  };
  return (
    <>
      {items.map((s, i) => {
        const context = {
          ...data,
          previous: [
            ...data.previous,
            ...items
              .slice(0, i)
              .flatMap((n) => (n.kind === 'if' ? [...n.yes, ...(n.branches ?? []).flatMap((b) => b.then), ...n.no] : [n]))
              .flatMap((n) => (n.kind === 'call' ? [n.action] : []))
          ]
        };
        const patch = (node: Node) => set(items.map((n, j) => (j === i ? node : n)));
        const action = s.kind === 'call' ? actions.find((a) => a.id === s.action) : undefined;
        return (
          <section key={i} className={'wfNode wf-' + s.kind}>
            <div className='row'>
              <strong>
                {s.kind === 'delay' ? '延时执行' : s.kind === 'if' ? '条件判断' : s.kind === 'send' ? '发送消息' : '调用插件'}
              </strong>
              <div className='actions'>
                <ButtonGroup label={'第 ' + (i + 1) + ' 个节点排序'}>
                  <Button aria-label='上移' title='上移' disabled={!i} onClick={() => move(i, i - 1)}>
                    ↑
                  </Button>
                  <Button aria-label='下移' title='下移' disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>
                    ↓
                  </Button>
                </ButtonGroup>
                <Button aria-label='移除节点' title='移除节点' onClick={() => set(items.filter((_, j) => i !== j))}>
                  ×
                </Button>
              </div>
            </div>
            {s.kind === 'if' ? (
              <Branches s={s} patch={patch} data={context} />
            ) : s.kind === 'delay' ? (
              <label>
                等待秒数 · 1 至 3600
                <Input
                  type='number'
                  min={1}
                  max={3600}
                  value={s.seconds || ''}
                  onInput={(e) => patch({ ...s, seconds: Number(e.currentTarget.value) })}
                />
              </label>
            ) : s.kind === 'send' ? (
              <FlowMessage node={s} apply={patch} context={context} />
            ) : (
              <>
                <NativeSelect aria-label='插件动作' value={s.action} onChange={(e) => patch({ ...s, action: e.currentTarget.value })}>
                  {!action && <option value={s.action}>{s.action ? s.action + ' · 不可用' : '选择插件动作'}</option>}
                  {actions.map((a) => (
                    <option value={a.id} key={a.id}>
                      {a.app} · {a.title}
                    </option>
                  ))}
                </NativeSelect>
                <Input
                  aria-label='动作参数'
                  value={s.input}
                  placeholder='输入参数，可用模板变量'
                  onInput={(e) => patch({ ...s, input: e.currentTarget.value })}
                />
                <small>{action ? '示例返回 · ' + action.example : '请先加载声明 consoleActions 的插件'}</small>
              </>
            )}
          </section>
        );
      })}
      <div className='actions wfAdd'>
        {!branch && <Button onClick={() => set([...items, condition()])}>＋ 条件判断</Button>}
        <Button onClick={() => set([...items, { kind: 'delay', seconds: 5 }])}>＋ 延时</Button>
        <Button onClick={() => set([...items, { kind: 'call', action: actions[0]?.id ?? '', input: '' }])}>＋ 调用插件</Button>
        <Button onClick={() => set([...items, send()])}>＋ 发送消息</Button>
      </div>
    </>
  );
}
const status = { waiting: '等待中', success: '运行完成', failed: '运行失败', skipped: '未触发' };
function PreviewImage({ png, filename }: { png: string; filename: string }) {
  const [open, show] = useState(false);
  const url = 'data:image/png;base64,' + png;
  return (
    <>
      <Button variant='ghost' className='wfZoom' title='放大预览' onClick={() => show(true)}>
        <img src={url} alt='工作流设计图预览' />
      </Button>
      {open && (
        <Dialog title='图文消息 · 设计图' close={() => show(false)}>
          <img style={{ display: 'block', maxWidth: '100%', margin: '16px auto' }} alt='设计图大图' src={url} />
          <a href={url} download={filename}>
            下载 PNG ↓
          </a>
        </Dialog>
      )}
    </>
  );
}
function Result({ report: r }: { report: FlowReport }) {
  return (
    <div className='wfResult'>
      <b>{status[r.status]}</b>
      {r.steps.map((s, i) => (
        <div className={'wfStep ' + s.status} key={i}>
          <div className='row'>
            <strong>
              {i + 1} · {s.title}
            </strong>
            <small>{s.ms} ms</small>
          </div>
          <p>{s.detail || { ok: '完成', skip: '跳过', error: '失败' }[s.status]}</p>
          {s.parts && (
            <div className='wfBubble'>
              {s.parts.map((part, j) =>
                part.type === 'canvas' ? (
                  <div key={j}>
                    <PreviewImage png={part.value} filename={'workflow-' + (i + 1) + '-' + (j + 1) + '.png'} />
                    {part.clipped && <small className='warn'>文字超出图层，请调整字号或高度。</small>}
                  </div>
                ) : part.type === 'image' ? (
                  <Picture key={j} id={part.value} />
                ) : (
                  <span key={j}>{part.type === 'mention' ? '@' + part.value : part.value}</span>
                )
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
export default function Workflows({initialId}: {initialId?:string}) {
  const ask = useConfirm();
  const { state, sessionId, busy, save, can } = useConsole();
  const {current,account} = useAccount();
  const draft = (timer = false) => makeDraft(current ? {
    ...blank, platform: current.Platform, botId: String(current.BotId)
  } : blank, timer);
  const belongs = ({trigger:{target}}: Workflow) => !!current &&
    (target.platform === current.Platform && String(target.botId) === String(current.BotId));
  const list = state.workflows.filter(belongs);
  const [query, search] = useWorkspaceValue<string>('workflows.query', '');
  const matching = list.filter((x) =>
    [x.name, triggerNames[x.trigger.kind], x.trigger.kind === 'timer' ? x.trigger.at : '']
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );
  const [lastWorkflow, rememberWorkflow] = useWorkspaceValue<string>('workflow.selected', '');
  const [w, edit] = useState(() => list.find(item => item.id === (initialId || lastWorkflow)) ?? list[0] ?? draft());
  const [input, fill] = useState(() => sample(w));
  const [examples, mock] = useState<Record<string, string>>({});
  const used = state.actions.filter((a) =>
    w.steps
      .flatMap((s) => (s.kind === 'if' ? [...s.yes, ...(s.branches ?? []).flatMap((b) => b.then), ...s.no] : [s]))
      .some((n) => n.kind === 'call' && n.action === a.id)
  );
  const [result, show] = useState<FlowReport>();
  type Archive = { retentionDays?: number; page: number; more: boolean; active: boolean; records: FlowReport[] };
  const [archive, setArchive] = useState<Archive & { filter: string; all: boolean }>();
  const [retry, setRetry] = useState<[boolean, number, string, boolean]>();
  const [stepView, viewSteps] = useState(false);
  const [simulate, setSimulate] = useState(false);
  const [runs, history] = useState<FlowReport[]>();
  const [error, fail] = useState('');
  const [loading, wait] = useState(false);
  const [changed, mark] = useState(false);
  // Keep the initial value per trigger, including a saved task's non-default fields.
  const defaults = useRef(new Map<Trigger['kind'], Trigger>([[w.trigger.kind, w.trigger]]));
  const [revision, base] = useState(state.revision);
  const triggers = useRef(new Map<Trigger['kind'], Trigger>());
  const hidden = [...triggers.current]
    .filter(([kind, t]) => kind !== w.trigger.kind && JSON.stringify(t) !== JSON.stringify(defaults.current.get(kind)))
    .map(([kind]) => triggerNames[kind]);
  const dirty = changed || hidden.length > 0;
  useDraft(dirty);
  const saved = list.find((f) => f.id === w.id);
  const original = useRef(w);
  const request = useRef(0);
  const change = (patch: Partial<Workflow>) => {
    request.current++;
    wait(false);
    edit({ ...w, ...patch });
    mark(JSON.stringify({ ...w, ...patch }) !== JSON.stringify(original.current));
    show(undefined);
    setRetry(undefined);
    fail('');
  };
  async function select(next: Workflow, force = false) {
    if (!force && dirty && !(await ask({ title: '切换工作流', description: '放弃未保存的修改？', action: '放弃修改', destructive: true })))
      return;
    request.current++;
    wait(false);
    if (list.some(item => item.id === next.id) || force) rememberWorkflow(next.id);
    original.current = next;
    triggers.current.clear();
    defaults.current.clear();
    defaults.current.set(next.trigger.kind, next.trigger);
    edit(next);
    mock({});
    fill(sample(next));
    show(undefined);
    mark(false);
    setRetry(undefined);
    fail('');
    setSimulate(false);
    viewSteps(false);
    history(undefined);
    setArchive(undefined);
    base(state.revision);
  }
  async function persist(remove = false) {
    if (revision !== state.revision) {
      fail('配置已更新，请重新选择任务后编辑');
      return;
    }
    if (remove && !(await ask({ title: '删除工作流', description: '删除工作流「' + w.name + '」？', action: '删除', destructive: true })))
      return;
    if (
      !remove &&
      hidden.length &&
      !(await ask({
        title: '只保存当前触发器？',
        description: '当前为「' + triggerNames[w.trigger.kind] + '」。保存后将丢弃「' + hidden.join('、') + '」的临时修改。',
        action: '仅保存当前触发器',
        destructive: true
      }))
    )
      return;
    const all = state.workflows;
    const next = remove ? all.filter((x) => x.id !== w.id) : saved ? all.map((x) => (x.id === w.id ? w : x)) : [...all, w];
    const updated = await save('workflows', next);
    if (updated) {
      select(updated.workflows.find((x) => x.id === w.id && belongs(x)) ?? updated.workflows.find(belongs) ?? draft(), true);
      base(updated.revision);
    }
  }
  function returnToPreview() {
    request.current++;
    wait(false);
    setRetry(undefined);
    fail('');
    history(undefined);
    setArchive(undefined);
  }
  async function run(realHistory = false, page = 0, filter = '', all = false) {
    const id = ++request.current;
    setRetry(undefined);
    fail('');
    show(undefined);
    wait(true);
    try {
      if (page > 0) {
        const data = await admin<Archive>(sessionId, 'flow-history', '', {
          archive: true, account,
          ...(all ? { all } : { flowId: w.id }),
          page,
          ...(filter ? { status: filter } : {})
        });
        if (id === request.current) {
          setArchive({ ...data, filter, all });
          history(old=>appendRows(old,data.records,page===1?0:old?.length??0));
        }
      } else if (realHistory) {
        const records = await admin<FlowReport[]>(sessionId, 'flow-history', '', {account});
        if (id === request.current) {
          setArchive(undefined);
          history(records.filter((r) => r.id === w.id));
        }
      } else {
        history(undefined);
        const report = await admin<FlowReport>(sessionId, 'flow-preview', '', { flow: w, sample: input, examples });
        if (id === request.current) show(report);
      }
    } catch (e) {
      if (id === request.current) {
        fail(e instanceof Error ? e.message : '读取失败');
        setRetry([realHistory, page, filter, all]);
      }
    } finally {
      if (id === request.current) wait(false);
    }
  }
  if (!current && !state.workflowError) return <p role='status'>请在左上角选择机器人后查看工作流。</p>;
  if (state.workflowError) return <><Alert variant='warning'>{state.workflowError}</Alert><TimerLedger /></>;
  return (
    <div className='wf'>
      <Pane><fieldset disabled={busy} aria-label="自动化工作流" className="min-w-0 border-0 p-0"><Card className="client-tasks">
        {!!list.length && (
            <div className='actions mb-2'>
              <SearchInput placeholder='搜索任务、触发方式或时间' value={query} onValueChange={search} />
              {query && <small role='status'>{matching.length ? '匹配 ' + matching.length + ' 个任务' : '没有匹配的任务'}</small>}
            </div>
        )}
        <div className='row'>
          <div>
            <small>
              {list.filter((x) => x.enabled).length} 个运行中 · {list.length} 个已保存
            </small>
          </div>
          <Allowed action='workflows'>
            <div className='actions task-create'>
              <Button onClick={() => select(draft())}>
                ＋ Webhook
              </Button>
              <Button onClick={() => select(draft(true))}>＋ 定时任务</Button>
            </div>
          </Allowed>
        </div>
        {!list.length && <small className="task-empty">暂无已保存的任务</small>}
        {!!list.length && (
          <>
            <div className='actions wfList'>
              {<WindowRows scope={"Workflowsmatching:"+(query)} estimate={67} rows={matching} render={(x) => (
                <Button
                  key={x.id}
                  aria-current={x.id === w.id ? 'true' : undefined}
                  variant={x.id === w.id ? 'selected' : 'outline'}
                  onClick={() => { if (x.id !== w.id) void select(x); }}
                >
                  <span className="workflow-entry"><b>{x.name}</b>
                    <small>{x.enabled ? '运行中' : '已停用'} · {x.trigger.kind === 'timer' ? x.trigger.at : triggerNames[x.trigger.kind]}</small>
                  </span>
                </Button>
              )}/>}
            </div>
          </>
        )}
      </Card></fieldset></Pane>
      <div className="wfBody" data-history={!!runs} data-simulate={!runs && simulate} data-steps={stepView}>
        <div className="flow-tabs">
          <button aria-pressed={!runs && !simulate} onClick={()=>{setSimulate(false); returnToPreview();}}>编辑流程</button>
          <Allowed action="flow-preview"><button aria-pressed={!runs && simulate} onClick={()=>{setSimulate(true); returnToPreview();}}>模拟运行</button></Allowed>
          <Allowed action="flow-history">
            <button aria-pressed={!!runs&&!archive} disabled={loading} onClick={()=>{ if (!runs || archive) void run(true); }}>运行记录</button>
            <button aria-pressed={!!archive} disabled={loading} onClick={()=>{ if (!archive?.all) void run(true,1,'',true); }}>历史归档</button>
          </Allowed>
          <TimerLedger />
          {error && <Alert variant="warning"><span>{error}</span>
            {retry && <Button variant="outline" disabled={loading} onClick={() => run(...retry)}>
              {retry[0] ? '重新读取记录' : '重新模拟'}
            </Button>}
          </Alert>}
        </div>
        <div>
          {!can('workflows') && saved && (
            <Card>
              <h2>{saved.name}</h2>
              <p>
                {saved.enabled ? '启用' : '停用'} · {saved.trigger.kind} · {saved.steps.length} 个步骤
              </p>
              {saved.trigger.kind === 'webhook' && <Endpoint key={saved.id} id={saved.id} />}
              <DetailView title="查看配置">
                <pre className='whitespace-pre-wrap break-all'>{JSON.stringify(saved, null, 2)}</pre>
              </DetailView>
            </Card>
          )}
          <Allowed action='workflows'>
            <div className='wfBar row'>
              <Input aria-label='任务名称' maxLength={60} value={w.name} onInput={(e) => change({ name: e.currentTarget.value })} />
              <div className='actions'>
                {dirty && <Badge variant='secondary'>未保存</Badge>}
                <label>
                  <Switch checked={w.enabled} onCheckedChange={(enabled) => change({ enabled })} /> 启用
                </label>
                {saved && (
                  <Button variant='destructive' onClick={() => persist(true)} disabled={busy}>
                    删除
                  </Button>
                )}
                <Button variant='default' onClick={() => persist()} disabled={busy || loading}>
                  {w.enabled ? '保存并启用' : '保存任务'}
                </Button>
              </div>
            </div>
          </Allowed>
          <Allowed action='workflows'>
            <div className='wfBoard'>
              {!!hidden.length && (
                <p className='warn' role='status'>
                  另有未保存的触发器设置 · {hidden.join('、')}。切换回对应类型可继续编辑。
                </p>
              )}
              <div className="workflow-views" role="group" aria-label="流程内容">
                <button aria-pressed={!stepView} onClick={()=>viewSteps(false)}>触发条件</button>
                <button aria-pressed={stepView} onClick={()=>viewSteps(true)}>执行步骤 · {w.steps.length}</button>
              </div>
              <Start
                value={w.trigger}
                set={(trigger) => {
                  if (trigger.kind !== w.trigger.kind) {
                    if (!defaults.current.has(trigger.kind)) defaults.current.set(trigger.kind, trigger);
                    triggers.current.set(w.trigger.kind, w.trigger);
                    trigger = triggers.current.get(trigger.kind) ?? trigger;
                  }
                  const from = defaultsFor(w.trigger.kind);
                  const to = defaultsFor(trigger.kind);
                  change({
                    trigger,
                    ...(!saved && w.name === from.name ? { name: to.name } : {}),
                    ...(!saved && JSON.stringify(w.steps) === JSON.stringify(from.steps) ? { steps: to.steps } : {})
                  });
                  if (trigger.kind === 'timer') fill({ ...input, date: input.date.slice(0, 10) + 'T' + trigger.at });
                }}
              />
              {w.trigger.kind === 'webhook' && saved?.trigger.kind === 'webhook' && <Endpoint key={w.id} id={w.id} />}
              <div className="workflow-steps">
              <Actions
                data={{
                  trigger: w.trigger.kind,
                  previous: [],
                  examples,
                  input: { ...input, ...w.trigger.target }
                }}
                items={w.steps}
                set={(steps) => change({ steps })}
              />
              <span className='wfEnd'>结束</span></div>
            </div>
          </Allowed>
        </div>
        {(can('flow-history') || can('flow-preview')) && (
          <Card as='aside'>
            <div className='row'>
              <h2>{runs?'执行详情':'运行检查'}</h2>
            </div>
            {runs ? (
              <>
                <div className="actions">
                  {can('flow-preview') && <Button onClick={()=>{setSimulate(true);returnToPreview();}}>← 返回模拟</Button>}
                  <Button disabled={loading} onClick={() => archive ? run(true, 1, archive.filter, archive.all) : run(true)}>刷新记录</Button>
                </div>
                {archive ? (
                  <>
                    <div className='row'>
                      <NativeSelect
                        aria-label='归档状态'
                        disabled={loading}
                        value={archive.filter}
                        onChange={(e) => run(true, 1, e.currentTarget.value, archive.all)}
                      >
                        <option value=''>全部状态</option>
                        <option value='success'>运行完成</option>
                        <option value='failed'>运行失败</option>
                        <option value='skipped'>未触发</option>
                      </NativeSelect>

                    </div>
                    <p>{archive.all ? '全部工作流（含已删除任务）' : '当前工作流'}</p>
                    <p>{archive.active ? '保留最近 '+(archive.retentionDays ?? 90)+' 天的执行结果，仅展示步骤状态和耗时。' : '当前未启用归档，仅显示已保存的记录。'}</p>
                    <Button disabled={loading} onClick={() => run(true)}>
                      返回实时记录
                    </Button>
                  </>
                ) : (
                  <Button disabled={loading} onClick={() => run(true, 1)}>
                    查看历史归档
                  </Button>
                )}
                {!runs.length && <p className="run-empty"><i aria-hidden="true"><ListChecks /></i>暂无实际执行记录</p>}
                {<WindowRows scope="Workflowsruns" estimate={70} rows={runs} render={(r, i) => (
                  <DetailView title="执行详情"
                    key={JSON.stringify([r.id, r.time, i])}
                    label={
                      <>
                        {archive?.all && (r.name || r.id) + ' · '}{new Date(r.time).toLocaleString()} · {status[r.status]}
                      </>
                    }
                  >
                    <Result report={r} />
                  </DetailView>
                )}/>}
                {archive?.more && <More token={archive.page} paused={loading || !!retry} load={()=>run(true,archive.page+1,archive.filter,archive.all)}/> }
              </>
            ) : (
              can('flow-preview') && (
                <>
                  <p>直接测试当前草稿，使用模拟返回值，不执行插件或发送真实消息。</p>
                  <fieldset disabled={loading} onInput={() => {
                    show(undefined);
                    if (retry && !retry[0]) {
                      setRetry(undefined);
                      fail('');
                    }
                  }}>
                    {w.trigger.kind === 'webhook' ? (
                      <label>
                        模拟 JSON 请求体
                        <Textarea rows={5} value={input.body ?? ''} onInput={(e) => fill({ ...input, body: e.currentTarget.value })} />
                      </label>
                    ) : (
                      <label>
                        模拟时间 · {state.timezone}
                        <Input type='datetime-local' value={input.date} onInput={(e) => fill({ ...input, date: e.currentTarget.value })} />
                      </label>
                    )}
                    {used.map((a) => (
                      <ResultSample
                        key={a.id}
                        title={a.title}
                        example={a.example}
                        value={examples[a.id] ?? a.example}
                        change={(value) => {
                          mock({ ...examples, [a.id]: value });
                          show(undefined);
                        }}
                      />
                    ))}
                  </fieldset>
                  <Button variant='default' disabled={loading} onClick={() => run()}>
                    {loading ? '运行中…' : '▷ 模拟运行'}
                  </Button>
                  {result && <Result report={result} />}
                  <DetailView title="可用变量">
                    <p>点击复制，粘贴到消息或插件参数中。result 代表最近一次动作的返回值。</p>
                    <div className='actions'>
                      {Object.keys(fields).map((k) => (
                        <Button
                          key={k}
                          onClick={() =>
                            navigator.clipboard
                              ? navigator.clipboard.writeText('{{' + k + '}}').catch(() => fail('请手动复制变量'))
                              : fail('请手动复制变量')
                          }
                        >
                          {'{{' + k + '}}'}
                        </Button>
                      ))}
                    </div>
                  </DetailView>
                </>
              )
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
