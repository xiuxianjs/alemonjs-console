import type { ComponentChildren } from 'preact';
import { DialogSurface, PanelHeader } from './dialog';

export function Sheet({ title, close, children, side = 'right' }: { title: string; close: () => void; children: ComponentChildren; side?: 'left' | 'right' }) {
  return (
    <DialogSurface aria-label={title} close={close} className={'sheet sheet-' + side + ' fixed inset-y-0 border-0 bg-card text-card-foreground shadow-lg'}>
      <PanelHeader className="row sticky top-0 z-10 bg-card py-3" title={title} close={close} />
      {children}
    </DialogSurface>
  );
}
