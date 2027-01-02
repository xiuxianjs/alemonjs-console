import { ButtonRowPreview } from '../ButtonRowPreview';
import type { Message } from './ChatShell';

export function MessageBody({event, keyword = ''}: {event: Message; keyword?: string}) {
  const pos = keyword ? event.text.toLowerCase().indexOf(keyword.toLowerCase()) : -1;
  const parts = [];
  let start = 0;
  function segment(end: number) {
    const value = event.text.slice(start, end);
    if (pos < start || pos >= end) return value;
    return <>{event.text.slice(start,pos)}<mark>{event.text.slice(pos,Math.min(pos+keyword.length,end))}</mark>{event.text.slice(pos+keyword.length,end)}</>;
  }
  if (!event.recalled) {
    for (const {offset, rows} of event.buttonGroups ?? []) {
      parts.push(segment(offset));
      for (const labels of rows) parts.push(<ButtonRowPreview labels={labels}/>);
      start = offset + '[按钮]'.length;
    }
  }
  parts.push(segment(event.text.length));
  return parts;
}
