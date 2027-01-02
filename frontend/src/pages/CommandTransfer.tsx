import { useInlineImages } from './InlineImage';
import { Allowed } from './shared';
import { useId, useState } from 'preact/hooks';
import { Download, Upload } from 'lucide-preact';
import { admin, type Rule } from '@/api/console';
import { Alert } from '@/components/ui/alert';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Dialog, useConsole } from './shared';

type Entry = Pick<Rule, 'trigger' | 'aliases' | 'enabled'> & {
  scope: 'all' | 'channel' | 'private';
  status: 'add' | 'replace' | 'skip';
  reason: string;
};
type Preview = { bundle: unknown; entries: Entry[]; revision: string };
export function CommandTransfer({ visible, imported }: { visible: Rule[]; imported: () => void }) {
  const { state, busy } = useConsole();
  const [mode, open] = useState<'import' | 'export'>();
  return (
    <>
      <Allowed action='rules rules-import'>
        <Button variant="ghost" disabled={busy} onClick={() => open('import')}>
          <Upload />
          导入
        </Button>
      </Allowed>
      <Allowed action='rules-export'>
        <Button disabled={busy || !state.rules.length} onClick={() => open('export')}>
          <Download />
          导出
        </Button>
      </Allowed>
      {mode && <TransferDialog exporting={mode === 'export'} visible={visible} imported={imported} close={() => open(undefined)} />}
    </>
  );
}

type Row = Pick<Rule, 'trigger' | 'aliases' | 'enabled'>;
type EventEntry = { event: string; enabled: boolean; forward: boolean; bubbles: number; status: 'add' | 'replace' };
function eventDetails(enabled: boolean, forward: boolean, bubbles: number) {
  return [bubbles + ' 个气泡', forward ? '继续传递' : enabled && !bubbles ? '静默拦截' : '阻止传递'].join(' · ');
}
export function EventTransfer({ visible, imported }: { visible: string[]; imported: () => void }) {
  const { state, busy } = useConsole();
  const [mode, open] = useState<'import' | 'export'>();
  const rows = state.responses.map((r) => ({
    trigger: r.event,
    enabled: r.enabled,
    aliases: [state.eventNames[r.event], eventDetails(r.enabled, r.forward, r.blocks.filter((b, i) => !i || b.newBubble).length)]
  }));
  return (
    <>
      <Allowed action='event-reply events-import'>
        <Button variant="ghost" disabled={busy} onClick={() => open('import')}>
          <Upload />
          导入
        </Button>
      </Allowed>
      <Allowed action='events-export'>
        <Button variant="ghost" disabled={busy || !rows.length} onClick={() => open('export')}>
          <Download />
          导出
        </Button>
      </Allowed>
      {mode && (
        <TransferDialog
          events={rows}
          exporting={mode === 'export'}
          visible={rows.filter((r) => visible.includes(r.trigger))}
          imported={imported}
          close={() => open(undefined)}
        />
      )}
    </>
  );
}

