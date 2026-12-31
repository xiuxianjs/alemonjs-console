import { replyConflicts } from '../../../src/reply-conflicts';
import type { State } from '@/api/console';

export function ReplyWarnings({
  state,
  rules = state.rules,
  responses = state.responses,
  groups = state.groupReplies,
  commandsOnly = false
}: {
  state: State;
  rules?: State['rules'];
  responses?: State['responses'];
  groups?: State['groupReplies'];
  commandsOnly?: boolean;
}) {
  const warnings = replyConflicts(responses, rules, groups, commandsOnly);
  if (!warnings.length) return null;
  return (
    <aside role='status' className='rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm'>
      <strong>规则冲突提醒</strong>
      {warnings.map(text => (
        <p key={text}>{text}</p>
      ))}
    </aside>
  );
}
