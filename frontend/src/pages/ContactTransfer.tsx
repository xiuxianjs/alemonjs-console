import { DialogContent } from '@/components/ui/dialog';
import { DetailView } from '@/components/ui/detail-view';
import { useState } from 'preact/hooks';
import { admin } from '@/api/console';
import {
  columns,
  qqExportKind,
  readContactTable,
  inspectContactTable,
  createMappingPreset,
  applyMappingPreset,
  type ContactIssue,
  writeContactTable,
  type TableReadOptions,
  type ContactMapping,
  type ContactTable,
  type TableWriteOptions
} from '../../../src/features/contacts/sheets';
import ContactImportJobs from './ContactImportJobs';
import ContactImportHistory, { downloadFailures } from './ContactImportHistory';
import type { ContactTemplates, ContactTemplate } from '../../../src/features/contacts/migrations';
import { NativeSelect } from '@/components/ui/native-select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Dialog, useConsole } from './shared';
import type { ContactInspection, ContactBundle, ContactTransferPreview } from '../../../src/features/contacts/transfer';
import type { ListScope } from '../../../src/features/contacts/audience';

export default function ContactTransfer({ scope, busy, saved }: { scope: ListScope; busy: boolean; saved: (message: string) => void }) {
  const { sessionId, can } = useConsole();
  const ask = useConfirm();
  const [open, toggle] = useState(false),
    [pending, lock] = useState(false),
    [error, fail] = useState('');
  const [bundle, set] = useState<ContactBundle>(),
    [preview, show] = useState<ContactTransferPreview>(),
    [overwrite, replace] = useState(false);
  const [skipInvalid, skip] = useState(false),
    [background, queue] = useState(false),
    [jobs, showJobs] = useState(false),
    [rawJson, json] = useState<File>();
  const [rows, stage] = useState<{ lines?: number[]; rowIssues?: ContactIssue[]; requestId?: string }>({});
  const excluded = new Set(preview?.skippedIndexes);
  const [focus, selectRecord] = useState<string>();
  const [history, browse] = useState(false),
    [templates, refresh] = useState<ContactTemplates>({ revision: 0, items: [] }),
    [selected, select] = useState(''),
    [title, nameTemplate] = useState(''),
    [issues, report] = useState<ContactIssue[]>([]),
    [filename, nameFile] = useState('');
  const preset = templates.items.find((x) => x.id === selected);
  const [format, choose] = useState<'json' | 'xlsx' | 'csv'>('json');
  const [columnsDraft, editColumns] = useState<TableWriteOptions['headers']>();
  const [headers, rename] = useState<TableWriteOptions['headers']>({});
  const [file, pick] = useState<File>(),
    [options, configure] = useState<TableReadOptions>({ format: 'csv' });
  const [table, display] = useState<ContactTable>(),
    [mapping, map] = useState<ContactMapping>({}),
    [separator, split] = useState('');
  const fields = Object.keys(columns) as (keyof typeof columns)[];
  function invalidate() {
    stage({});
    report([]);
    show(undefined);
    set(undefined);
    fail('');
  }
  function clearTable() {
    json(undefined);
    pick(undefined);
    display(undefined);
    split('');
    map({});
    invalidate();
  }
  const exporting = can('contacts.export'),
    importing = can('contacts.import') && can('push.manageLists');
  if (!can('view.' + scope.kind) || (!exporting && !importing)) return null;
  const qqKind = table && qqExportKind(table.headers);
  const label = scope.kind === 'friends' ? '好友' : '群聊';
  const call = <T,>(method: string, extra: object = {}) => admin<T>(sessionId, 'push', '', { method, input: { ...scope, ...extra } });
  const close = () => {
    toggle(false);
    showJobs(false);
    skip(false);
    queue(false);
    browse(false);
    select('');
    nameTemplate('');
    nameFile('');
    clearTable();
    fail('');
    set(undefined);
    show(undefined);
    replace(false);
  };
  async function run(action: () => Promise<void>) {
    if (pending) return;
    lock(true);
    fail('');
    try {
      await action();
    } catch (e) {
      fail(e instanceof SyntaxError ? '文件不是有效的 JSON' : String(e));
    } finally {
      lock(false);
    }
  }
  function start() {
    toggle(true);
    if (importing) void run(async () => refresh(await call<ContactTemplates>('listContactTemplates')));
  }
  function meta() {
    return { fileName: filename, format: file ? options.format : 'json', templateName: file ? preset?.name : undefined };
  }
  async function record(errors: ContactIssue[], info: object = meta()) {
    report(errors);
    await call('reportContactFailures', { ...info, issues: errors });
    fail('校验失败，未写入名单。共 ' + errors.length + ' 条错误');
  }
  function selectTemplate(id: string) {
    const item = templates.items.find((x) => x.id === id);
    select(id);
    nameTemplate(item?.name || '');
    invalidate();
    split(item?.separator || '');
    if (file) void run(() => read(file, item ? { ...item.options, format: options.format } : { format: options.format }, item));
  }
  function saveTemplate(remove = false) {
    return run(async () => {
      if (
        remove &&
        !(await ask({
          title: '删除映射模板',
          description: '删除「' + preset?.name + '」不会影响已导入的名单。',
          action: '确认删除',
          destructive: true
        }))
      )
        return;
      const change = remove
        ? { action: 'delete', id: selected, confirm: true }
        : {
            action: 'save',
            id: preset?.name === title.trim() ? selected : undefined,
            name: title.trim(),
            preset: createMappingPreset(table!, options, mapping, separator)
          };
      const updated = await call<ContactTemplates>('changeContactTemplate', { ...change, revision: templates.revision });
      refresh(updated);
      select(remove ? '' : updated.items.find((x) => x.name === title.trim())!.id);
      nameTemplate(remove ? '' : title.trim());
    });
  }
  function download() {
    return run(async () => {
      const data = await call<ContactBundle>('exportContactBundle');
      const link = document.createElement('a');
      const blob =
        format === 'json'
          ? new Blob([JSON.stringify(data)], { type: 'application/json' })
          : new Blob([new Uint8Array(await writeContactTable(data, { format, headers }))], {
              type: format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv;charset=utf-8'
            });
      link.href = URL.createObjectURL(blob);
      link.download = ['alemon', scope.platform, scope.botId, scope.kind, new Date().toISOString().slice(0, 10)].join('-') + '.' + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
  }
  async function read(file: File, config: TableReadOptions, template?: ContactTemplate) {
    invalidate();
    display(undefined);
    pick(file);
    configure(config);
    if (file.size > 16 * 1024 * 1024) throw Error('文件不能超过 16 MiB');
    const data = await readContactTable(new Uint8Array(await file.arrayBuffer()), config);
    display(data);
    map(data.mapping);
    if (template) {
      map({ id: null, name: null, note: null, groups: null, tags: null, target: null });
      map(applyMappingPreset(data, template));
    }
  }
  async function review(
    data: ContactBundle,
    settings: { lines?: number[]; rowIssues?: ContactIssue[] } = {},
    allow = skipInvalid,
    overwriteValue = overwrite
  ) {
    const result = await call<ContactInspection>('inspectContactImport', {
      bundle: data,
      overwrite: overwriteValue,
      skipInvalid: allow,
      ...settings
    });
    if (!result.preview) return record(result.issues);
    stage({ ...settings, requestId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-') });
    set(data);
    show(result.preview);
    report(result.issues);
    queue(data.contacts.length >= 1000);
  }
  function inspect(file: File, allow = skipInvalid) {
    return run(async () => {
      clearTable();
      nameFile(file.name);
      const ext = file.name.split('.').pop()?.toLowerCase();
      try {
        if (!file.size) throw Error('文件为空，请重新选择名单。');
        if (file.size > 16 * 1024 * 1024) throw Error('文件不能超过 16 MiB');
        if (ext === 'csv' || ext === 'xlsx' || ext === 'xls') {
          split(preset?.separator || '');
          return await read(file, { ...preset?.options, format: ext }, preset);
        }
        const data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
        json(file);
        const result = await call<ContactInspection>('inspectContactImport', { bundle: data, overwrite, skipInvalid: allow });
        if (!result.preview) return record(result.issues, { fileName: file.name, format: 'json' });
        stage({ requestId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-') });
        set(data);
        show(result.preview);
        report(result.issues);
        queue(data.contacts.length >= 1000);
      } catch (e) {
        await record([{ line: 0, id: '', reason: e instanceof SyntaxError ? '文件格式无效' : String(e).slice(0, 512) }], {
          fileName: file.name,
          format: ext,
          templateName: preset?.name
        });
      }
    });
  }
  function commit() {
    return run(async () => {
      if (!preview || !bundle) return;
      if (
        !(await ask({
          title: '确认导入' + label + '名单',
          description:
            '目标 ' +
            scope.platform +
            ' · ' +
            scope.botId +
            '。新增 ' +
            preview.added +
            '，已有 ' +
            preview.existing +
            '。' +
            (overwrite ? '采用文件非空值，手动设置保留。' : '保留已有名称和备注。') +
            '跳过 ' +
            preview.failed +
            ' 条。' +
            (background ? '已预留 5 秒取消时间，之后后台执行。' : '') +
            '导入后将参与后续推送。',
          action: '确认导入'
        }))
      )
        return;
      await call(background ? 'createContactImportJob' : 'importContactBundle', {
        ...meta(),
        ...rows,
        bundle,
        overwrite,
        skipInvalid,
        confirm: true,
        digest: preview.digest
      });
      if (background) {
        clearTable();
        showJobs(true);
        return;
      }
      close();
      saved('已导入' + label + '名单 · 新增 ' + preview.added + ' · 合并 ' + preview.existing + ' · 跳过 ' + preview.failed);
    });
  }
  return (
    <>
      <Button disabled={busy} variant='outline' onClick={start}>
        名单导入导出
      </Button>
      {open && (
        <Dialog
          title={label + '名单导入导出'}
          close={() => {
            if (!pending) close();
          }}
        >
          <fieldset className='stack min-w-0' disabled={pending}>
            <strong>
              {scope.platform} · {scope.botId} · {label}
            </strong>
            {importing && (
              <div className='actions flex-wrap'>
                <Button
                  variant='outline'
                  onClick={() => {
                    fail('');
                    browse(false);
                    showJobs(!jobs);
                  }}
                >
                  {jobs ? '返回导入导出' : '后台任务'}
                </Button>
                <Button
                  variant='outline'
                  onClick={() => {
                    fail('');
                    showJobs(false);
                    selectRecord(undefined);
                    browse(!history);
                  }}
                >
                  {history ? '返回导入导出' : '导入记录'}
                </Button>
              </div>
            )}
            {jobs ? (
              <ContactImportJobs
                call={call}
                saved={saved}
                history={(id) => {
                  selectRecord(id);
                  showJobs(false);
                  browse(true);
                }}
              />
            ) : history ? (
              <ContactImportHistory
                focus={focus}
                call={call}
                run={run}
                saved={(message) => {
                  close();
                  saved(message);
                }}
              />
            ) : (
              <>
                {exporting && (
                  <>
                    <p>导出完整本地名单，包含名称、备注、分组和标签，不受搜索和分页影响。请妥善保存文件。</p>
                    <div className='actions flex-wrap'>
                      <NativeSelect aria-label='导出格式' value={format} onChange={(e) => choose(e.currentTarget.value as typeof format)}>
                        <option value='json'>JSON</option>
                        <option value='xlsx'>Excel (.xlsx)</option>
                        <option value='csv'>CSV</option>
                      </NativeSelect>
                      <Button variant='outline' onClick={download}>
                        导出{label}名单
                      </Button>
                    </div>
                    {format !== 'json' && (
                      <>
                        <Button aria-haspopup="dialog" onClick={()=>editColumns({...headers})}>自定义导出表头</Button>
                        {columnsDraft && <DialogContent title="自定义导出表头" close={()=>editColumns(undefined)}>
                        <div className='grid grid-cols-2 gap-2'>
                          {fields.map((k) => (
                            <label key={k}>
                              {columns[k]}
                              <Input
                                placeholder={columns[k]}
                                value={columnsDraft[k] || ''}
                                onInput={(e) => editColumns({ ...columnsDraft, [k]: e.currentTarget.value })}
                              />
                            </label>
                          ))}
                        </div>
                        <Button variant="default" onClick={()=>{rename(columnsDraft);editColumns(undefined)}}>应用表头</Button>
                        </DialogContent>}
                      </>
                    )}
                  </>
                )}
                {importing && (
                  <>
                    <div className='border-t pt-3'>
                      <strong>导入 Excel、CSV 或 JSON 名单</strong>
                      <p>支持 QQ 导出的好友 CSV（openid）和群 CSV（group_openid）。请确认文件来自左上角所选机器人。</p>
                      <p>同一 ID 合并，同名分组和标签分别合并成员。不会清空其他记录，也不会发送消息。</p>
                    </div>
                    <label>
                      <input
                        type='checkbox'
                        checked={overwrite}
                        onChange={(e) => {
                          const value = e.currentTarget.checked;
                          replace(value);
                          show(undefined);
                          if (bundle) void run(() => review(bundle, rows, skipInvalid, value));
                        }}
                      />{' '}
                      优先使用文件中的非空名称和备注，保留手动设置
                    </label>
                    <label>
                      <input
                        type='checkbox'
                        checked={skipInvalid}
                        onChange={(e) => {
                          const value = e.currentTarget.checked;
                          skip(value);
                          invalidate();
                          if (rawJson) void inspect(rawJson, value);
                        }}
                      />{' '}
                      跳过错误行，只导入校验通过的数据
                    </label>
                    <small>默认整批校验。失败明细保留已映射的字段，修正后可作为新文件导入。</small>
                    <label>
                      映射模板
                      <NativeSelect
                        className='w-full'
                        aria-label='映射模板'
                        value={selected}
                        onChange={(e) => selectTemplate(e.currentTarget.value)}
                      >
                        <option value=''>自动识别列名</option>
                        {templates.items.map((x) => (
                          <option value={x.id}>{x.name}</option>
                        ))}
                      </NativeSelect>
                    </label>
                    {preset && (
                      <div className='actions'>
                        <small>
                          {preset.options.format.toUpperCase()} · 表头第 {preset.options.headerRow} 行
                        </small>
                        <Button variant='outline' onClick={() => saveTemplate(true)}>
                          删除模板
                        </Button>
                      </div>
                    )}
                    <input
                      aria-label='选择名单文件'
                      aria-description='JSON、CSV、XLSX 或 XLS，最多 16 MiB。选择新文件会清除上次预览。'
                      type='file'
                      accept='.json,.csv,.xlsx,.xls'
                      className='w-full'
                      onChange={(e) => {
                        const file = e.currentTarget.files?.[0];
                        e.currentTarget.value = '';
                        if (file) void inspect(file);
                      }}
                    />
                    <small>JSON、CSV、XLSX 或 XLS，最多 16 MiB。重新选文件会清除上次预览。</small>
                    {filename && <strong className='break-all'>当前文件 · {filename}</strong>}
                    {file && (
                      <div className='stack min-w-0'>
                        <div className='grid grid-cols-2 gap-2'>
                          <label>
                            表头行
                            <Input
                              type='number'
                              min={1}
                              max={1000}
                              value={options.headerRow ?? 1}
                              onInput={(e) => {
                                configure({ ...options, headerRow: Number(e.currentTarget.value) });
                                invalidate();
                                display(undefined);
                              }}
                            />
                          </label>
                          {options.format === 'csv' ? (
                            <>
                              <label>
                                编码
                                <NativeSelect
                                  className='w-full'
                                  value={options.encoding || 'utf-8'}
                                  onChange={(e) => {
                                    const encoding = e.currentTarget.value as TableReadOptions['encoding'];
                                    void run(() => read(file, { ...options, encoding }));
                                  }}
                                >
                                  <option value='utf-8'>UTF-8</option>
                                  <option value='gb18030'>GBK / GB18030</option>
                                </NativeSelect>
                              </label>
                              <label>
                                CSV 分隔符
                                <NativeSelect
                                  className='w-full'
                                  value={options.delimiter || ''}
                                  onChange={(e) => {
                                    const delimiter = (e.currentTarget.value || undefined) as TableReadOptions['delimiter'];
                                    void run(() => read(file, { ...options, delimiter }));
                                  }}
                                >
                                  <option value=''>自动检测</option>
                                  <option value=','>逗号</option>
                                  <option value=';'>分号</option>
                                  <option value={'\t'}>制表符</option>
                                  <option value='|'>竖线</option>
                                </NativeSelect>
                              </label>
                            </>
                          ) : (
                            table && (
                              <label>
                                工作表
                                <NativeSelect
                                  className='w-full'
                                  value={table.sheet}
                                  onChange={(e) => {
                                    const sheet = e.currentTarget.value;
                                    void run(() => read(file, { ...options, sheet }));
                                  }}
                                >
                                  {table.sheets.map((s) => (
                                    <option value={s}>{s}</option>
                                  ))}
                                </NativeSelect>
                              </label>
                            )
                          )}
                        </div>
                        <div>
                          <Button variant='outline' onClick={() => run(() => read(file, options, preset))}>
                            重新读取表头
                          </Button>
                        </div>
                        {table && (
                          <>
                            <strong>字段映射 · {table.rows.length} 行</strong>
                            {qqKind && (
                              <p role='status'>
                                已识别 QQ {qqKind === 'friends' ? '好友' : '群'}名单。
                                {qqKind !== scope.kind
                                  ? qqKind === 'friends'
                                    ? '请切换到好友列表导入。'
                                    : '请切换到群列表导入。'
                                  : '默认只读取主 ID，未提供名称时用 ID 显示。'}
                              </p>
                            )}
                            <small>请选择 ID 列，其他列可忽略。每列仅可映射一次。长 ID 请在源表中存为文本。</small>
                            <div className='grid grid-cols-2 gap-2'>
                              {fields.map((k) => (
                                <label key={k}>
                                  {columns[k]}
                                  {k === 'id' ? ' *' : ''}
                                  <NativeSelect
                                    aria-label={columns[k] + ' 列'}
                                    className='w-full'
                                    value={mapping[k] ?? ''}
                                    onChange={(e) => {
                                      invalidate();
                                      map({ ...mapping, [k]: e.currentTarget.value === '' ? null : Number(e.currentTarget.value) });
                                    }}
                                  >
                                    <option value=''>{k === 'id' ? '请选择' : '忽略'}</option>
                                    {table.headers.map((h, i) => (
                                      <option value={String(i)}>
                                        {i + 1} · {h || '无标题'}
                                      </option>
                                    ))}
                                  </NativeSelect>
                                  {mapping[k] != null && <small className='block truncate'>{table.rows[0]?.[Number(mapping[k])]}</small>}
                                </label>
                              ))}
                            </div>
                            <label>
                              分组与标签分隔符
                              <Input
                                placeholder='自动识别逗号、分号、竖线、换行等'
                                value={separator}
                                onInput={(e) => {
                                  invalidate();
                                  split(e.currentTarget.value);
                                }}
                              />
                            </label>
                            <div className='actions flex-wrap'>
                              <Input
                                aria-label='模板名称'
                                maxLength={64}
                                placeholder='模板名称'
                                value={title}
                                onInput={(e) => nameTemplate(e.currentTarget.value)}
                              />
                              <Button variant='outline' disabled={!title.trim() || mapping.id == null} onClick={() => saveTemplate()}>
                                {preset?.name === title.trim() ? '更新模板' : '保存模板'}
                              </Button>
                            </div>
                            <Button
                              disabled={mapping.id == null || (!!qqKind && qqKind !== scope.kind)}
                              onClick={() =>
                                run(async () => {
                                  invalidate();
                                  const {
                                    bundle: data,
                                    issues: errors,
                                    lines
                                  } = inspectContactTable(table, {
                                    mapping,
                                    skipInvalid,
                                    kind: scope.kind,
                                    separator,
                                    source: { platform: scope.platform, botId: '外部表格' }
                                  });
                                  if (!data) return record(errors);
                                  await review(data, { lines, rowIssues: errors });
                                })
                              }
                            >
                              预览映射结果
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                    {preview && bundle && (
                      <>
                        <p className='break-all'>
                          来源 {bundle.source.platform} · {bundle.source.botId}　{bundle.contacts.length} 条 · 分组{' '}
                          {bundle.lists.filter((x) => x.type === 'group').length} · 标签{' '}
                          {bundle.lists.filter((x) => x.type === 'tag').length}
                        </p>
                        {(bundle.source.platform !== scope.platform || bundle.source.botId !== scope.botId) && (
                          <p role='alert'>来源与目标账号不同，请确认 ID 在目标账号下仍然有效。</p>
                        )}
                        <strong>
                          新增 {preview.added} · 已有 {preview.existing} · 名称或备注不同 {preview.conflicts}
                        </strong>
                        <small>
                          新建分组和标签 {preview.created} · 新增关联 {preview.links} · 暂未匹配 {preview.dormant}
                        </small>
                        <DetailView title="查看前 20 条">
                          {bundle.contacts
                            .filter((_, i) => !excluded.has(i))
                            .slice(0, 20)
                            .map((x) => (
                              <p key={x.id} className='break-all'>
                                {x.id} · {x.name} · {x.note}
                              </p>
                            ))}
                        </DetailView>
                        {preview.protectedFields > 0 && (
                          <p>保留 {preview.protectedFields} 个手动设置的字段。如需更改，请在名单中打开「本地资料」。</p>
                        )}
                        {!!preview.conflictSamples?.length && (
                          <DetailView title="查看字段冲突与处理结果" label={<> 查看字段冲突与处理结果（前 20 项） </>}>
                            {preview.conflictSamples.map((x) => (
                              <p className='break-all' key={x.id + x.field}>
                                {x.id} · {x.field === 'name' ? '名称' : '备注'} ·{' '}
                                {x.decision === 'file' ? '采用文件' : x.decision === 'manual' ? '保留手动设置' : '保留现值'}
                                <br />
                                当前值 {x.current || '空'}　文件值 {x.incoming || '空'}
                              </p>
                            ))}
                          </DetailView>
                        )}
                        <p>
                          文件新增的联系人会保留在本地。已有平台联系人只保存采用的字段，分组和标签合并保留。未匹配的关联会在对应 ID
                          出现后生效。
                        </p>
                        <strong>
                          可导入 {preview.added + preview.existing} 条 · 跳过 {preview.failed} 条
                        </strong>
                        <label>
                          <input type='checkbox' checked={background} onChange={(e) => queue(e.currentTarget.checked)} /> 后台执行（1000
                          条起默认开启）
                        </label>
                        <Button onClick={commit}>{background ? '提交后台导入' : '导入' + label + '名单'}</Button>
                      </>
                    )}
                  </>
                )}
                {issues.length > 0 && (
                  <div>
                    {issues.slice(0, 5).map((x) => (
                      <p className='break-all'>
                        {x.id} {x.reason}
                      </p>
                    ))}
                    <Button variant='outline' onClick={() => run(() => downloadFailures(issues, 'csv'))}>
                      导出失败明细 CSV
                    </Button>
                  </div>
                )}
              </>
            )}
            {pending && <small>处理中…</small>}
            {error && <p role='alert'>{error}</p>}
          </fieldset>
        </Dialog>
      )}
    </>
  );
}
