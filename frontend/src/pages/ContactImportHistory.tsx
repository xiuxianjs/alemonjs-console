import { useState, useEffect } from 'preact/hooks';
import { Input } from '@/components/ui/input';
import type { ContactCorrection } from '../../../src/features/contacts/migrations';
import type { ContactTransferPreview } from '../../../src/features/contacts/transfer';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/alert-dialog';
import {
  writeContactFailures,
  contactIssueCode,
  contactCorrectionDraft,
  type FailureExportMode,
  type ContactIssue
} from '../../../src/features/contacts/sheets';
import type { ContactImportRecord } from '../../../src/features/contacts/import-log';

export async function downloadFailures(items: ContactIssue[], format: 'csv' | 'xlsx', mode: FailureExportMode = 'pending') {
  const bytes = await writeContactFailures(items, format, mode);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([new Uint8Array(bytes)], {
      type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
  );
  link.download = (mode === 'audit' ? '名单修正审计-' : '名单失败明细-') + Date.now() + '.' + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
type Props = {
  call: <T>(method: string, input?: object) => Promise<T>;
  run: (fn: () => Promise<void>) => Promise<void>;
  saved: (message: string) => void;
  focus?: string;
};
export default function ContactImportHistory({ call, run, saved, focus }: Props) {
  const [page, go] = useState(0),
    [data, set] = useState<{ total: number; items: ContactImportRecord[] }>(),
    [details, view] = useState<{ id: string; issues: ContactIssue[] }>();
  const ask = useConfirm();
  useEffect(() => {
    void run(async () => {
      view(focus && page === 0 ? { id: focus, issues: await call<ContactIssue[]>('getContactFailures', { id: focus }) } : undefined);
      set(await call('listContactImports', { offset: page * 10, limit: 10 }));
    });
  }, [page, focus]);
  const undo = (item: ContactImportRecord) =>
    run(async () => {
      if (
        !(await ask({
          title: '撤销这次导入',
          description:
            (item.fileName || '批量 ID') +
            ' · ' +
            item.count +
            ' 条。将恢复本次改变的人工联系人和分组标签。已发送的消息和已创建的推送任务不受影响。',
          action: '确认撤销',
          destructive: true
        }))
      )
        return;
      await call('undoContactImport', { id: item.id, confirm: true });
      saved('已撤销导入');
    });
  return (
    <div className='stack'>
      <small>当前目录 · 共 {data?.total ?? 0} 条。撤销时会检查后续修改，存在冲突则保留现状。</small>
      {details && (
        <CorrectionEditor
          key={details.id}
          call={call}
          run={run}
          saved={saved}
          id={details.id}
          issues={details.issues}
          close={() => view(undefined)}
        />
      )}
      {!details &&
        data?.items.map((x) => (
          <div key={x.id} className='border-b pb-3'>
            <strong className='break-all'>
              {{ partial: '部分导入', imported: '已导入', failed: '失败', undone: '已撤销' }[x.status]} ·{' '}
              {x.fileName || (x.format === 'ids' ? '批量 ID' : x.format.toUpperCase())}
            </strong>
            <p>
              <small>
                {new Date(x.createdAt).toLocaleString()} · {x.actor} {x.templateName ? ' · 模板 ' + x.templateName : ''}
              </small>
            </p>
            <p>
              {x.failed
                ? '导入 ' + x.count + ' 条 · 失败 ' + x.failed + ' 条'
                : '联系人 ' + x.count + ' · 新增 ' + x.added + ' · 新分组和标签 ' + x.created + ' · 新增关联 ' + x.links}
            </p>
            {!!x.corrected && (
              <p>
                已修正 {x.corrected} 条 · 剩余 {x.failed - x.corrected} 条
              </p>
            )}
            {x.undoneAt && <small>撤销于 {new Date(x.undoneAt).toLocaleString()}</small>}
            {(x.status === 'imported' || x.status === 'partial') && x.changed && (
              <Button variant='outline' onClick={() => undo(x)}>
                撤销导入
              </Button>
            )}
            {!!x.failed && (
              <Button
                variant='outline'
                onClick={() => run(async () => view({ id: x.id, issues: await call<ContactIssue[]>('getContactFailures', { id: x.id }) }))}
              >
                查看失败明细
              </Button>
            )}
          </div>
        ))}
      {!details && data && data.total > 10 && (
        <div className='actions'>
          <Button disabled={!page} onClick={() => go(page - 1)}>
            上一页
          </Button>
          {page + 1}/{Math.ceil(data.total / 10)}
          <Button disabled={(page + 1) * 10 >= data.total} onClick={() => go(page + 1)}>
            下一页
          </Button>
        </div>
      )}
    </div>
  );
}

function CorrectionEditor({ id, issues, call, run, saved, close }: Props & { id: string; issues: ContactIssue[]; close: () => void }) {
  const [page, go] = useState(0),
    [changes, edit] = useState<Map<number, ContactCorrection>>(new Map()),
    [overwrite, replace] = useState(false);
  const ask = useConfirm();
  const start = page * 10;
  const apply = () =>
    run(async () => {
      const input = { id, changes: [...changes.values()], overwrite };
      const preview = await call<ContactTransferPreview>('previewContactCorrections', input);
      if (
        !(await ask({
          title: '重新导入修正行',
          description:
            '仅重新导入选中的 ' +
            changes.size +
            ' 条。新增 ' +
            preview.added +
            ' 条，已有 ' +
            preview.existing +
            ' 条，新增关联 ' +
            preview.links +
            ' 条。' +
            (overwrite ? '采用修正后的非空值，手动设置保留。' : '保留已有名称和备注。'),
          action: '确认重新导入'
        }))
      )
        return;
      await call('importContactCorrections', { ...input, digest: preview.digest, confirm: true });
      saved('已重新导入 ' + changes.size + ' 条修正记录');
    });
  return (
    <div className='stack'>
      <div className='actions flex-wrap'>
        <Button variant='outline' onClick={close}>
          返回记录
        </Button>
        {(['csv', 'xlsx'] as const).map((ext) => (
          <Button variant='outline' disabled={!issues.some((x) => !x.resolvedBy)} onClick={() => run(() => downloadFailures(issues, ext))}>
            导出失败明细 {ext.toUpperCase()}
          </Button>
        ))}
        <Button variant='outline' onClick={() => run(() => downloadFailures(issues, 'xlsx', 'audit'))}>
          导出完整审计 XLSX
        </Button>
      </div>
      <small>
        失败明细仅导出未解决的行，完整审计包含已修正记录。选择需要修正的行，修改后重新校验。分组和标签可用分号分隔。文件级错误请返回重新选择文件。
      </small>
      {issues.slice(start, start + 10).map((item, i) => {
        const index = start + i;
        const value = changes.get(index);
        const code = contactIssueCode(item);
        const update = (v?: ContactCorrection) => {
          const next = new Map(changes);
          if (v) next.set(index, v);
          else next.delete(index);
          edit(next);
        };
        return (
          <div className='border-b pb-2' key={index}>
            <p className='break-all'>
              {item.line ? '第 ' + item.line + ' 行 · ' : ''}
              {item.id} {item.reason}{' '}
              {item.source && (
                <small>
                  来源 {item.source.platform} · {item.source.botId}
                </small>
              )}{' '}
              {code === 'unsafe_id' && !item.resolvedBy && '请从原始数据重新填写文本 ID'}
            </p>
            {item.resolvedBy ? (
              <small>已修正</small>
            ) : code === 'source_mismatch' ? (
              <small>来源不匹配，请从原始名单重新导入</small>
            ) : (
              item.line > 0 && (
                <label>
                  <input
                    type='checkbox'
                    checked={!!value}
                    onChange={(e) => update(e.currentTarget.checked ? contactCorrectionDraft(issues, index) : undefined)}
                  />{' '}
                  修正第 {item.line} 行
                </label>
              )
            )}
            {value && (
              <div className='grid grid-cols-2 gap-2'>
                {(
                  [
                    ['id', 'ID'],
                    ['name', '名称'],
                    ['groups', '分组'],
                    ['tags', '标签'],
                    ['target', '目标类型']
                  ] as const
                ).map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <Input
                      aria-label={'第 ' + item.line + ' 行' + label}
                      value={value[key] || ''}
                      onInput={(e) => update({ ...value, [key]: e.currentTarget.value })}
                    />
                  </label>
                ))}
                <label className='col-span-2'>
                  备注
                  <textarea
                    aria-label={'第 ' + item.line + ' 行备注'}
                    className='w-full rounded-md border p-2'
                    value={value.note || ''}
                    onInput={(e) => update({ ...value, note: e.currentTarget.value })}
                  />
                </label>
              </div>
            )}
          </div>
        );
      })}
      {issues.length > 10 && (
        <div className='actions'>
          <Button disabled={!page} onClick={() => go(page - 1)}>
            上一页
          </Button>
          {page + 1}/{Math.ceil(issues.length / 10)}
          <Button disabled={start + 10 >= issues.length} onClick={() => go(page + 1)}>
            下一页
          </Button>
        </div>
      )}
      {changes.size > 0 && (
        <>
          <label>
            <input type='checkbox' checked={overwrite} onChange={(e) => replace(e.currentTarget.checked)} />{' '}
            优先使用修正后的非空值，保留手动设置
          </label>
          <Button onClick={apply}>校验并重新导入（{changes.size}）</Button>
        </>
      )}
    </div>
  );
}
