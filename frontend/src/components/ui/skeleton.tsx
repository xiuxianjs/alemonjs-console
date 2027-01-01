import { cn } from '@/lib/utils';

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden='true' className={cn('motion-safe:animate-pulse rounded-md bg-muted', className)} />;
}

export function Loading({ children, variant = 'list' }: {
  children: string;
  variant?: 'list' | 'page' | 'metrics' | 'chart' | 'messages';
}) {
  return (
    <div role='status' className={'view-skeleton skeleton-' + variant}>
      <span className='sr-only'>{children}</span>
      {variant === 'page' && <Skeleton className="skeleton-title" />}
      {variant === 'chart' ? <Skeleton className="skeleton-plot" /> :
        Array.from({length: variant === 'page' ? 6 : variant === 'metrics' ? 4 : 3}, (_, i) =>
          <div className="skeleton-row" aria-hidden="true" key={i}>
            {variant !== 'metrics' && <Skeleton className="skeleton-icon" />}
            <div><Skeleton /><Skeleton /></div>
          </div>
        )}
    </div>
  );
}
