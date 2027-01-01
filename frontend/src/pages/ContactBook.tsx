import { WindowRows } from '@/components/ui/continuous';
import { Loading } from '@/components/ui/skeleton';
import { createPortal } from 'preact/compat';
import { useWorkspaceValue, useListPosition } from '@/lib/workspaceState';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ChevronDown, Pencil, Plus, RefreshCw, Trash2, Users } from 'lucide-preact';
import { admin } from '@/api/console';
import { ContactAvatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { DialogSurface, PanelHeader } from '@/components/ui/dialog';
import { useConfirm } from '@/components/ui/alert-dialog';
import { useConsole } from './shared';
import type { ContactLists, ListScope } from '../../../src/features/contacts/audience';
import './contacts.css';

type Entry = { reach?: import('@/api/contacts').Row['reach']; id: string; name: string; note: string; manual?: boolean };
type Props = { loading?: boolean; pushChecked?: (ids:string[]) => boolean; managerTools: import('preact').ComponentChildren; labels?: (ids:string[]) => void; profileSlot?: HTMLDivElement; controls: import('preact').ComponentChildren; tabs: import('preact').ComponentChildren; scope: ListScope; rows: Entry[]; selected: string; choose: (id: string) => void; version: number };
function sourceLabel(row: Entry) {
  const source = row.reach?.source;
  return source ? { event: '消息事件', sync: '平台同步', manual: '人工添加', import: '名单导入', history: '历史记录' }[source]
    : row.manual ? '人工添加' : '本地名单';
}
const everything = '*';
const defaultGroup = '';
function Face({ row, scope }: { row: Entry; scope: ListScope }) {
  return <ContactAvatar row={row} friend={scope.kind === 'friends'} platform={scope.platform} botId={scope.botId} />;
}

export function ContactBook({ loading, pushChecked, managerTools, labels, profileSlot, controls, tabs, scope, rows, selected, choose, version }: Props) {
  const { sessionId, can } = useConsole();
  const ask = useConfirm();
  const tree=useRef<HTMLDivElement>(null);
  useListPosition(tree,'contacts.'+scope.kind,!!rows.length);
  const friend = scope.kind === 'friends';
  const manager = friend ? '好友管理器' : '群聊管理器';
  const all = friend ? '全部好友' : '全部群聊';
  const permitted = can('push.manageLists');
  const readable = permitted || can('view.push');
  const [book, show] = useState<ContactLists>();
  const [saving, lock] = useState(false);
  const [reading, setReading] = useState(false);
  const busy = saving || reading;
  const [error, fail] = useState('');
  const [opened, open] = useState(false);
  const [draft, edit] = useState<{ id?: string; name: string }>();
  const [filter, filterBy] = useState(everything);
  const [query, search] = useState('');
  const [checked, check] = useState<string[]>([]);
  const [destination, target] = useState(defaultGroup);
  const [revision, reload] = useState(0);
  const [notice, inform] = useState('');
  const [closed, setClosed] = useWorkspaceValue<string>('contact.folders.' + JSON.stringify(scope), '[]');
  const folded = new Set<string>(JSON.parse(closed));
  const request = (method: string, extra = {}) =>
    admin<ContactLists>(sessionId, 'push', '', { method, input: { ...scope, ...extra } });
  useEffect(() => {
    if (!readable) return;
    let live = true;
    fail('');
    setReading(true);
    check([]);
    void request('listContactLists').then(value => {
      if (live) show(value);
    }).catch(e => {
      if (live) {
        show(undefined);
        fail(String(e));
      }
    }).finally(() => { if (live) setReading(false); });
    return () => { live = false; };
  }, [sessionId, readable, revision, version]);
  const groups = useMemo(() => {
    const groups = (book?.lists || []).filter(x => x.type === 'group');
    const index = new Map<string, string[]>();
    for (const g of groups) {
      for (const id of g.members) index.set(id, [...(index.get(id) || []),g.name]);
    }
    const byId = new Map(rows.map(row => [row.id,row]));
    return {
      index,
      folders: [
        {id:everything,name:all,items:rows},
        ...groups.map(g => ({id:g.id,name:g.name,items:g.members.map(id=>byId.get(id)).filter((x): x is Entry=>!!x)})),
        {id:defaultGroup,name:'未分组',items:rows.filter(x=>!index.has(x.id))}
      ]
    };
  },[book,rows,all]);
  const folders = book ? groups.folders.slice(1) : groups.folders.slice(0,1);
  const current = groups.folders.find(g=>g.id===filter) || groups.folders[0];
  const [reviewing, review] = useState(false);
  const selection = new Set(checked);
  const reviewingSelection = reviewing && selection.size > 0;
  const results = reviewingSelection ? rows.filter(row => selection.has(row.id)) : current.items.filter(x => [x.id,x.name,x.note].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const matched = new Set(results.map(row=>row.id));
  const allChecked = !!results.length && results.every(x=>selection.has(x.id));

  const visibleSelected = results.filter(row=>selection.has(row.id)).length;
  const outside = checked.length - visibleSelected;
  function reset() {
    review(false);
    filterBy(everything);
    search('');
    edit(undefined);
    check([]);
    inform('');

  }
  function launch() {
    reset();
    open(true);
  }
  async function save(change: object, message: string) {
    if (!book || busy || !permitted) return;
    lock(true);
    fail('');
    try {
      const next = await request('changeContactList', { ...change, revision: book.revision, confirm:true });
      show(next);
      reset();
      inform(message);
      target('');
    } catch (err) {
      fail(String(err));
    } finally {
      lock(false);
    }
  }
  function move(members: string[], id: string) {
    const group = groups.folders.find(g=>g.id===id);
    if (!group || busy || !members.length) return;
    void ask({
      title:'确认移动分组',
      description:scope.platform + ' · ' + scope.botId + (members === checked && outside ? '，含列表外 ' + outside + ' 个目标' : '') + '，将 ' + members.length + ' 个' + (friend ? '好友' : '群聊') +
        '移至「' + group.name + '」。原分组关联会移除，保留全部标签。',
      action:'确认移动'
    }).then(ok => { if (ok) void save({action:'move',members,id},'已将 '+members.length+' 项移至「'+group.name+'」'); });
  }
  function assignment(id: string, names: string[]) {
    const value = names.length > 1 ? 'multi' : folders.find(g=>g.name===names[0])?.id || '';
    return permitted ? <NativeSelect key={book?.revision} aria-label={'修改分组 '+id} title={names.join('、')} disabled={busy || !book}
      value={value} onChange={e=>{
        const next = e.currentTarget.value;
        e.currentTarget.value=value;
        if (next!==value) move([id],next);
      }}>
      {names.length>1 && <option value="multi" disabled>{names.join('、')}</option>}
      {folders.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
    </NativeSelect> : <span>{names.join('、') || '未分组'}</span>;
  }
  const status = <>
    {error && <div role="alert">{error} <Button variant="outline" disabled={busy} onClick={()=>reload(n=>n+1)}>重新载入</Button></div>}
    {notice && <p role="status">{notice}</p>}
  </>;
  return (
    <aside className="contact-book" aria-label={all}>
      {controls}
      {(readable || can("contacts.import") || can("contacts.export")) && <Button variant="outline" className="w-full" onClick={launch}><Users />{manager}</Button>}
      {tabs}
      {profileSlot && selected && readable && book && createPortal(<>
        <span>{friend ? '好友分组' : '群聊分组'}</span>
        {assignment(selected,groups.index.get(selected) || [])}
      </>, profileSlot)}
      {!opened && status}
      <div className="contact-tree" ref={tree}>
        {loading && !rows.length ? <Loading>正在读取联系人…</Loading> : (groups.folders.length === 2 ? [groups.folders[0]] : folders).map(g => <div key={g.id}>
          <button className="folder-toggle" aria-expanded={!folded.has(g.id)} onClick={()=>{
            const next = new Set(folded);
            if (!next.delete(g.id)) next.add(g.id);
            setClosed(JSON.stringify([...next]));
          }}>
            <ChevronDown size={15} /><b>{g.name}</b><small title="联系人数量">{g.items.length}</small>
          </button>
          {!folded.has(g.id) && <WindowRows scope={"ContactBookg.items:"+(scope.kind+g.id)} estimate={50} rows={g.items} render={row=>
            <div key={row.id} className="book-line-entry">


              <button className="contact-entry" aria-pressed={selected===row.id} onClick={()=>choose(row.id)}>
              <Face row={row} scope={scope}/>
              <span><b>{row.name || row.id}</b><small>{row.note || row.id}</small></span>
              </button>
            </div>}/>}

        </div>)}
      </div>
      {opened && <DialogSurface aria-label={manager} className="book-window console-panel" close={()=>{if(!busy)open(false);}}>
        <PanelHeader title={manager} closeLabel="关闭管理器" disabled={busy} close={()=>open(false)}>
          <Button variant="ghost" size="icon" aria-label="重新读取分组" disabled={busy} onClick={()=>{reset();reload(v=>v+1);}}><RefreshCw size={16}/></Button>
        </PanelHeader>
        <div className="book-manager-tools" role="group" aria-label="名单管理工具">
          {managerTools}
          {labels && <Button variant="outline" size="sm" onClick={()=>{open(false);labels(checked)}}>分组与标签</Button>}
        </div>
        <div className="book-columns">
          <aside>
            {groups.folders.map(g=><div key={g.id} className="book-folder" data-current={current.id===g.id}>
              <button disabled={busy} onClick={()=>{review(false);filterBy(g.id);edit(undefined);}}><span>{g.name}</span><small title="匹配人数">{g.items.length}</small></button>
              {permitted && g.id && g.id!==everything && <>
                <Button variant="ghost" size="icon" aria-label={'重命名 '+g.name} disabled={busy} onClick={()=>edit({id:g.id,name:g.name})}><Pencil size={14}/></Button>
                <Button variant="ghost" size="icon" aria-label={'删除 '+g.name} disabled={busy} onClick={async()=>{
                  if(await ask({title:'删除分组',description:'删除「'+g.name+'」及其名单关联，保留全部联系人和标签。',action:'确认删除',destructive:true}))
                    await save({action:'delete',id:g.id},'已删除分组');
                }}><Trash2 size={14}/></Button>
              </>}
            </div>)}
            {permitted && <Button variant="outline" disabled={!book||busy} onClick={()=>edit({name:''})}><Plus/>添加分组</Button>}
          </aside>
          <section>
            {draft && <form onSubmit={e=>{
              e.preventDefault();
              const old = book?.lists.find(g=>g.id===draft.id);
              void save({action:'save',type:'group',name:draft.name.trim(),id:draft.id,members:old?.members || []},'分组已保存');
            }}>
              <Input autoFocus maxLength={48} aria-label="分组名称" placeholder="分组名称" value={draft.name} disabled={busy} onInput={e=>edit({...draft,name:e.currentTarget.value})}/>
              <Button type="submit" disabled={busy||!draft.name.trim()||[all,'未分组'].includes(draft.name.trim())}>保存分组</Button>
              <Button type="button" variant="ghost" disabled={busy} onClick={()=>edit(undefined)}>取消</Button>
            </form>}
            {status}
            <div className="book-line">
              <Input type="search" disabled={reviewingSelection} aria-label="搜索管理器名单" placeholder="搜索名称、备注或 ID" value={query} onInput={e=>{search(e.currentTarget.value);}}/>
              <small>匹配 {results.length} 项</small>
            </div>
            {permitted && <div className="book-line">
              {!reviewingSelection && <label><input type="checkbox" checked={allChecked} disabled={busy || !results.length} onChange={()=>check(allChecked ? checked.filter(id=>!matched.has(id)) : [...new Set([...checked,...results.map(x=>x.id)])])}/> 全选搜索结果</label>}
              {checked.length > 0 && <>
                <span role="status">已选 {checked.length} 个，列表外 {outside} 个</span>
                <Button variant="outline" disabled={busy} onClick={()=>{review(!reviewingSelection);}}>
                  {reviewingSelection ? '返回筛选结果' : '核对已选'}
                </Button>
                <Button variant="ghost" disabled={busy} onClick={()=>{check([]);review(false);}}>清空选择</Button>
                {pushChecked && <Button disabled={busy || checked.length > 100} onClick={()=>{
                  if (pushChecked(checked)) open(false);
                  else fail('部分目标已无法发送，请核对已选对象后再试。');
                }}>推送已选（{checked.length}）</Button>}
                {pushChecked && checked.length > 100 && <small role="alert">单次最多推送 100 个，请分批选择。</small>}
              <NativeSelect aria-label="目标分组" disabled={busy} value={destination} onChange={e=>target(e.currentTarget.value)}>
                {folders.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
              </NativeSelect>
              <Button disabled={!book||busy||!checked.length} onClick={()=>move(checked,destination)}>批量移动</Button>
              </>}
            </div>}
            <div className="book-rows">
              <div className="book-record"><b>昵称</b><b>备注</b><b>分组</b></div>
              {<WindowRows scope={"ContactBookresults:"+(query)} estimate={50} rows={results} render={row=>{
                const names=groups.index.get(row.id) || [];
                return <div key={row.id} className="book-record">
                  <label>{permitted && <input type="checkbox" aria-label={'选择对象 '+row.id} disabled={busy} checked={selection.has(row.id)}
                    onChange={()=>{if(checked.length===1 && selection.has(row.id)) review(false);check(selection.has(row.id)?checked.filter(id=>id!==row.id):[...checked,row.id]);}}/>}
                    <Face row={row} scope={scope}/><span>{row.name || row.id}<small>{row.id} · {sourceLabel(row)}</small></span></label>
                  <span>{row.note || '—'}</span>
                  {assignment(row.id,names)}
                </div>;
              }}/>}
              {!results.length && <p>暂无匹配记录</p>}

            </div>
          </section>
        </div>
      </DialogSurface>}
    </aside>
  );
}
