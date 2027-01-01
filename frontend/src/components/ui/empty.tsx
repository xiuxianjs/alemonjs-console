import { Inbox } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
export function Empty({ children }: { children: ComponentChildren }) {
  return (
    <div className='mt-4 flex flex-col items-center gap-3 rounded-surface border border-solid border-transparent bg-[var(--theme-surface-section)] px-4 py-8 text-center text-muted-foreground'>
      <Inbox aria-hidden='true' size={25} />
      <div>{children}</div>
    </div>
  );
}
