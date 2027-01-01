import { forwardRef } from 'preact/compat';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentProps } from 'preact';

import { cn } from '@/lib/utils';

const Table = forwardRef<HTMLTableElement, ComponentProps<'table'>>(({ className, ...props }, ref) => {
  const wrapper = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  useLayoutEffect(() => {
    const panel = wrapper.current!;
    const observer = new ResizeObserver(() => {
      setScrollable(panel.scrollWidth > panel.clientWidth || panel.scrollHeight > panel.clientHeight);
    });
    observer.observe(panel);
    observer.observe(panel.querySelector('table')!);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={wrapper}
      role={scrollable ? 'region' : undefined}
      aria-label={scrollable ? (props['aria-label'] || '表格') + '滚动区' : undefined}
      tabIndex={scrollable ? 0 : undefined}
      className='relative w-full overflow-auto focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
    >
      <table ref={ref} className={cn('w-full border-collapse caption-bottom text-sm', className)} {...props} />
    </div>
  );
});
Table.displayName = 'Table';

const TableHeader = forwardRef<HTMLTableSectionElement, ComponentProps<'thead'>>(({ className, ...props }, ref) => (
  <thead ref={ref} className={cn('[&_tr]:border-b', className)} {...props} />
));
TableHeader.displayName = 'TableHeader';

const TableBody = forwardRef<HTMLTableSectionElement, ComponentProps<'tbody'>>(({ className, ...props }, ref) => (
  <tbody ref={ref} className={cn('[&_tr:last-child]:border-0', className)} {...props} />
));
TableBody.displayName = 'TableBody';

const TableFooter = forwardRef<HTMLTableSectionElement, ComponentProps<'tfoot'>>(({ className, ...props }, ref) => (
  <tfoot ref={ref} className={cn('border-0 border-t border-solid border-border bg-muted font-medium [&>tr]:last:border-b-0', className)} {...props} />
));
TableFooter.displayName = 'TableFooter';

const TableRow = forwardRef<HTMLTableRowElement, ComponentProps<'tr'>>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn('border-0 border-b border-solid border-border transition-colors hover:bg-[var(--hover)] data-[state=selected]:bg-[var(--row-selected)]', className)}
    {...props}
  />
));
TableRow.displayName = 'TableRow';

const TableHead = forwardRef<HTMLTableCellElement, ComponentProps<'th'>>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      'h-10 whitespace-nowrap px-2 text-left align-middle font-medium text-muted-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]',
      className
    )}
    {...props}
  />
));
TableHead.displayName = 'TableHead';

const TableCell = forwardRef<HTMLTableCellElement, ComponentProps<'td'>>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn('p-2 align-middle [overflow-wrap:anywhere] [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]', className)}
    {...props}
  />
));
TableCell.displayName = 'TableCell';

const TableCaption = forwardRef<HTMLTableCaptionElement, ComponentProps<'caption'>>(({ className, ...props }, ref) => (
  <caption ref={ref} className={cn('mt-4 text-sm text-muted-foreground', className)} {...props} />
));
TableCaption.displayName = 'TableCaption';

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
