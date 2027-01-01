import { useAccount } from './Client';
import { ChevronLeft } from 'lucide-preact';
import { createContext } from 'preact';
import { useContext, useState, useEffect, useRef } from 'preact/hooks';
import type { PushDraft } from './DirectMessage';
import type { DirectoryPreview } from '../../../src/features/contacts/push';
import { admin } from '@/api/console';
import { useConsole } from './shared';

export type TaskBody = {
  bot: string;
  kind: string;
  recipients: { id: string; name: string }[];
  audience?: DirectoryPreview;
  content: PushDraft;
};
export type TaskDraft = { id: string; updatedAt: number; revision: number; value: TaskBody };
export const TaskContext = createContext<{
  backToList: () => void;
  initial?: TaskBody;
  save: (body: TaskBody) => Promise<void>;
  saving: boolean;
  saved?: TaskDraft;
  savedError: string;
} | null>(null);
export const useTask = () => useContext(TaskContext);
export function TaskBack({ onBack }: { onBack: () => void }) {
  return <button type="button" className="task-back" aria-label="返回任务列表" onClick={onBack}>
    <ChevronLeft size={19} />
  </button>;
}
export function useTaskDrafts(enabled: boolean) {
  const {account} = useAccount();
  const { sessionId } = useConsole();
  const revision = useRef(0);
  const [loading, setLoading] = useState(enabled);
  const [rows, setRows] = useState<TaskDraft[]>([]);
  const [saved, setSaved] = useState<TaskDraft>();
  const [saving, setSaving] = useState(false);
  const [error, fail] = useState('');
  const call = (method: string, input: object) => admin<TaskDraft[]>(sessionId, 'push', '', { method, input: {...input, account} });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const initial = revision.current;
    call('listPushDrafts', {})
      .then(items => {
        if (live && initial === revision.current) setRows(items);
      })
      .catch(e => {
        if (live && initial === revision.current) fail(String(e));
      }).finally(() => { if (live) setLoading(false); });
    return () => {
      live = false;
    };
  }, [sessionId, enabled, account]);
  async function update(row?: TaskDraft, value?: TaskBody) {
    if (saving) return;
    fail('');
    setSaving(true);
    try {
      const id = row?.id ?? value!.content.requestId;
      const next = await call(value ? 'savePushDraft' : 'deletePushDraft', { id, revision: row?.revision ?? 0, value });
      revision.current++;
      setRows(next);
      if (value || saved?.id === id) setSaved(next.find(x => x.id === id));
    } catch (e) {
      fail(String(e));
    } finally {
      setSaving(false);
    }
  }
  return {
    rows,
    loading,
    saving,
    saved,
    error,
    choose: (row?: TaskDraft) => {
      setSaved(row);
      fail('');
    },
    save: (value: TaskBody) => update(saved, value),
    remove: (row: TaskDraft) => update(row)
  };
}
