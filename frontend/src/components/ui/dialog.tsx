import type { ComponentChildren, ComponentProps } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { X } from 'lucide-preact';
import { Button } from './button';

type DialogSurfaceProps = Omit<ComponentProps<'dialog'>, 'onCancel' | 'open' | 'ref'> & { close: () => void };
export function DialogSurface({ close, ...props }: DialogSurfaceProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      {...props}
      ref={ref}
      onKeyDown={event => {
        props.onKeyDown?.(event);
        if (event.defaultPrevented || event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return;
        const dialog = event.currentTarget;
        if ((event.target as Element).closest('dialog') !== dialog) return;
        const stops = Array.from(dialog.querySelectorAll<HTMLElement>(
          'button, input, select, textarea, a[href], summary, [tabindex], [contenteditable=true]'
        )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') &&
          el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
        const first = stops[0];
        const last = stops[stops.length - 1];
        if (!first || document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
      onCancel={e => {
        e.preventDefault();
        close();
      }}
    />
  );
}
export function DialogContent({ title, close, children, locked = false }: { locked?: boolean; title: string; close: () => void; children: ComponentChildren }) {
  return (
    <DialogSurface
      className='dialog border border-solid border-border rounded-xl bg-card text-card-foreground shadow-lg'
      aria-label={title}
      close={() => !locked && close()}
    >
      <div className='row'>
        <h2>{title}</h2>
        <Button disabled={locked} type='button' variant='ghost' size='icon' aria-label='关闭' onClick={close}>
          <X aria-hidden='true' />
        </Button>
      </div>
      {children}
    </DialogSurface>
  );
}
