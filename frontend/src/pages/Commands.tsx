import { WindowRows } from '@/components/ui/continuous';
import { WorkspaceEditor } from './WorkspaceEditor';
import { useWorkspaceValue } from '@/lib/workspaceState';
import { DirectoryEmpty, DirectoryPane } from './DirectoryPane';
import { ImageSource } from './InlineImage';
import { useViewPreference } from './viewPreference';
import { CopyReply, PasteReply, draftImport, DraftBackup } from './SingleReply';
import { GroupDiagnosis } from './GroupDiagnosis';
import { ReplyWarnings } from './ReplyWarnings';
import { ReplyMigration } from './ReplyMigration';
import { Allowed } from './shared';
import { problem, summary } from './FormatFields';
import { Switch } from '@/components/ui/switch';
import { Item, ItemContent, ItemActions } from '@/components/ui/item';
import { Field, FieldGroup } from '@/components/ui/field';
import { Alert } from '@/components/ui/alert';
import { NativeSelect } from '@/components/ui/native-select';
import { useChanged } from './drafts';
import { Terminal as EmptyIcon } from 'lucide-preact';
import { SearchInput } from '@/components/ui/input-group';
import { Checkbox } from '@/components/ui/checkbox';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CommandScope, PermissionButton } from './Permissions';
import type { Samples } from './CanvasPreview';
import { CommandTransfer } from './CommandTransfer';
import { BlockList } from './BlockList';

import { useMemo, useState } from 'preact/hooks';
import type { Rule, ReplyBlock } from '@/api/console';
import { Gallery, Upload, useConsole } from './shared';

