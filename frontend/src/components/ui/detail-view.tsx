import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { ChevronRight } from 'lucide-preact';
import { Button } from './button';
import { DialogContent } from './dialog';

// The trigger stays in the row. Only the selected record mounts its detail content.
export function DetailView({ title, label, children, className, onOpenChange }: {
  title: string;
  label?: ComponentChildren;
  children: ComponentChildren;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}) {
  const [opened, set] = useState(false);
  function toggle(next: boolean) {
    set(next);
    onOpenChange?.(next);
  }
  return <>
    <Button type="button" variant="ghost" size="sm" className={'detail-trigger ' + (className ?? '')}
      aria-haspopup="dialog" onClick={() => toggle(true)}>
      <span>{label ?? title}</span><ChevronRight size={15} aria-hidden="true"/>
    </Button>
    {opened && <DialogContent title={title} close={() => toggle(false)}>
      <div className="detail-body">{children}</div>
    </DialogContent>}
  </>;
}