function TransferDialog({
  exporting,
  visible,
  imported,
  close,
  events
}: {
  exporting: boolean;
  visible: Row[];
  imported: () => void;
  close: () => void;
  events?: Row[];
}) {
  const { state, save, sessionId, busy } = useConsole();
  const normalize=useInlineImages();
  const rows = events ?? state.rules;
  const ask = useConfirm();
  const [chosen, select] = useState(() => new Set(visible.map((r) => r.trigger)));
  const fileHint = useId();
  const [preview, show] = useState<Preview>();
  const [replace, overwrite] = useState(false);
  const [error, fail] = useState('');
  const [waiting, wait] = useState(false);
  const entries = preview?.entries ?? [];
  const adds = entries.filter((e) => e.status === 'add').length;
  const conflicts = entries.filter((e) => e.status === 'replace').length;
  const count = adds + (replace ? conflicts : 0);
  const stale = preview && preview.revision !== state.revision;
  async function run(task: () => Promise<void>, onFailure?: () => void) {
    wait(true);
    fail('');
    try {
      await task();
    } catch (e) {
      onFailure?.();
      fail(e instanceof Error ? e.message : '操作失败');
    } finally {
      wait(false);
    }
  }
  function read(field: HTMLInputElement) {
    const file = field.files?.[0];
    show(undefined);
    overwrite(false);
    if (!file) return;
    void run(async () => {
      if (file.size > 32 * 1024 * 1024) throw Error('文件超过 32 MiB，请分批导入');
      let bundle: unknown;
      try {
        bundle = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
      } catch {
        throw Error('无法读取文件，请选择有效的 JSON 文件');
      }
      await normalize(bundle);
      const revision = state.revision;
      const entries: Entry[] = events
        ? (await admin<EventEntry[]>(sessionId, 'events-preview', revision, { bundle })).map((r) => ({
            trigger: r.event,
            enabled: r.enabled,
            scope: 'all',
            status: r.status,
            aliases: [state.eventNames[r.event]],
            reason: eventDetails(r.enabled, r.forward, r.bubbles)
          }))
        : await admin<Entry[]>(sessionId, 'rules-preview', revision, { bundle });
      show({ entries, bundle, revision });
    }, () => { field.value = ''; });
  }
  async function download() {
    const bundle = await admin<unknown>(
      sessionId,
      events ? 'events-export' : 'rules-export',
      state.revision,
      events ? { events: [...chosen] } : { triggers: [...chosen] }
    );
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(bundle)], { type: 'application/json' }));
    link.download = (events ? 'alemon-events-' : 'alemon-commands-') + new Date().toISOString().slice(0, 10) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    close();
  }
  async function apply() {
    if (!preview || !count || stale) return;
    if (
      replace &&
      !(await ask({
        title: events ? '覆盖同名事件响应' : '覆盖同名指令',
        description: events
          ? '将替换 ' + conflicts + ' 条已有响应的气泡、启用状态和传递设置，启用的响应立即生效。'
          : '将替换 ' + conflicts + ' 条指令的回复、别名、启用状态和权限。其他指令保持不变。',
        action: '确认覆盖',
        destructive: true
      }))
    )
      return;
    if (await save(events ? 'events-import' : 'rules-import', { bundle: preview.bundle, replace })) {
      imported();
      close();
    }
  }
  return (
    <Dialog
      title={(exporting ? '导出' : '导入') + (events ? '事件响应' : '自定义指令')}
      close={() => {
        if (!waiting) close();
      }}
    >
      <fieldset disabled={waiting || busy} className='stack min-w-0'>
        {exporting ? (
          <>
            {events ? (
              <p>导出已配置的事件，包含所有气泡、引用的本地图片、启用状态和传递设置。外部图片保留链接。</p>
            ) : (
              <p>JSON 文件包含选中指令的回复、别名、会话范围、权限名单和引用的本地图片。请妥善保管。</p>
            )}
            <div className='row'>
              <label className='inline-flex items-center gap-2'>
                <Checkbox
                  checked={chosen.size === rows.length}
                  onInput={(e) => select(new Set(e.currentTarget.checked ? rows.map((r) => r.trigger) : []))}
                />
                全选 · {rows.length}
              </label>
              {visible.length !== rows.length && (
                <Button size='sm' onClick={() => select(new Set(visible.map((r) => r.trigger)))}>
                  仅选筛选结果 · {visible.length}
                </Button>
              )}
            </div>
            <div className='max-h-[42dvh] overflow-y-auto'>
              {rows.map((r) => (
                <label key={r.trigger} className='flex cursor-pointer items-center gap-3 border-b border-solid border-border py-3'>
                  <Checkbox
                    aria-label={'导出 ' + r.trigger}
                    checked={chosen.has(r.trigger)}
                    onInput={(e) => {
                      const next = new Set(chosen);
                      if (e.currentTarget.checked) next.add(r.trigger);
                      else next.delete(r.trigger);
                      select(next);
                    }}
                  />
                  <span className='min-w-0 flex-1 break-all'>
                    {r.trigger}
                    {!!r.aliases.length && <small className='block'>{r.aliases.join(' · ')}</small>}
                  </span>
                  <small>{r.enabled ? '启用' : '停用'}</small>
                </label>
              ))}
            </div>
          </>
        ) : (
          <>
            <label>
              {events ? '事件响应文件' : '指令文件'}
              <Input type='file' accept='.json,application/json' aria-describedby={fileHint} onChange={(e) => read(e.currentTarget)} />
            </label>
            <small id={fileHint}>选择控制台导出的 JSON 文件，最多 32 MiB。Base64 图片会在预览时入库。只导入可信来源，启用的{events ? '事件响应' : '指令'}会立即生效。</small>
            {preview && (
              <>
                <div className='row' role='status'>
                  新增 {adds} · 覆盖 {replace ? conflicts : 0} · 跳过 {entries.length - count}
                </div>
                {!!conflicts && (
                  <label className='inline-flex items-center gap-2'>
                    <Checkbox checked={replace} onInput={(e) => overwrite(e.currentTarget.checked)} />
                    {events ? '覆盖同名事件响应' : '覆盖同名指令'} · {conflicts}
                  </label>
                )}
                <div className='max-h-[40dvh] overflow-y-auto'>
                  {entries.map((entry) => (
                    <div key={entry.trigger} className='flex items-center gap-2 border-b border-solid border-border py-3'>
                      <div className='min-w-0 flex-1 break-all'>
                        <b>{entry.trigger}</b>{' '}
                        <small>
                          {entry.enabled ? '启用' : '停用'}
                          {!events && ' · '}
                          {events ? '' : entry.scope === 'channel' ? '仅群聊' : entry.scope === 'private' ? '仅私聊' : '群聊和私聊'}
                        </small>
                        {!!entry.aliases.length && <small className='block'>{entry.aliases.join(' · ')}</small>}
                        {entry.reason && <small className='block'>{entry.reason}</small>}
                      </div>
                      <Badge variant={entry.status === 'add' ? 'success' : 'outline'}>
                        {entry.status === 'add' ? '新增' : entry.status === 'replace' && replace ? '覆盖' : '跳过'}
                      </Badge>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        {(error || stale) && (
          <Alert variant='warning' role='alert'>
            {error || '数据已更新，请重新选择文件。'}
          </Alert>
        )}
        <div className='actions'>
          <Button onClick={close}>取消</Button>
          <Button variant='default' disabled={exporting ? !chosen.size : !count || stale} onClick={() => run(exporting ? download : apply)}>
            {waiting ? '处理中…' : exporting ? '导出所选 · ' + chosen.size : '确认导入 · ' + count}
          </Button>
        </div>
      </fieldset>
    </Dialog>
  );
}
