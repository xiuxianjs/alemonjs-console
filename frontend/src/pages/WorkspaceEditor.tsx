import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ChevronLeft } from 'lucide-preact';
import { SavingFields, useConsole } from './shared';
import { Button } from '@/components/ui/button';

// A non-modal editor occupies the detail pane. Native child dialogs still own Escape.
export function WorkspaceEditor({ title, close, children }: {
  title: string; close: () => void; children: ComponentChildren;
}) {
  const [view, setView] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  const { busy, feedback } = useConsole();
  const source = useRef(document.activeElement);
  const panel = document.querySelector<HTMLElement>('.shell > main');
  const position = useRef(panel?.scrollTop ?? 0);
  const viewport = useRef(window.scrollY);
  useLayoutEffect(() => {
    const element = ref.current!;
    panel?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    element.querySelector<HTMLElement>('header button')?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => {
        if (!source.current?.isConnected || panel?.querySelector('.workspace-editor')) return;
        panel?.scrollTo(0, position.current);
        window.scrollTo(0, viewport.current);
        if (source.current instanceof HTMLElement) source.current.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <dialog open ref={ref} data-view={view} className="workspace-editor" aria-label={title}
      onKeyDown={e => {
        if (e.key !== 'Escape' || busy || e.defaultPrevented || (e.target as Element).closest('dialog') !== ref.current) return;
        e.preventDefault();
        close();
      }}>
      <header>
        <Button variant="ghost" size="icon" aria-label="关闭" title="返回列表" disabled={busy} onClick={close}>
          <ChevronLeft size={18} />
        </Button>
        <h2>{title}</h2>
      </header>
      <div className="editor-views" role="group" aria-label="编辑区域">
        {['基础设置','回复气泡'].map((name,i)=><button type="button" key={name} aria-pressed={view===i} onClick={()=>setView(i)}>{name}</button>)}
      </div>
      <SavingFields>{children}</SavingFields>
      {feedback}
    </dialog>
  );
}
