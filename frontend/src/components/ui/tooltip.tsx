import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Button } from './button';

export function TooltipButton({
  label,
  children,
  onClick,
  className
}: {
  label: string;
  children: ComponentChildren;
  onClick: () => void;
  className?: string;
}) {
  const hint = useRef<HTMLSpanElement>(null);
  const [hovered, hover] = useState(false);
  const [focused, focus] = useState(false);
  const [dismissed, dismissHint] = useState(false);
  const open = (hovered || focused) && !dismissed;
  useLayoutEffect(() => {
    const panel = hint.current;
    const trigger = panel?.previousElementSibling;
    if (!open || !panel || !trigger) return;
    // Keep the hint in the dialog's focus scope, above scrolling rails.
    panel.showPopover?.();
    const viewport = window.visualViewport;
    const position = () => {
      const box = trigger.getBoundingClientRect();
      const left = (viewport?.offsetLeft ?? 0) + 8;
      const top = (viewport?.offsetTop ?? 0) + 8;
      const width = (viewport?.width ?? innerWidth) - 16;
      const bottom = top + (viewport?.height ?? innerHeight) - 16;
      panel.style.maxWidth = width + 'px';
      const x = Math.min(box.right, left + width) - panel.offsetWidth;
      const y = box.bottom + 6 + panel.offsetHeight <= bottom ? box.bottom + 6 : box.top - 6 - panel.offsetHeight;
      panel.style.left = Math.max(left, x) + 'px';
      panel.style.top = Math.max(top, y) + 'px';
    };
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismissHint(true);
    };
    position();
    document.addEventListener('keydown', dismiss);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      document.removeEventListener('keydown', dismiss);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [open, label]);
  return (
    <span className={'relative inline-flex ' + (className ?? '')} onMouseEnter={() => {
      hover(true);
      dismissHint(false);
    }} onMouseLeave={() => hover(false)}>
      <Button
        variant='ghost'
        size='icon'
        aria-label={label}
        onFocus={() => {
          focus(true);
          dismissHint(false);
        }}
        onBlur={() => focus(false)}
        onClick={() => {
          dismissHint(true);
          onClick();
        }}
      >
        {children}
      </Button>
      {open && (
        <span
          ref={hint} popover='manual'
          role='tooltip'
          className='fixed inset-auto pointer-events-none m-0 z-50 w-max rounded-control border-0 bg-[var(--theme-surface-invert)] px-3 py-1.5 text-xs text-[var(--theme-text-invert)]'
        >
          {label}
        </span>
      )}
    </span>
  );
}
