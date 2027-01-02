import { useEffect, useState } from 'preact/hooks';
import { admin } from '@/api/console';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, useConsole } from './shared';
import type { ContactProfile, ContactProfileChange, ContactProfileQuery } from '../../../src/features/contacts/profile';

export default function ContactProfileEditor({
  query,
  close,
  saved
}: {
  query: ContactProfileQuery;
  close: () => void;
  saved: () => void;
}) {
  const { sessionId } = useConsole();
  const [data, set] = useState<ContactProfile>(),
    [error, fail] = useState(''),
    [busy, lock] = useState(false);
  const [changes, edit] = useState<Partial<ContactProfileChange>>({});
  const [selected, select] = useState<string[]>([]);
  const [version, reload] = useState(0);
  useEffect(() => {
    let live = true;
    set(undefined);
    fail('');
    admin<ContactProfile>(sessionId, 'push', '', { method: 'getContactProfile', input: query })
      .then((p) => {
        if (!live) return;
        set(p);
        edit({});
        select(p.lists.filter((x) => x.selected).map((x) => x.id));
      })
      .catch((e) => {
        if (live) fail(String(e));
      });
    return () => {
      live = false;
    };
  }, [sessionId, query, version]);
  async function save() {
    if (!data || busy) return;
    lock(true);
    fail('');
    try {
      const ids = (type: 'group' | 'tag') => data.lists.filter((x) => x.type === type && selected.includes(x.id)).map((x) => x.id);
      await admin(sessionId, 'push', '', {
        method: 'updateContactProfile',
        input: { ...query, ...changes, digest: data.digest, confirm: true, groupIds: ids('group'), tagIds: ids('tag') }
      });
      saved();
    } catch (e) {
      fail(String(e));
      lock(false);
    }
  }
  return (
    <Dialog
      title='本地资料'
      close={() => {
        if (!busy) close();
      }}
    >
      <div className='stack profile-editor'>
        <small className='break-all'>
          {query.platform} · {query.kind === 'friends' ? '好友' : '群聊'} · {query.id}
        </small>
        {error && (
          <div role='alert'>
            {error}{' '}
            <Button variant='outline' onClick={() => reload(version + 1)}>
              放弃修改并刷新
            </Button>
          </div>
        )}
        {!data && !error && <p>正在读取资料…</p>}
        {data && (
          <>
            <p>修改只保存在控制台。手动设置的字段会保留，其他字段跟随平台同步。</p>
            {(['name', 'note'] as const).map((key) => {
              const title = key === 'name' ? '名称' : '备注';
              const change = changes[key];
              const owner = change === null ? undefined : change !== undefined ? 'manual' : data.fields[key];
              const value = change === null ? data.synced?.[key] ?? (key === 'name' ? data.id : '') : change ?? data[key];
              const source = owner === 'manual' ? '手动设置' : owner === 'import' ? '文件导入' : data.synced ? '跟随平台' : '未设置';
              return (
                <div className='stack' key={key}>
                  <strong>
                    {title} · {source}
                  </strong>
                  {key === 'name' ? (
                    <Input
                      aria-label='本地名称'
                      maxLength={128}
                      value={value}
                      onInput={(e) => edit({ ...changes, name: e.currentTarget.value })}
                    />
                  ) : (
                    <textarea
                      aria-label='本地备注'
                      rows={3}
                      className='w-full rounded-md border p-2'
                      maxLength={2048}
                      value={value}
                      onInput={(e) => edit({ ...changes, note: e.currentTarget.value })}
                    />
                  )}
                  <div className='actions flex-wrap'>
                    <small className='break-all'>
                      {data.synced ? '平台' + title + ' · ' + (data.synced[key] || '空') : '暂无平台资料'}
                    </small>
                    {owner && (
                      <Button variant='outline' onClick={() => edit({ ...changes, [key]: null })}>
                        {data.synced ? '恢复平台' : '清除本地'}
                        {title}
                      </Button>
                    )}
                    {!owner && data.synced && (
                      <Button variant='outline' onClick={() => edit({ ...changes, [key]: value })}>
                        固定当前{title}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
            {(['group', 'tag'] as const).map((type) => {
              const options = data.lists.filter((x) => x.type === type);
              return (
                <div key={type}>
                  <strong>{type === 'group' ? '分组' : '标签'}</strong>
                  <div className='actions flex-wrap'>
                    {options.map((x) => (
                      <label key={x.id} className='break-all'>
                        <input
                          type='checkbox'
                          checked={selected.includes(x.id)}
                          onChange={(e) => select(e.currentTarget.checked ? [...selected, x.id] : selected.filter((id) => id !== x.id))}
                        />{' '}
                        {x.name}
                      </label>
                    ))}
                    {!options.length && <small>暂无{type === 'group' ? '分组' : '标签'}</small>}
                  </div>
                </div>
              );
            })}
            <Button disabled={busy} onClick={save}>
              保存本地资料
            </Button>
          </>
        )}
      </div>
    </Dialog>
  );
}

export { ContactDifferences } from './ContactDifferences';
