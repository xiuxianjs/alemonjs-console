import { useState } from 'preact/hooks';
import { admin } from '@/api/console';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Dialog, useConsole } from './shared';
import type { ContactPreview, ContactChoice, ManualBook } from '../../../src/features/contacts/manual';

const labels = { friends: '好友', groups: '群聊' };
const reasons: Record<string, string> = {
  directory: '本地同步名单',
  manual: '人工名单',
  conflict: '好友与群重号',
  conversation: '会话 ID，需单独核实类型',
  unknown: '未识别',
  recent: '最近会话推测',
  format: '按平台规则推测',
  invalid: '不支持该目标'
};
type Kind = ContactChoice['kind'];
type Draft = ContactPreview['rows'][number] & { selected?: Kind; alias?: string; note?: string };
export function ContactImport({
  account,
  initial,
  close,
  saved
}: {
  account: { platform: string; botId: string };
  initial: string;
  close: () => void;
  saved: (message: string, kind?: Kind) => void;
}) {
  const { sessionId, can } = useConsole();
  const ask = useConfirm();
  const [ids, type] = useState(initial),
    [busy, lock] = useState(false),
    [error, fail] = useState(''),
    [preview, set] = useState<ContactPreview>(),
    [rows, update] = useState<Draft[]>([]),
    [book, show] = useState<ManualBook>(),
    [page, go] = useState(0);
  const batch = { ...account, ids, recent: can('view.recent') };
  const call = <T,>(method: string, input: object) => admin<T>(sessionId, 'push', '', { method, input });
  async function run(action: () => Promise<void>) {
    lock(true);
    fail('');
    try {
      await action();
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  function identify() {
    return run(async () => {
      const result = await call<ContactPreview>('previewContactIds', batch);
      set(result);
      update(result.rows.map((r) => ({ ...r, selected: r.kind })));
      go(0);
    });
  }
  const choices = rows.flatMap((r) => (r.selected ? [{ id: r.id, kind: r.selected, name: r.alias, note: r.note || undefined }] : []));
  const friends = choices.filter((x) => x.kind === 'friends').length;
  const summary = '好友 ' + friends + ' · 群聊 ' + (choices.length - friends) + ' · 跳过 ' + (rows.length - choices.length);
  function save() {
    return run(async () => {
      if (
        !(await ask({
          title: '确认导入人工名单',
          description: summary + '。保存后将纳入对应通讯录和后续全量推送，当前不会发送消息。',
          action: '确认导入'
        }))
      )
        return;
      await call('importContactIds', { ...batch, digest: preview?.digest, choices, confirm: true });
      saved('已导入 · ' + summary, choices[0]?.kind);
    });
  }
  const entries = book
    ? [...book.friends.map((x) => ({ ...x, kind: 'friends' as const })), ...book.groups.map((x) => ({ ...x, kind: 'groups' as const }))]
    : [];
  const count = book ? entries.length : rows.length;
  const start = page * 30;
  return (
    <Dialog
      title='批量识别 ID'
      close={() => {
        if (!busy) close();
      }}
    >
      <fieldset className='stack min-w-0' disabled={busy}>
        <small>
          {account.platform} · {account.botId}　仅保存本地名单，不会添加好友、加入群聊或发送消息。
        </small>
        {book ? (
          <>
            <div className='actions'>
              <Button
                variant='outline'
                onClick={() => {
                  show(undefined);
                  go(0);
                }}
              >
                返回导入
              </Button>
              人工名单（{entries.length}）
            </div>
            {entries.slice(start, start + 30).map((x) => (
              <div className='row flex-wrap' key={x.kind + x.id}>
                <span className='break-all flex-1'>
                  {labels[x.kind]} ·{' '}
                  {x.origin === 'profile' ? '平台资料覆盖' : x.origin === 'import' || x.archived ? '文件导入' : '人工录入'} ·{' '}
                  {x.name === x.id ? '' : x.name + ' · '}
                  {x.id} {x.note && x.note !== '手动导入' ? ' · ' + x.note : ''}
                </span>
                <Button
                  variant='outline'
                  onClick={() =>
                    run(async () => {
                      if (
                        !(await ask({
                          title: '移除人工记录',
                          description: x.id + ' 的平台同步记录和已有任务不受影响。',
                          action: '确认移除',
                          destructive: true
                        }))
                      )
                        return;
                      await call('removeManualContacts', { ...account, revision: book.revision, kind: x.kind, ids: [x.id], confirm: true });
                      saved('已移除人工记录', x.kind);
                    })
                  }
                >
                  移除
                </Button>
              </div>
            ))}
          </>
        ) : !preview ? (
          <>
            <p>粘贴纯 ID，用换行、空格、逗号或分号分隔。单次最多 5000 个。</p>
            <textarea
              aria-label='批量 ID'
              className='w-full rounded-md border p-3'
              rows={6}
              value={ids}
              placeholder={'00123，456\n789'}
              onInput={(e) => type(e.currentTarget.value)}
            />
            <div className='actions flex-wrap'>
              <Button disabled={!ids.trim()} onClick={identify}>
                识别 ID
              </Button>
              <Button
                variant='outline'
                onClick={() =>
                  run(async () => {
                    show(await call<ManualBook>('listManualContacts', account));
                    go(0);
                  })
                }
              >
                管理人工名单
              </Button>
            </div>
          </>
        ) : (
          <>
            <strong>
              {summary} · 重复 {preview.duplicates}
            </strong>
            <small>
              优先匹配本地名单。推测结果未经平台验证，请核对后导入。重号和未识别项默认跳过。
              {account.platform === 'qq-bot' ? '群聊仅填普通群 OpenID，频道服务器不可导入。' : ''}
            </small>
            <div className='actions flex-wrap'>
              {(['friends', 'groups'] as const).map(
                (k) =>
                  rows.some((x) => x.source === 'unknown' && x.allowed.includes(k)) && (
                    <Button
                      variant='outline'
                      onClick={() => update(rows.map((x) => (x.source === 'unknown' && x.allowed.includes(k) ? { ...x, selected: k } : x)))}
                    >
                      未识别归为{labels[k]}
                    </Button>
                  )
              )}
              <Button
                variant='outline'
                onClick={() => update(rows.map((x) => (['format', 'recent'].includes(x.source) ? { ...x, selected: undefined } : x)))}
              >
                跳过推测项
              </Button>
            </div>
            {rows.slice(start, start + 30).map((r) => {
              const patch = (p: Partial<Draft>) => update(rows.map((x) => (x === r ? { ...x, ...p } : x)));
              return (
                <div className='border-b pb-2' key={r.id}>
                  <div className='break-all'>
                    {r.id}　
                    <small>
                      {reasons[r.source]} {r.matched && !r.kind ? labels[r.matched] + '（不可直接推送）' : ''} {r.name}
                    </small>
                  </div>
                  <div className='row flex-wrap'>
                    <NativeSelect
                      aria-label={r.id + ' 类型'}
                      disabled={!r.allowed.length}
                      value={r.selected || ''}
                      onChange={(e) => patch({ selected: (e.currentTarget.value as Kind) || undefined })}
                    >
                      <option value=''>跳过</option>
                      {r.allowed.map((k) => (
                        <option value={k}>{labels[k]}</option>
                      ))}
                    </NativeSelect>
                    <Input
                      className='flex-1'
                      disabled={!r.selected}
                      aria-label={r.id + ' 备注名'}
                      maxLength={128}
                      placeholder='备注名（可选）'
                      value={r.alias || ''}
                      onInput={(e) => patch({ alias: e.currentTarget.value })}
                    />
                    <Input
                      className='flex-1'
                      disabled={!r.selected}
                      aria-label={r.id + ' 本地备注'}
                      placeholder='本地备注（可选）'
                      maxLength={2048}
                      value={r.note || ''}
                      onInput={(e) => patch({ note: e.currentTarget.value })}
                    />
                  </div>
                </div>
              );
            })}
          </>
        )}
        {count > 30 && (
          <div className='actions'>
            <Button disabled={!page} onClick={() => go(page - 1)}>
              上一页
            </Button>
            {page + 1}/{Math.ceil(count / 30)}
            <Button disabled={start + 30 >= count} onClick={() => go(page + 1)}>
              下一页
            </Button>
          </div>
        )}
        {preview && (
          <div className='actions'>
            <Button
              variant='outline'
              onClick={() => {
                set(undefined);
                update([]);
                go(0);
              }}
            >
              修改输入
            </Button>
            <Button disabled={!choices.length} onClick={save}>
              导入所选（{choices.length}）
            </Button>
          </div>
        )}
        {error && <p role='alert'>{error}</p>}
      </fieldset>
    </Dialog>
  );
}
