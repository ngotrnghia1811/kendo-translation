import "server-only";

export const SCAN_SWR_TTL_MS = 30_000;
const MAX_KEYS = 20;

interface ScanEntry {
  last: { value: unknown; settledAt: number } | null;
  running: Promise<unknown> | null;
  reading: Promise<DiskValue<unknown> | null> | null;
}

type DiskValue<T> = { value: T; savedAtMs: number };
type DiskStore<T> = {
  read(): Promise<DiskValue<T> | null>;
  write(value: T, savedAtMs: number): Promise<void>;
};

const entries = new Map<string, ScanEntry>();

function trim(): void {
  for (const [key, entry] of entries) {
    if (entries.size <= MAX_KEYS) break;
    if (!entry.running && !entry.reading) entries.delete(key);
  }
}

/** Unit VW155 (Q-A 3:37.3 rows S1 and S2): keep the last good scan, and count its age from the end of the load. */
export function cachedScanSwr<T>(
  key: string,
  load: () => Promise<T>,
  { ttlMs = SCAN_SWR_TTL_MS, maxStaleMs = Infinity, clock = Date.now, disk }: {
    ttlMs?: number; maxStaleMs?: number; clock?: () => number; disk?: DiskStore<T>;
  } = {},
): Promise<T> {
  let entry = entries.get(key);
  if (!entry) {
    entry = { last: null, running: null, reading: null };
    entries.set(key, entry);
  }

  const state = entry;
  // Unit VW156 (Q-A 3:40.7, 3:41.1 rows D1 to D8): share the first disk read for this key.
  if (disk && !state.last && !state.running) {
    const reading = state.reading ??= Promise.resolve().then(() => disk.read()).catch(() => null);
    trim();
    return reading.then((saved) => {
      state.reading = null;
      if (!state.last && saved && clock() - saved.savedAtMs < maxStaleMs) {
        state.last = { value: saved.value, settledAt: saved.savedAtMs };
      }
      const result = serve();
      trim();
      return result;
    });
  }
  if (state.reading) return state.reading.then(serve);
  return serve();

  function serve(): Promise<T> {
    const last = state.last;
    const age = last ? clock() - last.settledAt : Infinity;
    const canServe = last !== null && age < maxStaleMs;
    if (canServe && age < ttlMs) return Promise.resolve(last.value as T);

    if (!state.running) {
      const pending = Promise.resolve().then(load).then((value) => {
        const settledAt = clock();
        state.last = { value, settledAt };
        if (disk) void Promise.resolve().then(() => disk.write(value, settledAt)).catch(() => {});
        return value;
      }).finally(() => {
        state.running = null;
        if (entries.get(key) !== state) return;
        if (!state.last) entries.delete(key);
        trim();
      });
      state.running = pending;
      if (canServe) void pending.catch(() => {});
      trim();
    }

    if (canServe) return Promise.resolve(last.value as T);
    return state.running as Promise<T>;
  }
}

/** For tests. */
export function clearScanSwr(): void {
  entries.clear();
}
