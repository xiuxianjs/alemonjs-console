type Entry = { pending?: Promise<unknown>; value?: unknown; until: number };

// One cache per authenticated workspace. Only display reads may be shared.
export class ReadCache {
  private readonly entries = new Map<string, Entry>();

  private readonly capacity: number;

  constructor(capacity = 48) { this.capacity = capacity; }

  invalidate(prefix: readonly unknown[]) {
    const exact = JSON.stringify(prefix);
    const start = exact.slice(0, -1) + ',';
    for (const key of this.entries.keys()) {
      if (key === exact || key.startsWith(start)) this.entries.delete(key);
    }
  }

  query<T>(key: readonly unknown[], read: () => Promise<T>, ttl: number) {
    const entries = this.entries;
    const id = JSON.stringify(key);
    const cached = () => {
      const entry = entries.get(id);
      if (!entry || entry.pending || entry.until <= Date.now()) return undefined;
      entries.delete(id);
      entries.set(id, entry);
      return entry.value as T;
    };

    const load = (force = false): Promise<T> => {
      if (!force) {
        const existing = entries.get(id);
        if (existing?.pending) return existing.pending as Promise<T>;
        const value = cached();
        if (value !== undefined) return Promise.resolve(value);
      }
      const entry: Entry = { until: 0 };
      entries.delete(id);
      entries.set(id, entry);
      const pending = Promise.resolve().then(read).then(result => {
        // Refresh or invalidation may have replaced this request while it was in flight.
        if (entries.get(id) !== entry) return result;
        entry.value = result;
        entry.until = Date.now() + ttl;
        entry.pending = undefined;
        if (entries.size > this.capacity) {
          let retained = 0;
          for (const [key, item] of Array.from(entries).reverse()) {
            if (!item.pending && ++retained > this.capacity) entries.delete(key);
          }
        }
        return result;
      }, error => {
        if (entries.get(id) === entry) entries.delete(id);
        throw error;
      });
      entry.pending = pending;
      return pending;
    };
    return { cached, load };
  }
}
