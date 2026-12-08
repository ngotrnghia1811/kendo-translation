import "server-only";
import { loadBookDetail } from "./book-detail";

/**
 * Unit VW154 (Q-A 3:30.3 row D1): the server keeps the last result of a loader for each book for 10 seconds.
 * A request that arrives while a load runs waits for that load, so one load runs at a time for each book.
 * A load that fails is not kept. The next request starts a new load.
 */
export const DETAIL_CACHE_MS = 10_000;
const MAX_BOOKS = 64;

type Entry<T> = { value: Promise<T>; settledAt: number | null };

export function makeCachedLoader<T>(load: (slug: string) => Promise<T>, ms: number = DETAIL_CACHE_MS, clock: () => number = Date.now, max: number = MAX_BOOKS): (slug: string) => Promise<T> {
  const entries = new Map<string, Entry<T>>();
  return (slug: string) => {
    const old = entries.get(slug);
    if (old && (old.settledAt === null || clock() - old.settledAt < ms)) return old.value;
    entries.delete(slug);
    const entry: Entry<T> = { value: Promise.resolve(null as T), settledAt: null };
    entry.value = load(slug).then(
      (result) => {
        entry.settledAt = clock();
        // Keep the newest books only: the oldest settled entries go first.
        for (const [key, e] of entries) {
          if (entries.size <= max) break;
          if (e.settledAt !== null && key !== slug) entries.delete(key);
        }
        return result;
      },
      (error) => {
        if (entries.get(slug) === entry) entries.delete(slug);
        throw error;
      },
    );
    entries.set(slug, entry);
    return entry.value;
  };
}

export const loadBookDetailCached = makeCachedLoader(loadBookDetail);
