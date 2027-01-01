import { useState } from 'preact/hooks';

// Persist presentation choices only. Never put a session key or server response here.
export function useViewPreference<T extends string | number>(name: string, options: readonly T[], fallback: T) {
  const key = 'console:' + location.pathname + ':' + name;
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = sessionStorage.getItem(key);
      return options.find(item => String(item) === saved) ?? fallback;
    } catch {
      return fallback;
    }
  });
  return [value, (next: T) => {
    if (!options.includes(next)) return;
    setValue(next);
    try {
      sessionStorage.setItem(key, String(next));
    } catch {
      // Continue with in-memory state when storage is blocked.
    }
  }] as const;
}
