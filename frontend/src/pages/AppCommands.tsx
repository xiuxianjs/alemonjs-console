import { WindowRows } from '@/components/ui/continuous';
import { DirectoryEmpty, DirectoryPane } from './DirectoryPane';
import { Allowed } from './shared';
import { useMemo, useRef, useState } from 'preact/hooks';
import { Item, ItemContent, ItemActions } from '@/components/ui/item';
import { SearchInput } from '@/components/ui/input-group';
import { ListChecks as EmptyIcon } from 'lucide-preact';
import { Card } from '@/components/ui/card';
import { PermissionButton } from './Permissions';
import { useConsole } from './shared';

export default function AppCommands({ view }: { view: { query: string; page: number; app?: string } }) {
  const { state } = useConsole();
  const [query, search] = useState(view.query);
  const applicationHeading = useRef<HTMLHeadingElement>(null);

  const [selected, select] = useState(view.app ?? '');
  const index = useMemo(() => {
    const apps = Array.from(new Set(state.commands.map(c => c.app))).filter(Boolean).sort();
    const labels = state.commands.map(c => [c.app, c.trigger, c.description].join(' ').toLowerCase());
    return { apps, labels };
  }, [state.commands]);
  const { apps } = index;
  const app = apps.includes(selected) ? selected : '';
  const { matching, counts } = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const counts = new Map<string, number>();
    const matching = terms.length
      ? state.commands.filter((_, i) => terms.every(term => index.labels[i].includes(term)))
      : state.commands;
    for (const c of matching) counts.set(c.app, (counts.get(c.app) ?? 0) + 1);
    return { matching, counts };
  }, [index, state.commands, query]);
  const commands = useMemo(() => app ? matching.filter(c => c.app === app) : matching, [matching, app]);

  return (
    <>
      <DirectoryPane title="应用列表" label="按应用筛选指令" current={app}
        options={['', ...apps].map(name => [name, name || '全部应用', name ? counts.get(name) ?? 0 : matching.length])}
        select={value => {
          view.app = value;
          select(value);
          view.page = 0;

        }}>
        <SearchInput
          placeholder='搜索指令、描述或应用'
          value={query}
          onValueChange={(value) => {
            view.query = value;
            view.page = 0;
            search(value);

          }}
        />
      </DirectoryPane>
      <Card>
        <h2 className="directory-heading" tabIndex={-1} ref={applicationHeading}>
          {app || '应用指令'} · {commands.length}
        </h2>
        <span className='sr-only' role='status'>{query.trim() || app ? '匹配 ' + commands.length + ' 条应用指令' : ''}</span>

        {!commands.length && <DirectoryEmpty icon={<EmptyIcon />} title={query ? '没有匹配的应用指令' : '暂无可展示的应用指令'}>
          {query ? <button type="button" onClick={() => { view.query = ''; view.page = 0; search('');  }}>清空搜索</button> : '仅显示应用已注册的指令。'}
        </DirectoryEmpty>}
        {<WindowRows scope={JSON.stringify(["app-commands",app,query])} estimate={68} rows={commands} render={(c,i,rows) => (
          <div key={c.id} className="app-command">
          {!app && rows[i-1]?.app !== c.app && <h3>{c.app}</h3>}
          <Item>
            <ItemContent>
              <b>{c.trigger}</b>
              {c.description && <p>{c.description}</p>}
            </ItemContent>
            <ItemActions>
              <small>
                {c.kind}
              </small>
              <Allowed action='permission'>
                <PermissionButton id={c.id} title={c.app + ' · ' + c.trigger} policy={state.permissions[c.id]} />
              </Allowed>
            </ItemActions>
          </Item>
          </div>
        )}/>}

      </Card>
    </>
  );
}
