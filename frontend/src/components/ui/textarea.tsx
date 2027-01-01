import { forwardRef } from 'preact/compat';
import type { ComponentProps } from 'preact';

import { cn } from '@/lib/utils';

const Textarea = forwardRef<HTMLTextAreaElement, ComponentProps<'textarea'>>(({ className, ...props }, ref) => {
  return (
    <textarea
      data-slot='textarea'
      className={cn(
        'block min-h-[60px] w-full rounded-control border border-solid border-transparent bg-muted px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = 'Textarea';

export { Textarea };
