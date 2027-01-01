import { More } from '@/components/ui/continuous';
import { useWorkspaceValue } from '@/lib/workspaceState';
import { useViewPreference } from './viewPreference';
import { DirectoryPane } from './DirectoryPane';
import { imagesIn } from '@/contracts/bubbles';
import { useMemo, useRef } from 'preact/hooks';
import { Card } from '@/components/ui/card';
import { FilterBar, SearchInput } from '@/components/ui/input-group';
import { Empty } from '@/components/ui/empty';
import type { State, ReplyBlock, Operation } from '@/api/console';
import { Gallery, Upload, useConsole } from './shared';

function references(state: State) {
  const result = new Map<string, Set<string>>();
  function add(id: string, name: string) {
    if (!id) return;
    if (!result.has(id)) result.set(id, new Set());
    result.get(id)!.add(name);
  }
  function scan(name: string, blocks: ReplyBlock[] = []) {
    for (const block of blocks.flatMap(imagesIn)) {
      if (block.type === 'image') add(block.image, name);
      if (block.type === 'canvas') for (const layer of block.canvas.layers) if (layer.type === 'image') add(layer.asset, name);
    }
  }
  for (const rule of state.rules) {
    add(rule.image, '指令 · ' + rule.trigger);
    scan('指令 · ' + rule.trigger, rule.blocks);
  }
  for (const rule of state.responses) scan('事件 · ' + (state.eventNames[rule.event] || rule.event) + ' (' + rule.event + ')', rule.blocks);
  for (const task of state.workflows) {
    const op = (step: Operation) => {
      if (step.kind === 'send') scan('工作流 · ' + task.name + ' (' + task.id + ')', step.blocks);
    };
    for (const step of task.steps) {
      if (step.kind !== 'if') op(step);
      else {
        step.yes.forEach(op);
        step.no.forEach(op);
        step.branches?.forEach(branch => branch.then.forEach(op));
      }
    }
  }
  return result;
}

export default function Assets() {
  const { state, can } = useConsole();
  const heading = useRef<HTMLHeadingElement>(null);
  const refs = useMemo(() => references(state), [state]);
  const [query, search] = useWorkspaceValue<string>('assets.query', ''),
    [filter, select] = useViewPreference<string>('assets.filter', ['', 'used', 'unused'], ''),
    [page, go] = useWorkspaceValue<number>('assets.page', 0);
  const term = query.trim().toLowerCase();
  const ids = state.assets.filter(
    id => (!filter || refs.has(id) === (filter === 'used')) && [id, ...(refs.get(id) ?? [])].join(' ').toLowerCase().includes(term)
  );
  const pages = Math.ceil(ids.length / 24),
    current = Math.max(0, Math.min(page, pages - 1));
  return (
    <Card className="client-assets">
      <DirectoryPane title="素材分类" label="按素材引用筛选" current={filter}
        select={value => { select(value); go(0); }}
        options={[['', '全部素材', state.assets.length], ['used', '已引用', state.assets.filter(id => refs.has(id)).length],
          ['unused', '未发现静态引用', state.assets.filter(id => !refs.has(id)).length]]}>
        <FilterBar active={!!filter || !!query} reset={() => { search(''); select(''); go(0); }}>
          <SearchInput placeholder="搜索文件名或引用名称" value={query}
          onValueChange={value => { search(value); go(0); }} />
        </FilterBar>
      </DirectoryPane>
      <div className='row directory-heading'>
        <h2 ref={heading} tabIndex={-1}>
          {filter === 'used' ? '已引用素材' : filter === 'unused' ? '未发现静态引用' : '图片素材'} · {ids.length}
          {ids.length !== state.assets.length ? ' / ' + state.assets.length : ''}
        </h2>
        {filter && <small>引用统计包含已保存的指令、事件响应与工作流</small>}
      </div>
      <Gallery previewIds={ids} ids={ids.slice(0, (current + 1) * 24)} references={refs}>
        <Upload tile choose={id => {
          search(id);
          select('');
          go(0);
        }} />
      </Gallery>
      {!ids.length && (!!state.assets.length || !can('upload')) &&
        <Empty>{state.assets.length ? '暂无匹配的素材' : '暂无可查看的素材。'}</Empty>}
      {current+1<pages && <More token={current} load={()=>go(current+1)} />}
    </Card>
  );
}
