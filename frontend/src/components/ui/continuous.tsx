import type { ComponentChildren } from 'preact';
import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { RowHeights } from '@/lib/rowHeights';
import { WorkspaceState } from '@/lib/workspaceState';

// A checkpoint is consumed only once. A failed read cannot spin while the edge stays visible.
export function More({ token, load, paused = false, reverse = false }: {
  token: string | number; load: () => void; paused?: boolean; reverse?: boolean
}) {
  const edge = useRef<HTMLDivElement>(null);
  const consumed = useRef<string | number>();
  const callback = useRef(load);
  callback.current = load;
  useLayoutEffect(() => {
    const el = edge.current;
    if (!el || paused || consumed.current === token) return;
    return watchViewport(el, root => {
      let active = true;
      const observer = new IntersectionObserver(entries => {
        if (!active || !entries.some(e => e.isIntersecting) || consumed.current === token) return;
        consumed.current = token;
        observer.disconnect();
        callback.current();
      }, { root, rootMargin: reverse ? '160px 0px 0px' : '0px 0px 300px' });
      observer.observe(el);
      return () => { active = false; observer.disconnect(); };
    });
  }, [token, paused, reverse]);
  return <div ref={edge} aria-hidden="true" data-stream-edge="" style={{height:1,minHeight:1,flex:'0 0 1px',gridColumn:'1 / -1',pointerEvents:'none'}}/>;
}

function viewport(el: HTMLElement) {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.clientHeight &&
        (p.scrollHeight > p.clientHeight || getComputedStyle(p).overflowX !== 'auto' || p.matches('[role=log],.task-scroll'))) return p;
  }
  return null;
}

// Breakpoints can move scrolling between a pane and the document without remounting it.
function watchViewport(node: HTMLElement, attach: (root: HTMLElement | null) => () => void) {
  let root = viewport(node);
  let detach = attach(root);
  const check = () => {
    const next = viewport(node);
    if (next === root) return;
    detach();
    root = next;
    detach = attach(root);
  };
  const resize = new ResizeObserver(check);
  if (node.parentElement) resize.observe(node.parentElement);
  window.addEventListener('resize', check);
  return () => {
    window.removeEventListener('resize', check);
    resize.disconnect();
    detach();
  };
}

export function appendRows<T>(old: T[] | undefined, batch: T[], offset: number, identity?: (row: T) => string) {
  const rows = offset && old ? old.slice(0,offset).concat(batch) : batch;
  if (!identity) return rows;
  return Array.from(new Map(rows.map(row => [identity(row), row])).values());
}

// Dynamic row heights, native table semantics and bounded DOM. No wrapper around each item.
export function WindowRows<T>({rows, render, estimate = 68, table = false, scope}: {
  rows: readonly T[]; render: (row:T, index:number, rows:readonly T[]) => ComponentChildren;
  estimate?: number; table?: boolean; scope:string
}) {
  const memory = useContext(WorkspaceState);
  const anchor = useRef<HTMLElement | null>(null);

  const [range, update] = useState({from:0,to:60});
  const large = rows.length > 80;
  const from = large ? Math.min(range.from, Math.max(0,rows.length - 1)) : 0;
  const to = large ? Math.min(rows.length, Math.max(from+1,range.to)) : rows.length;
  // Grow geometrically on append. New batches must not reset measured rows above the viewport.
  const capacity = large ? 2 ** Math.ceil(Math.log2(rows.length)) : 0;
  const measurements = useMemo(() => ({ current: undefined as RowHeights | undefined }), [scope, memory, estimate]);
  const heights = useMemo(() => new RowHeights(capacity, estimate, measurements.current), [capacity, measurements]);
  useLayoutEffect(() => { measurements.current = heights; }, [measurements, heights]);
  const adjust = useRef(()=>{});
  adjust.current = () => {
    const start = anchor.current;
    if (!start || !large || !start.getClientRects().length) return;
    const parent = viewport(start);
    const top = (parent?.getBoundingClientRect().top ?? 0) - start.getBoundingClientRect().top;
    const bottom = top + (parent?.clientHeight ?? innerHeight);
    const a = Math.min(rows.length - 1, heights.indexAt(top - 650));
    const b = Math.min(rows.length, heights.indexAt(bottom + 650) + 1);
    if (a !== from || b !== to) update({from:a,to:b});
  };
  useLayoutEffect(() => {
    if (!large || !anchor.current) return;
    const start = anchor.current;
    const key = 'scroll.' + scope;
    return watchViewport(start, parent => {
      let frame = 0;
      function schedule() {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => adjust.current());
      }
      const pane = parent && !parent.matches('main') ? parent : null;
      const saved = memory?.get(key);
      if (pane && typeof saved === 'number') pane.scrollTop = saved;
      function remember() {
        if (pane?.clientHeight) memory?.set(key, pane.scrollTop);
        schedule();
      }
      const scroller = parent ?? window;
      scroller.addEventListener('scroll', remember, { passive: true });
      window.addEventListener('resize', schedule);
      const observer = new ResizeObserver(schedule);
      if (parent) observer.observe(parent);
      schedule();
      return () => {
        observer.disconnect();
        cancelAnimationFrame(frame);
        scroller.removeEventListener('scroll', remember);
        window.removeEventListener('resize', schedule);
      };
    });
  }, [scope,large,memory]);
  useLayoutEffect(() => {
    const start = anchor.current;
    if (!large || !start) return;
    let el = start.nextElementSibling as HTMLElement | null;
    const indexes = new Map<Element,number>();
    let frame = 0;
    function schedule() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        adjust.current();
      });
    }
    function measure(node: HTMLElement, index: number) {
      const next = node.nextElementSibling as HTMLElement | null;
      const height = next && next.offsetParent === node.offsetParent ? next.offsetTop-node.offsetTop : node.offsetHeight;
      return heights.measure(index, height);
    }
    const observer = new ResizeObserver(entries=>{
      let changed = false;
      for (const entry of entries) {
        const index = indexes.get(entry.target);
        const node = entry.target as HTMLElement;
        if (index === undefined || !node.offsetHeight) continue;
        if (measure(node, index)) changed = true;
      }
      // Mounted rows already occupy their measured height. Neither outside
      // spacer changes until the window moves, so avoid rendering them twice.
      if (changed) schedule();
    });
    for (let i=from; i<to && el && !el.hasAttribute('data-spacer'); i++, el=el.nextElementSibling as HTMLElement | null) {
      // Appending a page can enable virtualization while the reader is at the
      // bottom of the previous batch. Measure before the first range lookup.
      if (el.offsetHeight) measure(el, i);
      indexes.set(el,i);
      observer.observe(el);
    }
    schedule();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  });
  function spacer(height:number, start:boolean) {
    const props = {'data-spacer':'', 'aria-hidden':true, style:{height, minHeight:height,flexShrink:0,padding:0,border:0,margin:0}};
    const ref = start ? (node:HTMLElement|null)=>{anchor.current=node;} : undefined;
    return table ? <tr {...props} ref={ref}><td style={{padding:0,border:0,height}} colSpan={100}/></tr> : <div {...props} ref={ref}/>;
  }
  return <>
    {large && spacer(heights.offset(from),true)}
    {rows.slice(from,to).map((row,i)=>render(row,from+i,rows))}
    {large && spacer(heights.offset(rows.length) - heights.offset(to),false)}
  </>;
}
