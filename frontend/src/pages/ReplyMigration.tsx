import { DetailView } from '@/components/ui/detail-view';
import { useConfirm } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useConsole } from './shared';

export function ReplyMigration({ kind }: { kind: 'commands' | 'events' }) {
  const { state, busy, save } = useConsole();
  const confirm = useConfirm();
  const info = state.migration?.[kind];
  const pending = state.legacyPending?.[kind];
  const label = kind === 'commands' ? '自定义指令' : '事件响应';
  const file = kind === 'commands' ? 'rules.json' : 'event-replies.json';
  if (pending) {
    return (
      <Card className='stack p-4'>
        <h2>{label} · 历史气泡</h2>
        <p>历史规则尚未启用。点击后会校验并迁移本页全部配置，由运营插件按规则回复。旧文件保留，后续编辑只更新新存储。</p>
        {!info ? <p>请联系管理员执行迁移。</p> : (
          <div className='actions'>
            <Button disabled={busy} onClick={() => void save('reply-migrate', { kind })}>识别并迁移</Button>
          </div>
        )}
      </Card>
    );
  }
  const record = info?.record;
  if (!record) return null;
  async function remove() {
    if (!record || !(await confirm({
      title: '删除迁移时的旧副本？',
      description: '将永久删除 ' + file + ' 这个旧文件。插件中的规则和共用图片会保留。此操作无法撤销。',
      action: '确认删除旧副本',
      destructive: true
    }))) return;
    await save('reply-remove-legacy', { kind, id: record.id, confirm: true });
  }
  return (
    <DetailView title="迁移记录" label={<> 迁移记录 · {label} {record.count} 条 · {record.removed ? '旧副本已移除' : '旧副本已保留'} </>}>
      <div className='row mt-2'>
        <span>{new Date(record.time).toLocaleString()} · {file} · 已迁移</span>
        {!record.removed && <Button disabled={busy} variant='outline' onClick={remove}>删除旧副本</Button>}
      </div>
    </DetailView>
  );
}