function Editor({ index, close }: { index: number; close: () => void }) {
  const { state, save, busy } = useConsole();

  const [pasting, togglePaste] = useState(false);
  const [saveFailed, markFailed] = useState(false);
  const [assets, setAssets] = useState<Record<string, string>>({});
  const [generation, reset] = useState(0);
  const current = state.rules[index];
  const confirmReplace = useConfirm();
  const [rule, set] = useState<Rule>(
    current ?? {
      blocks: [],
      trigger: '',
      aliases: [],
      text: '',
      image: '',
      automatic: false,
      help: false,
      enabled: true
    }
  );
  const [aliases, setAliases] = useState(rule.aliases.join('，'));
  const patch = (value: Partial<Rule>) => set({ ...rule, ...value });
  const parsedAliases = aliases.split(/[,，\n]/).map(s => s.trim()).filter(Boolean);
  const names = [rule.trigger.trim(), ...parsedAliases].filter(Boolean);
  const duplicate = index < 0 && names.find(name => state.rules.some(r => r.trigger === name || r.aliases.includes(name)));
  const conflicts = state.commands.filter((c) => names.includes(c.trigger));
  const submit = async () => {
    const rules = [...state.rules];
    rules[index < 0 ? rules.length : index] = {
      ...rule,
      aliases: parsedAliases
    };
    if (generation && current && !(await confirmReplace({
      title: '替换「' + current.trigger + '」的指令配置？',
      description: '保存将替换该指令的回复、别名、权限和启用状态。请先核对当前草稿。',
      action: '确认替换',
      destructive: true
    }))) return;
    const saved = generation
      ? await save('rules-import', { ...draftImport(rules[current ? index : rules.length - 1], assets), replace: !!current })
      : await save('rules', rules);
    if (saved) close();
    else markFailed(true);
  };

  const [overrides, sample] = useState<Samples>({});
  const directory = new Map<string, string>();
  for (const r of state.rules) if (r !== current && r.enabled && !r.help) directory.set(r.trigger, r.trigger);
  for (const c of state.commands)
    if (c.kind !== '正则' && !directory.has(c.trigger)) directory.set(c.trigger, c.trigger + (c.description ? '  ' + c.description : ''));
  const defaults: Samples = {
    ...Object.fromEntries(state.variables.map((v) => [v.key, v.example])),
    'message.text': rule.trigger,
    'help.commands': Array.from(directory.values()).join('\n').slice(0, 16000) || '暂无可用指令'
  };
  const values = { ...defaults, ...overrides };
  const updateSamples = (v: Samples) => sample(Object.fromEntries(Object.entries(v).filter(([key, value]) => defaults[key] !== value)));
  const legacy = useMemo(() => {
    const items: ReplyBlock[] = [];
    if (rule.text || rule.automatic)
      items.push({ type: 'text', text: [rule.text, rule.automatic ? '{{help.commands}}' : ''].filter(Boolean).join('\n') });
    if (rule.image) items.push({ type: 'image', image: rule.image });
    return items;
  }, [rule.text, rule.automatic, rule.image]);
  const blocks = rule.blocks ?? legacy;
  const setBlocks = (blocks: ReplyBlock[]) => patch({ blocks, text: '', image: '', automatic: false });
  const guard = useChanged([rule, aliases]);

  const editor = (
    <>
      <div className='message-settings command-fields'>
        <FieldGroup className='stack'>
          <Field label='触发词' required error={!rule.trigger.trim() ? '请输入触发词' : undefined}>
            {(control) => (
              <Input
                {...control}
                value={rule.trigger}
                placeholder='/早安'
                maxLength={100}
                onInput={(e) => patch({ trigger: e.currentTarget.value })}
              />
            )}
          </Field>
          <CommandScope policy={rule.permission} change={(permission) => patch({ permission })} />
            <Field label='其他触发词' description='多个别名用逗号分隔'>
              {(control) => <Input {...control} value={aliases} placeholder='/早上好，/早' onInput={(e) => setAliases(e.currentTarget.value)} />}
            </Field>
          {generation > 0 && current && rule.trigger.trim() !== current.trigger && (
            <Alert variant='warning' role='status'>恢复配置时请保留原触发词「{current.trigger}」。如需另存，请在新增指令中粘贴。</Alert>
          )}
          {duplicate && <Alert variant='warning' role='status'>「{duplicate}」已被使用，请修改触发词或别名。原指令不会被覆盖。</Alert>}
          {conflicts.length > 0 && (
            <Alert variant='warning' role='status'>
              与 {conflicts.map((c) => c.app).join('、')} 同名。启用后优先于插件响应路由。
            </Alert>
          )}

          {!rule.blocks && current && rule.text.includes('{{') ? (
            <>
              <Button onClick={() => setBlocks(legacy)}>使用可视化消息块编辑</Button>
              <small>原有回复按原格式发送。转换后支持变量和多段图文。</small>
              <Field label='回复文字'>
                {(control) => (
                  <Textarea
                    {...control}
                    rows={4}
                    maxLength={4000}
                    value={rule.text}
                    placeholder='输入要发送的消息'
                    onInput={(e) => patch({ text: e.currentTarget.value })}
                  />
                )}
              </Field>
              {rule.help && (
                <label>
                  <Checkbox checked={rule.automatic} onInput={(e) => patch({ automatic: e.currentTarget.checked })} /> 自动附加可用指令目录
                </label>
              )}
              <Field label='在线图片地址'>
                {(control) => (
                  <ImageSource {...control} source={rule.image} choose={image=>patch({image})} />
                )}
              </Field>
              <div className='actions'>
                <Upload choose={(image) => patch({ image })} />
                {rule.image && <Button onClick={() => patch({ image: '' })}>移除图片</Button>}
              </div>
              <Gallery selected={rule.image} choose={(image) => patch({ image })} />
            </>
          ) : (
            <BlockList values={values} blocks={blocks} setBlocks={setBlocks} catalog sample={updateSamples} />
          )}
        </FieldGroup>
      </div>
      <ReplyWarnings state={state} rules={[{...rule, aliases:aliases.split(/[,，\n]/)}]} commandsOnly />
      {saveFailed && <DraftBackup assets={assets} item={{ ...rule, aliases: parsedAliases }} />}
      <div className='row footer saveBar command-save'>
        <label>
          <Switch checked={rule.enabled} onCheckedChange={(enabled) => patch({ enabled })} /> 启用指令
        </label>
        <Button
          variant='default'
          disabled={busy || pasting || (!!generation && !!current && rule.trigger.trim() !== current.trigger) || !!duplicate || !rule.trigger.trim() || !blocks.length || (!!rule.blocks && blocks.some(problem))}
          onClick={submit}
        >
          保存指令
        </Button>
      </div>
    </>
  );
  return (
    <WorkspaceEditor title={index < 0 ? '新增指令' : '编辑指令'} close={guard(close)}>
      <Allowed action='rules rules-import'>
          <PasteReply open={pasting} toggle={togglePaste} apply={(item, files) => {
            set({ ...item, trigger: rule.trigger.trim() || item.trigger });
            setAliases(item.aliases.join('，'));
            sample({});
            setAssets(files);
            reset(n => n + 1);
          }} />
      </Allowed>
      <fieldset className='saving-fields contents' key={generation} disabled={pasting}>{editor}</fieldset>
    </WorkspaceEditor>
  );
}

