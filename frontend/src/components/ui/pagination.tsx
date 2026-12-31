import { useLayoutEffect, useRef } from 'preact/hooks';
import { ChevronLeft, ChevronRight } from 'lucide-preact';
import { Button } from './button';

export function Pagination({
  page,
  pages,
  onChange,
  start
}: {
  start?: { current: HTMLElement | null };
  page: number;
  pages: number;
  onChange: (index: number) => void;
}) {
  const pending = useRef<{ index: number; trigger: HTMLButtonElement }>();
  useLayoutEffect(() => {
    const request = pending.current;
    pending.current = undefined;
    if (!request || request.index !== page) return;
    const { trigger } = request;
    if (document.activeElement !== trigger && document.activeElement !== document.body) return;
    if (start?.current) {
      start.current.focus({ preventScroll: true });
      start.current.scrollIntoView({ block: 'start' });
    } else if (trigger.disabled) {
      trigger.parentElement?.querySelector<HTMLButtonElement>('button:enabled')?.focus();
    }
  }, [page, pages]);
  function go(index: number, trigger: HTMLButtonElement) {
    pending.current = { index, trigger };
    onChange(index);
  }
  if (pages <= 1) return null;
  return (
    <div role='navigation' aria-label='分页' className='mx-auto mt-5 flex w-full items-center justify-center gap-2'>
      <Button size='sm' disabled={!page} onClick={e => go(page - 1, e.currentTarget)}>
        <ChevronLeft aria-hidden='true' />
        上一页
      </Button>
      <span role='status' aria-atomic='true' className='text-sm text-muted-foreground'>
        <span className='sr-only'>第 </span>{page + 1}<span aria-hidden='true'> / </span><span className='sr-only'> 页，共 </span>{pages}<span className='sr-only'> 页</span>
      </span>
      <Button size='sm' disabled={page >= pages - 1} onClick={e => go(page + 1, e.currentTarget)}>
        下一页
        <ChevronRight aria-hidden='true' />
      </Button>
    </div>
  );
}
