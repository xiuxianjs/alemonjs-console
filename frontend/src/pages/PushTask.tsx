import { createContext } from 'preact';
import { useContext, useState, useEffect } from 'preact/hooks';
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
  initial?: TaskBody;
  save: (body: TaskBody) => Promise<void>;
  saving: boolean;
  saved?: TaskDraft;
  savedError: string;
} | null>(null);
export const useTask = () => useContext(TaskContext);
export function useTaskDrafts(enabled: boolean) {
  const { sessionId } = useConsole();
  const [rows, setRows] = useState<TaskDraft[]>([]);
  const [saved, setSaved] = useState<TaskDraft>();
  const [saving, setSaving] = useState(false);
  const [error, fail] = useState('');
  const call = (method: string, input: unknown) => admin<TaskDraft[]>(sessionId, 'push', '', { method, input });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    call('listPushDrafts', {})
      .then(items => {
        if (live) setRows(items);
      })
      .catch(e => {
        if (live) fail(String(e));
      });
    return () => {
      live = false;
    };
  }, [sessionId, enabled]);
  async function update(row?: TaskDraft, value?: TaskBody) {
    if (saving) return;
    fail('');
    setSaving(true);
    try {
      const id = row?.id ?? value!.content.requestId;
      const next = await call(value ? 'savePushDraft' : 'deletePushDraft', { id, revision: row?.revision ?? 0, value });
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
