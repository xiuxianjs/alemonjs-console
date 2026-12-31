import type { ComponentChildren } from 'preact';
import { useEffect, useId, useState } from 'preact/hooks';
import { Button } from './button';

// The console's icon actions live in the upper right. Keep their tooltip
// aligned to the end of the trigger, including on 320px screens.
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
  const id = useId();
  const [hovered, hover] = useState(false);
  const [focused, focus] = useState(false);
  const [dismissed, dismissHint] = useState(false);
  const open = (hovered || focused) && !dismissed;
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismissHint(true);
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [open]);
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
          id={id}
          role='tooltip'
          className='absolute right-0 top-full z-50 w-max rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground shadow-md'
        >
          {label}
        </span>
      )}
    </span>
  );
}
