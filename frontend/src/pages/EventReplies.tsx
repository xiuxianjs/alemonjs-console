import { WindowRows } from '@/components/ui/continuous';
import { WorkspaceEditor } from './WorkspaceEditor';
import { useWorkspaceValue } from '@/lib/workspaceState';
import { DirectoryEmpty, DirectoryPane } from './DirectoryPane';
import { useViewPreference } from './viewPreference';
import { useConfirm } from '@/components/ui/alert-dialog';
import { CopyReply, PasteReply, draftImport, DraftBackup } from './SingleReply';
import { GroupDiagnosis } from './GroupDiagnosis';
import { ReplyWarnings } from './ReplyWarnings';
import { ReplyMigration } from './ReplyMigration';
import { EventTransfer } from './CommandTransfer';
import { Allowed } from './shared';
import { problem, summary } from './FormatFields';
import { Item, ItemContent, ItemActions } from '@/components/ui/item';
import { useChanged } from './drafts';
import { MessageSquareReply as EmptyIcon } from 'lucide-preact';
import { FilterBar, SearchInput } from '@/components/ui/input-group';
import { ToggleGroup } from '@/components/ui/toggle-group';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Pencil } from 'lucide-preact';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useState } from 'preact/hooks';
import type { EventReply, ReplyBlock } from '@/api/console';
import { ConsoleContext, useConsole } from './shared';
import { BlockList } from './BlockList';

