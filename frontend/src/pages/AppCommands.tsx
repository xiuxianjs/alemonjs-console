import { NativeSelect } from '@/components/ui/native-select';
import { Allowed } from './shared';
import { useRef, useState } from 'preact/hooks';
import { Pagination } from '@/components/ui/pagination';
import { Item, ItemContent, ItemActions } from '@/components/ui/item';
import { SearchInput } from '@/components/ui/input-group';
import { Empty } from '@/components/ui/empty';
import { Card } from '@/components/ui/card';
import { PermissionButton } from './Permissions';
import { useConsole } from './shared';

export default function AppCommands({ view }: { view: { query: string; page: number; app?: string } }) {
  const { state } = useConsole();
  const [query, search] = useState(view.query);
  const applicationHeading = useRef<HTMLHeadingElement>(null);
  const [page, go] = useState(view.page);
  const apps = Array.from(new Set(state.commands.map(c => c.app))).sort();
  const [selected, select] = useState(view.app ?? '');
  const app = apps.includes(selected) ? selected : '';
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const commands = state.commands.filter(c => {
    if (app && c.app !== app) return false;
    const content = [c.app, c.trigger, c.description].join(' ').toLowerCase();
    return terms.every(term => content.includes(term));
  });
  const pages = Math.ceil(commands.length / 15);
  const current = Math.max(0, Math.min(page, pages - 1));
  return (
    <>
      <div className='row toolbar'>
        <NativeSelect className="w-full sm:max-w-52" aria-label="按应用筛选指令" value={app} onChange={e => {
          view.app = e.currentTarget.value;
          select(view.app);
          view.page = 0;
          go(0);
        }}>
          <option value="">全部应用</option>
          {apps.map(name => <option key={name} value={name}>{name}</option>)}
        </NativeSelect>
        <SearchInput
          placeholder='搜索指令、描述或应用'
          value={query}
          onValueChange={(value) => {
            view.query = value;
            view.page = 0;
            search(value);
            go(0);
          }}
        />
      </div>
      <Card>
        <h2 tabIndex={-1} ref={applicationHeading}>
          应用指令 · {commands.length}
        </h2>
        <span className='sr-only' role='status'>{terms.length || app ? '匹配 ' + commands.length + ' 条应用指令' : ''}</span>
        <p>仅展示可枚举路由。插件内部的文本判断无法自动识别。</p>
        {!commands.length && <Empty>{query ? '没有匹配的应用指令' : '暂无可展示的应用指令'}</Empty>}
        {commands.slice(current * 15, current * 15 + 15).map((c,i,rows) => (
          <div key={c.id} className="app-command">
          {rows[i-1]?.app !== c.app && <h3>{c.app}</h3>}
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
        ))}
        <Pagination pages={pages} page={current} onChange={index => { view.page = index; go(index); }} start={applicationHeading} />
      </Card>
    </>
  );
}
