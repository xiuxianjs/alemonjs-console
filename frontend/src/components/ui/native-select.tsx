import type { ComponentProps } from 'preact';
import { cn } from '@/lib/utils';

export function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select
      data-slot='native-select'
      className={cn(
        'h-9 min-w-0 rounded-control border border-solid border-transparent bg-muted px-3 py-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    />
  );
}
