import { createContext } from 'preact';
import { useContext, useLayoutEffect, useState } from 'preact/hooks';

// Scoped to one mounted Console session. Never persist searches or contact IDs on disk.
export const WorkspaceState = createContext<Map<string, string | number> | null>(null);
export function useWorkspaceValue<T extends string | number>(key: string, fallback: T, restore = true) {
  const memory = useContext(WorkspaceState);
  const [value, update] = useState<T>(() => (restore && memory?.has(key) ? memory.get(key) as T : fallback));
  useLayoutEffect(() => { memory?.set(key, value); }, [key, value, memory]);
  return [value, update] as const;
}

// Nested scroll containers (including portalled rails) are independent of the page.
export function useListPosition(ref: {current: HTMLElement | null}, scope: string, ready = true) {
  const memory = useContext(WorkspaceState);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !memory || !ready) return;
    const key = 'list-position.' + scope;
    const desired = Number(memory.get(key) ?? 0);
    let restoring = desired > 0;
    function remember() {
      if (!restoring && el?.clientHeight) memory?.set(key, el.scrollTop);
    }
    function stop() { restoring = false; observer.disconnect(); }
    const observer = new MutationObserver(() => {
      if (el && restoring) {
        el.scrollTop = desired;
        if (el.scrollTop >= desired - 1) stop();
      }
    });
    el.scrollTop = desired;
    if (el.scrollTop < desired-1) observer.observe(el,{childList:true,subtree:true});
    else stop();
    el.addEventListener('scroll', remember);
    el.addEventListener('wheel',stop);
    el.addEventListener('touchstart',stop);
    el.addEventListener('keydown',stop);
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll',remember);
      el.removeEventListener('wheel',stop);
      el.removeEventListener('touchstart',stop);
      el.removeEventListener('keydown',stop);
    };
  },[scope,ready,memory,ref]);
}