function Edit({ initial, close }: { initial: EventReply; close: () => void }) {
  const context = useConsole();
  const ask = useConfirm();
  const { state, busy, save } = context;
  const [pasting, togglePaste] = useState(false);
  const [saveFailed, markFailed] = useState(false);
  const [assets, setAssets] = useState<Record<string, string>>({});
  const [generation, reset] = useState(0);
  const [enabled, enable] = useState(initial.enabled);

  const [forward, pass] = useState(initial.forward);
  const [blocks, setBlocks] = useState<ReplyBlock[]>(initial.blocks);
  const variables = state.variables.filter(
    (v) => !v.key.startsWith('plugin:') && v.key !== 'help.commands' && (v.key !== 'message.text' || initial.event.includes('message.'))
  );
  const [values, sample] = useState(() => Object.fromEntries(variables.map((v) => [v.key, v.example])));
  const guard = useChanged([enabled, forward, blocks]);
  const content = blocks.filter((b) => b.type !== 'text' || b.text.trim());
  const title = state.eventNames[initial.event];
  async function submit() {
    if (generation && state.responses.some(r => r.event === initial.event) &&
        !(await ask({ title: '替换「' + title + '」的响应？', description: '将用当前草稿替换这个事件原有的回复、启用及传递设置。其他事件不变。', action: '确认替换', destructive: true }))) return;
    const item = { event: initial.event, enabled, forward, blocks: content };
    const saved = generation ? await save('events-import', draftImport(item, assets)) : await save('event-reply', item);
    if (saved) close();
    else markFailed(true);
  }
  return (
    <ConsoleContext.Provider value={{ ...context, state: { ...state, variables } }}>
      <WorkspaceEditor title={title} close={guard(close)}>
        <Allowed action='event-reply events-import'>
          <PasteReply event={initial.event} open={pasting} toggle={togglePaste} apply={(item, files) => {
            enable(item.enabled);
            pass(item.forward);
            setBlocks(item.blocks);
            setAssets(files);
            reset(n => n + 1);
          }} />
        </Allowed>
        <fieldset className='saving-fields contents' disabled={pasting} key={generation}>
          <div className='message-settings event-fields'>
            <div className='stack'>
              <div className='row'>
                <label className='actions'>
                  <Switch checked={enabled} onCheckedChange={enable} />
                  启用响应
                </label>
                <ToggleGroup
                  label='事件传递'
                  value={forward ? 'pass' : 'stop'}
                  items={[
                    { label: '继续传递', value: 'pass' },
                    { label: '阻止传递', value: 'stop' }
                  ]}
                  onValueChange={(value) => pass(value === 'pass')}
                />
              </div>
              <p className={enabled && !forward ? 'warn' : ''}>
                {!enabled ? '未启用时，事件按原流程处理。' : forward ? '回复后继续交给插件处理。' : '阻止后续插件和指令处理，即使回复发送失败。'}
              </p>
              <ReplyWarnings state={state} responses={[{event:initial.event,enabled,forward,blocks:content}]} />
              <BlockList values={values} blocks={blocks} setBlocks={setBlocks} sample={sample} />
            </div>
            {!content.length && enabled && !forward && <small>静默拦截，不发送消息。</small>}
          </div>
          {saveFailed && <DraftBackup assets={assets} item={{event:initial.event, enabled, forward, blocks:content}} />}
          <div className='row footer saveBar'>
            <small>适用于所有平台和机器人</small>
            <Button variant='default' disabled={busy || content.some(problem)} onClick={submit}>
              保存响应
            </Button>
          </div>
        </fieldset>
      </WorkspaceEditor>
    </ConsoleContext.Provider>
  );
}
export default function EventReplies() {
  const { state } = useConsole();
  const [editing, edit] = useState<EventReply>();
  const [query, search] = useWorkspaceValue<string>('events.query', '');
  const [status, changeStatus] = useViewPreference<string>('events.filter', ['all','enabled'], 'all');
  const activeOnly = status === 'enabled';
  const filter = (active: boolean) => changeStatus(active ? 'enabled' : 'all');
  const byEvent = new Map(state.responses.map((rule) => [rule.event, rule]));
  const [category, setCategory] = useWorkspaceValue<string>('events.category', '');
  const categories = [['', '全部事件'], ['member', '成员变动'], ['message', '消息与表情'], ['group', '群组与频道'], ['other', '通知与交互']];
  const groupOf = (key: string) => {
    const kind = key.replace(/^private\./, '').split('.')[0];
    if (kind === 'member' || kind === 'friend') return 'member';
    if (kind === 'message') return 'message';
    if (kind === 'guild' || kind === 'channel') return 'group';
    return 'other';
  };
  const candidates = Object.entries(state.eventNames).filter(
    ([key, name]) => (!activeOnly || byEvent.get(key)?.enabled) && (name + key).toLowerCase().includes(query.trim().toLowerCase())
  );
  const events = candidates.filter(([key]) => !category || category === groupOf(key));
  if (state.legacyPending?.events) return <ReplyMigration kind='events' />;
  return (
    <Card>
      <DirectoryPane title="事件响应" label="事件分类" current={category} select={setCategory}
        options={categories.map(([key, label]) => [key, label, candidates.filter(([id]) => !key || groupOf(id) === key).length])}>
        <FilterBar
          active={activeOnly || !!query || !!category}
          reset={() => {
            setCategory('');
            filter(false);
            search('');
          }}
        >
          <SearchInput aria-label='搜索事件' placeholder='搜索事件名称或标识' value={query} onValueChange={search} />
          <label className='actions'>
            <Switch checked={activeOnly} onCheckedChange={filter} />
            仅已启用
          </label>
        </FilterBar>
      </DirectoryPane>
      <div className="directory-results" hidden={!!editing}>
      <ReplyMigration kind='events' />
      <ReplyWarnings state={state} />
      <div className='row directory-heading'>
        <div className='actions'>
          <h2>{categories.find(([key]) => key === category)![1]} · {events.length}</h2>
          <Badge variant='secondary'>{events.filter(([id]) => byEvent.get(id)?.enabled).length} 已启用</Badge>
        </div>
        <div className="actions">
          <GroupDiagnosis />
          <EventTransfer
            visible={events.map(([id]) => id)}
            imported={() => {
              filter(false);
              setCategory('');
              search('');
            }}
          />
        </div>
      </div>

      {!events.length && <DirectoryEmpty icon={<EmptyIcon />} title="没有匹配的事件" />}
      {<WindowRows scope="EventRepliesevents" estimate={70} rows={events} render={([event, name]) => {
        const rule = byEvent.get(event) ?? { event, enabled: false, forward: true, blocks: [] };
        return (
          <Item key={event}>
            <ItemContent>
              <b>{name}</b> <small>{event}</small>
              {!!rule.blocks.length && <p className='line-clamp-1 text-sm'>{rule.blocks.map(summary).join(' ')}</p>}
            </ItemContent>
            <ItemActions className='event-actions'>
              <Badge variant={!rule.enabled ? 'outline' : rule.forward ? 'success' : 'secondary'}>
                {!rule.enabled ? '未启用' : rule.forward ? '已启用 · 继续传递' : rule.blocks.length ? '已启用 · 阻止传递' : '静默拦截'}
              </Badge>
              {byEvent.has(event) && <Allowed action='events-export'><CopyReply events id={event} /></Allowed>}
              <Allowed action='event-reply'>
                <Button size='sm' aria-label={'编辑' + name} onClick={() => edit(rule)}>
                  <Pencil aria-hidden='true' /> 编辑
                </Button>
              </Allowed>
            </ItemActions>
          </Item>
        );
      }}/>}
      </div>
      {editing && <Edit initial={editing} close={() => edit(undefined)} />}
    </Card>
  );
}
