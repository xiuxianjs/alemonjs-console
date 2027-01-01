import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useState, useRef } from 'preact/hooks';
import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-preact';
import { Button } from './button';
import { Sheet } from './sheet';

type Entry = { id: number; group: string; label: string; icon: ComponentChildren };
type Props = {
  items: Entry[];
  current: number;
  select: (id: number) => void;
  mobileOpen: boolean;
  onMobileChange: (open: boolean) => void;
  header: ComponentChildren;
  footer: ComponentChildren;
  bottomAction: ComponentChildren;
};
const key = 'alemon.console.sidebar';
export function Sidebar({ items, current, select, mobileOpen, onMobileChange, header, footer, bottomAction }: Props) {
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem(key) !== 'expanded';
    } catch {
      return true;
    }
  });
  const navigation = useRef<HTMLElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const [desktop, setDesktop] = useState(() => matchMedia('(min-width:961px)').matches);
  useEffect(() => {
    const media = matchMedia('(min-width:961px)');
    const sync = () => setDesktop(media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (wasOpen.current && !mobileOpen && matchMedia('(min-width:961px)').matches) {
      navigation.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
    }
    wasOpen.current = mobileOpen;
  }, [mobileOpen]);
  useLayoutEffect(() => {
    if (!mobileOpen) return;
    const currentLink = drawer.current?.querySelector<HTMLElement>('[aria-current="page"]');
    currentLink?.focus({ preventScroll: true });
    currentLink?.scrollIntoView({ block: 'center' });
    const desktop = matchMedia('(min-width:961px)');
    const close = () => {
      if (desktop.matches) onMobileChange(false);
    };
    desktop.addEventListener('change', close);
    close();
    return () => desktop.removeEventListener('change', close);
  }, [mobileOpen, onMobileChange]);
  function toggle() {
    setCompact(!compact);
    try {
      localStorage.setItem(key, compact ? 'expanded' : 'icon');
    } catch {
      /* Session only when storage is unavailable. */
    }
  }
  const title = compact ? '展开侧栏' : '收起侧栏';
  const links = (
    <div data-slot='sidebar-content' className='links'>
      {Array.from(new Set(items.map(item => item.group))).map(group => (
        <section key={group} aria-label={group} data-slot='sidebar-group'>
          <small aria-hidden='true'>{group}</small>
          {items
            .filter(item => item.group === group)
            .map(item => (
              <Button
                variant='ghost'
                key={item.id}
                data-route={item.id}
                title={compact ? item.label : undefined}
                aria-label={item.label}
                aria-current={current === item.id ? 'page' : undefined}
                onClick={() => select(item.id)}
              >
                {item.icon}
                <span>{item.label}</span>
              </Button>
            ))}
        </section>
      ))}
    </div>
  );
  return (
    <>
      <nav ref={navigation} aria-label='控制台' data-slot='sidebar' data-state={compact ? 'collapsed' : 'expanded'}>
        {(!desktop || header) && <div data-slot='sidebar-header'>{header}</div>}
        {links}
        <Button className='menu' aria-haspopup='dialog' aria-expanded={mobileOpen} onClick={() => onMobileChange(true)}>
          <Menu aria-hidden='true' />
          导航
        </Button>
        {desktop ? (
          <div className='sidebar-actions'>
            <Button className='sidebar-trigger' variant='ghost' onClick={toggle} aria-label={title} title={title} aria-expanded={!compact}>
              {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
              <span>{title}</span>
            </Button>
            {bottomAction}
            <details className='client-more' key={current}
              onFocusOut={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.open = false; }}
              onKeyDown={e => {
                if (e.key === 'Escape') {
                  e.currentTarget.open = false;
                  e.currentTarget.querySelector('summary')?.focus();
                }
              }}>
              <summary title='更多与系统' aria-label='更多与系统'><Menu size={20}/><span>更多与系统</span></summary>
              <div>{footer}</div>
            </details>
          </div>
        ) : <>{footer}{!mobileOpen && bottomAction}</>}
      </nav>
      {mobileOpen && (
        <Sheet side='left' title='导航' close={() => onMobileChange(false)}>
          <div ref={drawer} className='mobile-navigation'>
            {links}
            {bottomAction}
          </div>
        </Sheet>
      )}
    </>
  );
}