export default function Commands({ initialFilter }: { initialFilter?: string }) {
  const ask = useConfirm();
  const { state, save, busy } = useConsole();
  const [editing, edit] = useState<number | null>(null);
  const [query, search] = useWorkspaceValue<string>('commands.query', '', !initialFilter);
  const [savedFilter, saveFilter] = useViewPreference<string>('commands.filter', ['all','enabled','disabled'], 'all');
  const [filter, updateFilter] = useState(initialFilter || savedFilter);
  function filterBy(next: string) {
    updateFilter(next);
    saveFilter(next);
  }
  const matches = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase());
  const [scope, setScope] = useWorkspaceValue<string>('commands.scope', '', !initialFilter);
  const scopes = [['', '全部指令'], ['all', '不限会话'], ['channel', '仅群聊与频道'], ['private', '仅私聊']];
  const selectedScope = scopes.find(([key]) => key === scope)![1];
  const candidates = state.rules
    .map((rule, i) => ({ rule, i }))
    .filter(({ rule }) => filter === 'all' || rule.enabled === (filter === 'enabled'))
    .filter(({ rule: r }) => matches([r.trigger, ...r.aliases, r.text, ...(r.blocks?.map(summary) ?? [])].join(' ')));
  const rules = candidates.filter(({ rule }) => !scope || (rule.permission?.scope ?? 'all') === scope);
  async function batch(enabled: boolean) {
    const visible = new Set(rules.filter(({ rule }) => rule.enabled !== enabled).map(({ i }) => i));
    if (!visible.size) return;
    const action = enabled ? '启用' : '停用';
    if (
      await ask({
        title: '批量' + action,
        description: '确定' + action + '当前筛选中的 ' + visible.size + ' 条自定义指令？',
        action,
        destructive: !enabled
      })
    )
      await save(
        'rules',
        state.rules.map((rule, i) => (visible.has(i) ? { ...rule, enabled } : rule))
      );
  }
  if (state.legacyPending?.commands) return <ReplyMigration kind='commands' />;
  return (
    <>
      <ReplyMigration kind='commands' />
      <ReplyWarnings state={state} commandsOnly />
      <DirectoryPane title="自定义指令" label="会话范围" current={scope} select={setScope}
        options={scopes.map(([key, label]) => [key, label, candidates.filter(({rule}) => !key || (rule.permission?.scope ?? 'all') === key).length])}>
        <SearchInput placeholder='搜索触发词、别名或回复内容' value={query} onValueChange={search} />
            <NativeSelect aria-label='自定义指令状态' value={filter} onChange={(e) => filterBy(e.currentTarget.value)}>
              <option value='all'>全部状态</option>
              <option value='enabled'>已启用</option>
              <option value='disabled'>已停用</option>
            </NativeSelect>
      </DirectoryPane>
      <div className='directory-results' hidden={editing !== null}>
      <div className='row toolbar directory-heading'>
        <h2>{selectedScope} · {rules.length}</h2>
        <div className='actions command-actions'>
          <GroupDiagnosis />
          <CommandTransfer
            visible={rules.map(({ rule }) => rule)}
            imported={() => {
              search('');
              filterBy('all');
              setScope('');
            }}
          />
          <Allowed action='rules'>
            <Button variant='default' onClick={() => edit(-1)}>
              ＋ 新增指令
            </Button>
          </Allowed>
        </div>
      </div>
      <Card>
        {rules.length > 1 && <div className='actions command-batch'>
                <Allowed action='rules'>
                  <Button size='sm' disabled={busy || rules.every(({ rule }) => rule.enabled)} onClick={() => batch(true)}>
                    批量启用 · {rules.filter(({ rule }) => !rule.enabled).length}
                  </Button>
                </Allowed>
                <Allowed action='rules'>
                  <Button size='sm' disabled={busy || rules.every(({ rule }) => !rule.enabled)} onClick={() => batch(false)}>
                    批量停用 · {rules.filter(({ rule }) => rule.enabled).length}
                  </Button>
                </Allowed>
        </div>}

        {!rules.length && <DirectoryEmpty icon={<EmptyIcon />} title={query || scope || filter !== 'all' ? '没有匹配的指令' : '暂无自定义指令'}>
          {query || scope || filter !== 'all' ? '试试其他触发词或调整筛选条件。' : '新增指令后，可在气泡中添加「指令目录」制作 /帮助。'}
        </DirectoryEmpty>}
        {<WindowRows scope={"Commandsrules:"+(filter+scope+query)} estimate={84} rows={rules} render={({ rule: r, i }) => (
          <Item key={i}>
            <ItemContent>
              <b>{r.trigger}</b> <small>{r.enabled ? '启用' : '停用'}</small>
              {!!r.aliases.length && <p>{r.aliases.join(' · ')}</p>}
            </ItemContent>
            <ItemActions>
              <Allowed action='rules-export'><CopyReply id={r.trigger} /></Allowed>
              <Allowed action='rules'>
                <PermissionButton index={i} title={r.trigger} policy={r.permission} />
              </Allowed>
              <Allowed action='rules'>
                <Button onClick={() => edit(i)}>编辑</Button>
              </Allowed>
              <Allowed action='rules'>
                <Button
                  disabled={busy}
                  onClick={() =>
                    save(
                      'rules',
                      state.rules.map((a, j) => (i === j ? { ...a, enabled: !a.enabled } : a))
                    )
                  }
                >
                  {r.enabled ? '停用' : '启用'}
                </Button>
              </Allowed>
              <Allowed action='rules'>
                <Button
                  disabled={busy}
                  variant='destructive'
                  onClick={async () =>
                    (await ask({
                      title: '删除指令',
                      description: '确定删除「' + r.trigger + '」及其别名和回复内容？',
                      action: '删除',
                      destructive: true
                    })) &&
                    save(
                      'rules',
                      state.rules.filter((_, j) => i !== j)
                    )
                  }
                >
                  删除
                </Button>
              </Allowed>
            </ItemActions>
          </Item>
        )}/>}
      </Card>
      </div>
      {editing !== null && <Editor index={editing} close={() => edit(null)} />}
    </>
  );
}
