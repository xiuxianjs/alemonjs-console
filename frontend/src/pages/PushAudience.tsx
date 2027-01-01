import { WindowRows } from '@/components/ui/continuous';
import { Loading } from '@/components/ui/skeleton';
import { useEffect, useState } from 'preact/hooks';
import { admin } from '@/api/console';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Dialog, useConsole } from './shared';
import type { AudienceFilter, ContactList, ContactLists, PushRate, ListScope } from '../../../src/features/contacts/audience';
import type { DirectoryPreview } from '../../../src/features/contacts/push';
type Account = Pick<ListScope, 'platform' | 'botId'>;
type Options = { account: Account; close: () => void };
function toggle(values: string[], id: string) {
  return values.includes(id) ? values.filter((v) => v !== id) : [...values, id];
}
// Manual examples only. No account matching or persisted preset IDs.
const rateExamples = [
  { intervalMs: 3000, perMinute: 20, hint: '低频通知，例如 IRC。先确认所在网络的发言规则。' },
  { intervalMs: 2400, perMinute: 25, hint: '小批量通知，例如未认证或认证状态未知的 QQ 机器人单聊、群聊。' },
  { intervalMs: 2000, perMinute: 30, hint: '间隔播报，例如 Twitch 普通账号、黑盒语音已授权频道。' },
  { intervalMs: 1250, perMinute: 48, hint: '分散到多个会话，例如已认证 QQ 机器人群聊。不要连续发往同一群。' },
  { intervalMs: 1000, perMinute: 60, hint: '常规通知，例如钉钉企业机器人、Matrix。客服消息还需核实互动窗口和余额。' },
  { intervalMs: 500, perMinute: 120, hint: '跨会话通知，例如 KOOK、Mattermost、Zulip、企业微信。单会话及上传另有限制。' },
  { intervalMs: 250, perMinute: 240, hint: '多会话分发，例如 Slack、Messenger、Instagram。先确认会话权限和时间窗口。' },
  { intervalMs: 125, perMinute: 480, hint: '多对象单聊，例如已认证 QQ 机器人私聊、Teams。QQ 群聊或未认证账号不适用。' },
  { intervalMs: 100, perMinute: 600, hint: '跨会话分发，例如飞书、Discord、Google Chat、WhatsApp。请核对同一目标的限制。' },
  { intervalMs: 50, perMinute: 1200, hint: '大批量分发，例如 Telegram、LINE。先核对对象授权和剩余额度。' }
];

export function RateDialog(props: Options) {
  return <AccountRateDialog key={JSON.stringify([props.account.platform, props.account.botId])} {...props} />;
}

