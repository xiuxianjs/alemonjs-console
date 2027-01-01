import type { ComponentChildren, ComponentProps } from 'preact';
import { createContext } from 'preact';
import { createPortal } from 'preact/compat';
import { useContext, useLayoutEffect, useRef } from 'preact/hooks';
import { X } from 'lucide-preact';
import { Button } from './button';

type DialogSurfaceProps = Omit<ComponentProps<'dialog'>, 'onCancel' | 'open' | 'ref'> & { close: () => void };
// A menu can become hidden as soon as its action opens a modal.
export const DialogHost = createContext<HTMLElement | null>(null);
export function DialogSurface(props: DialogSurfaceProps) {
  const host = useContext(DialogHost);
  const surface = <NativeDialog {...props} />;
  return host ? createPortal(<DialogHost.Provider value={null}>{surface}</DialogHost.Provider>, host) : surface;
}

function NativeDialog({ close, ...props }: DialogSurfaceProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  // Disabling a focused submit button can leave focus on the document body.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !props['aria-busy']) return;
    const active = document.activeElement;
    if (active === document.body || (active && el.contains(active) && active.matches(':disabled'))) {
      el.focus({ preventScroll: true });
    }
  }, [props['aria-busy']]);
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
type PanelHeaderProps = {
  title: string;
  close: () => void;
  closeLabel?: string;
  disabled?: boolean;
  className?: string;
  before?: ComponentChildren;
  children?: ComponentChildren;
};

export function PanelHeader({ title, close, closeLabel = '关闭', disabled, before, children, className }: PanelHeaderProps) {
  return (
    <header data-slot="panel-header" className={className}>
      {before}
      <h2>{title}</h2>
      {children}
      <Button variant="ghost" size="icon" type="button" aria-label={closeLabel} disabled={disabled} onClick={close}>
        <X aria-hidden="true" />
      </Button>
    </header>
  );
}

export function DialogContent({ title, close, children, locked = false }: { locked?: boolean; title: string; close: () => void; children: ComponentChildren }) {
  return (
    <DialogSurface
      className='dialog border border-solid border-border rounded-surface bg-card text-card-foreground shadow-[var(--menu-shadow)]'
      aria-label={title}
      aria-busy={locked}
      close={() => !locked && close()}
    >
      <PanelHeader className="row" title={title} close={close} disabled={locked} />
      {children}
    </DialogSurface>
  );
}