function AccountRateDialog({ account, close }: Options) {
  const { sessionId, can } = useConsole();
  const [rate, set] = useState<PushRate>();
  const [error, fail] = useState('');
  const [busy, lock] = useState(false);
  const [preview, choose] = useState('');
  const example = rateExamples.find(item => String(item.perMinute) === preview);
  const [seconds, interval] = useState('');
  const [limit, maximum] = useState('');
  const [attempt, retry] = useState(0);
  const intervalMs = Math.round(Number(seconds) * 1000);
  const perMinute = Number(limit);
  const invalidSeconds = !seconds || Number(seconds) < 0 || Number(seconds) > 3600 || Number(seconds) !== intervalMs / 1000;
  const invalidLimit = !limit || !Number.isInteger(perMinute) || perMinute < 0 || perMinute > 6000;
  useEffect(() => {
    let live = true;
    fail('');
    void admin<PushRate>(sessionId, 'push', '', { method: 'getPushRate', input: account })
      .then(value => {
        if (!live) return;
        set(value);
        interval(String(value.intervalMs / 1000));
        maximum(String(value.perMinute));
      })
      .catch(e => { if (live) fail(String(e)); });
    return () => { live = false; };
  }, [attempt, sessionId, account.platform, account.botId]);
  async function save() {
    if (!rate || busy || invalidSeconds || invalidLimit) return;
    fail('');
    lock(true);
    try {
      await admin(sessionId, 'push', '', { method: 'setPushRate', input: { ...account, ...rate, intervalMs, perMinute, confirm: true } });
      close();
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <Dialog
      title='推送频率'
      close={() => {
        if (!busy) close();
      }}
    >
      <div className='stack'>
        <p>
          {account.platform} · {account.botId} 的所有推送任务共用额度，包括定时推送、重试和插件推送。每个气泡按一次发送计算。
        </p>
        {!rate && !error && <Loading>正在读取推送频率…</Loading>}
        {!rate && error && <Button variant='outline' onClick={() => retry(n=>n+1)}>重新读取频率</Button>}
        {rate && (
          <fieldset disabled={busy || !can('push.manageRate')} className='stack min-w-0'>
            {can('push.manageRate') && (
              <div className='grid min-w-0 gap-2'>
                <div className='flex items-center gap-2'>
                  <NativeSelect className='min-w-0 flex-1' aria-label='参考方案' value={preview}
                    onChange={e => choose(e.currentTarget.value)}>
                    <option value=''>查看参考方案（可选）</option>
                    {rateExamples.map(item => (
                      <option key={item.perMinute} value={String(item.perMinute)}>
                        {item.intervalMs / 1000} 秒 · 每分钟 {item.perMinute} 次
                      </option>
                    ))}
                  </NativeSelect>
                  <Button type='button' variant='outline' disabled={!example} onClick={() => {
                    if (!example) return;
                    interval(String(example.intervalMs / 1000));
                    maximum(String(example.perMinute));
                    choose('');
                  }}>填入参数</Button>
                </div>
                <small aria-live='polite'>{example
                  ? '适用参考 · ' + example.hint
                  : '方案仅供参考，选择后可预览。填入参数后仍可修改，保存才生效。'}</small>
              </div>
            )}
            <label>
              最小发送间隔（秒）
              <Input
                type='number'
                min={0}
                max={3600}
                step={0.001}
                required
                aria-invalid={invalidSeconds}
                aria-describedby='push-interval-note'
                value={seconds}
                onInput={(e) => interval(e.currentTarget.value)}
              />
            </label>
            <small id='push-interval-note' className={invalidSeconds ? 'warn' : ''}>请输入 0 至 3600 秒，最多三位小数。</small>
            <label>
              每分钟最多发送（次）
              <Input
                type='number'
                min={0}
                max={6000}
                required
                aria-invalid={invalidLimit}
                aria-describedby='push-limit-note'
                value={limit}
                onInput={(e) => maximum(e.currentTarget.value)}
              />
            </label>
            <small id="push-limit-note" className={invalidLimit ? "warn" : ""}>请输入 0 至 6000 之间的整数。</small>
            <small>0 关闭对应限制。频率是上限，当前队列每秒最多启动一个目标。保存会影响本账号待发送的消息。</small>
            {can('push.manageRate') && (
              <Button onClick={save} disabled={invalidSeconds || invalidLimit}>
                保存频率
              </Button>
            )}
          </fieldset>
        )}
        {error && <p role='alert'>{error}</p>}
      </div>
    </Dialog>
  );
}
function Selector({
  items,
  selected,
  change,
  label
}: {
  items: DirectoryPreview['items'];
  selected: string[];
  change: (ids: string[]) => void;
  label: string;
}) {
  const [query, search] = useState('');
  const [onlySelected, review] = useState(false);
  const ids = new Set(selected);
  const term = query.trim().toLowerCase();
  const matches = items.filter(x => (!onlySelected || ids.has(x.id)) && (x.name + ' ' + x.id).toLowerCase().includes(term));
  const matchedIds = new Set(matches.map(x => x.id));
  const outside = selected.filter(id => !matchedIds.has(id));
  return (
    <div className='stack'>
      <div className='actions flex-wrap'>
        <b>
          {label} · {selected.length}
        </b>
        <label className='flex min-h-9 items-center gap-2'>
          <Checkbox checked={onlySelected} onInput={() => { review(!onlySelected);  }} />
          仅看已选
        </label>
        <Button size='sm' variant='outline' disabled={!matches.length || onlySelected}
          onClick={() => change([...new Set([...selected, ...matchedIds])])}>
          全选当前结果
        </Button>
        <Button size='sm' variant='outline' disabled={outside.length === selected.length}
          onClick={() => change(outside)}>
          {term || outside.length ? '取消选中当前结果' : '清空'}
        </Button>
        {!!outside.length && (
          <Button size='sm' variant='outline' onClick={() => change([])}>清空全部已选（{selected.length}）</Button>
        )}
      </div>
      <Input
        aria-label={label + '搜索'}
        placeholder='搜索名称或 ID'
        value={query}
        onInput={(e) => {
          search(e.currentTarget.value);

        }}
      />
      <small role='status'>
        匹配 {matches.length} 个
        {!!outside.length && '，当前结果外已选 ' + outside.length + ' 个'}
      </small>
      <div className='max-h-52 overflow-y-auto'>
        {<WindowRows scope={"PushAudiencematches:"+(query)} estimate={43} rows={matches} render={(x) => (
          <label key={x.id} className='flex items-center gap-2 border-b py-2 break-all'>
            <Checkbox checked={ids.has(x.id)} onInput={() => change(toggle(selected, x.id))} />
            {x.name} · {x.id}
          </label>
        )}/>}
        {!matches.length && <small>没有匹配对象</small>}

      </div>
    </div>
  );
}
export function AudienceDialog({
  account,
  kind,
  initial,
  directory,
  selected,
  close,
  apply
}: Options & {
  kind: string;
  initial?: AudienceFilter;
  selected: string[];
  directory?: DirectoryPreview['items'];
  apply?: (preview: DirectoryPreview) => void;
}) {
  const { sessionId, can } = useConsole();
  const ask = useConfirm();
  const [book, show] = useState<ContactLists>();
  const [attempt, retryLoad] = useState(0);
  const [items, rows] = useState<DirectoryPreview['items']>([]);
  const [edit, open] = useState<ContactList>();
  const [error, fail] = useState(''),
    [busy, lock] = useState(false);
  const [groups, choose] = useState(initial?.groupIds || []),
    [tags, tag] = useState(initial?.tagIds || []),
    [all, match] = useState(initial?.tagMode === 'all'),
    [excluded, exclude] = useState(initial?.excludeIds || []);
  const request = <T,>(method: string, input: object = {}) =>
    admin<T>(sessionId, 'push', '', { method, input: { ...account, kind, ...input } });
  useEffect(() => {
    let active = true;
    fail('');
    void Promise.all([
      request<ContactLists>('listContactLists'),
      directory ? Promise.resolve({ items: directory }) : request<DirectoryPreview>('previewDirectoryPush')
    ])
      .then(([b, p]) => {
        if (!active) return;
        show(b);
        rows(p.items);
      })
      .catch((e) => { if (active) fail(String(e)); });
    return () => { active = false; };
  }, [attempt]);
  const manage = can('push.manageLists');
  async function run(fn: () => Promise<void>) {
    lock(true);
    fail('');
    try {
      await fn();
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  async function commit(remove: boolean) {
    if (!edit || !book) return;
    if (
      remove &&
      !(await ask({
        title: '删除' + (edit.type === 'tag' ? '标签' : '分组'),
        description: '仅删除「' + edit.name + '」及其关联，保留好友和群聊。已创建的任务不变。',
        action: '确认删除',
        destructive: true
      }))
    )
      return;
    const next = await request<ContactLists>('changeContactList', {
      ...edit,
      id: edit.id || undefined,
      action: remove ? 'delete' : 'save',
      confirm: true,
      revision: book.revision
    });
    show(next);
    if (remove) {
      choose(groups.filter((id) => id !== edit.id));
      tag(tags.filter((id) => id !== edit.id));
    } else if (!edit.id) {
      const id = next.lists.at(-1)!.id;
      if (edit.type === 'group') choose([...groups, id]);
      else tag([...tags, id]);
    }
    open(undefined);
  }
  const lists = book?.lists ?? [];
  const selectedIds = new Set([...groups, ...tags]);
  const missing = [...selectedIds].some((id) => !lists.some((l) => l.id === id));
  const members = buildMembers();
  const candidates = items.filter((x) => {
    const member = (id: string) => members.get(id)?.has(x.id);
    return (!groups.length || groups.some(member)) && (!tags.length || (all ? tags.every(member) : tags.some(member)));
  });
  function buildMembers() {
    return new Map(lists.map((l) => [l.id, new Set(l.members)]));
  }
  const skipped = new Set(excluded);
  const count = candidates.filter((x) => !skipped.has(x.id)).length;
  return (
    <Dialog
      title={edit ? (edit.id ? '编辑' : '新建') + (edit.type === 'tag' ? '标签' : '分组') : directory ? '分组与标签' : '分组、标签与排除'}
      close={() => {
        if (!busy) close();
      }}
    >
      <fieldset className='stack min-w-0' disabled={busy}>
        <small>
          {account.platform} · {account.botId} · {kind === 'friends' ? '好友' : '群聊'}
        </small>
        {edit ? (
          <>
            <Input
              aria-label='名称'
              placeholder='名称'
              maxLength={48}
              value={edit.name}
              onInput={(e) => open({ ...edit, name: e.currentTarget.value })}
            />
            <Selector
              key='members'
              label='选择成员'
              items={items}
              selected={edit.members}
              change={(members) => open({ ...edit, members })}
            />
            <div className='actions flex-wrap'>
              <Button
                variant='outline'
                onClick={() => {
                  open(undefined);
                  fail('');
                }}
              >
                返回
              </Button>
              {edit.id && (
                <Button variant='destructive' onClick={() => run(() => commit(true))}>
                  删除
                </Button>
              )}
              <Button disabled={!edit.name.trim()} onClick={() => run(() => commit(false))}>
                保存名单
              </Button>
            </div>
          </>
        ) : book ? (
          <>
            <small>
              {directory
                ? '仅在当前机器人和通讯录生效。更新成员不会修改已提交的推送。'
                : '分组之间取并集。选择标签后，需同时满足标签条件。都不选时使用全部本地对象。'}
            </small>
            {(['group', 'tag'] as const).map((type) => {
              const title = type === 'group' ? '分组' : '标签';
              const ids = type === 'group' ? groups : tags;
              const update = type === 'group' ? choose : tag;
              return (
                <section key={type} className='stack'>
                  <div className='actions flex-wrap'>
                    <b>{title}</b>
                    {manage && (
                      <Button size='sm' variant='outline' onClick={() => open({ type, id: '', name: '', members: selected })}>
                        新建{title}
                      </Button>
                    )}
                    {!directory && type === 'tag' && (
                      <label className='flex items-center gap-2'>
                        <Checkbox checked={all} onInput={() => match(!all)} />
                        同时满足全部标签
                      </label>
                    )}
                  </div>
                  {lists
                    .filter((x) => x.type === type)
                    .map((x) => (
                      <div className='row' key={x.id}>
                        <label className='flex items-center gap-2 break-all'>
                          {!directory && <Checkbox checked={ids.includes(x.id)} onInput={() => update(toggle(ids, x.id))} />}
                          {x.name}（{x.members.length}）
                        </label>
                        {manage && (
                          <Button size='sm' variant='outline' aria-label={'编辑' + title + x.name} onClick={() => open(x)}>
                            编辑
                          </Button>
                        )}
                      </div>
                    ))}
                </section>
              );
            })}
            {apply && (
              <>
                {missing && (
                  <Button
                    onClick={() => {
                      choose([]);
                      tag([]);
                    }}
                  >
                    名单已变化，清空筛选
                  </Button>
                )}
                <Selector key='exclude' label='排除对象' items={candidates} selected={excluded} change={exclude} />
                <Button
                  disabled={missing || !count}
                  onClick={() =>
                    run(async () => {
                      const preview = await request<DirectoryPreview>('previewDirectoryPush', {
                        groupIds: groups,
                        tagIds: tags,
                        tagMode: all ? 'all' : 'any',
                        excludeIds: excluded
                      });
                      apply(preview);
                    })
                  }
                >
                  核对名单（{count}）
                </Button>
              </>
            )}
          </>
        ) : (
          !error && <p>读取通讯录…</p>
        )}
        {error && <p role='alert'>{error}</p>}
        {error && !book && <Button variant='outline' onClick={() => retryLoad(n => n + 1)}>重新读取名单</Button>}
      </fieldset>
    </Dialog>
  );
}
