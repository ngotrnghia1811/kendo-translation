import "server-only";

export const SCAN_SWR_TTL_MS = 30_000;
const MAX_KEYS = 20;

interface ScanEntry {
  last: { value: unknown; settledAt: number } | null;
  running: Promise<unknown> | null;
}

const entries = new Map<string, ScanEntry>();

function trim(): void {
  for (const [key, entry] of entries) {
    if (entries.size <= MAX_KEYS) break;
    if (!entry.running) entries.delete(key);
  }
}

/** Unit VW155 (Q-A 3:37.3 rows S1 and S2): keep the last good scan, and count its age from the end of the load. */
export function cachedScanSwr<T>(
  key: string,
  load: () => Promise<T>,
  { ttlMs = SCAN_SWR_TTL_MS, maxStaleMs = Infinity, clock = Date.now } = {},
): Promise<T> {
  let entry = entries.get(key);
  if (!entry) {
    entry = { last: null, running: null };
    entries.set(key, entry);
  }

  const state = entry;
  const last = state.last;
  const age = last ? clock() - last.settledAt : Infinity;
  const canServe = last !== null && age < maxStaleMs;
  if (canServe && age < ttlMs) return Promise.resolve(last.value as T);

  if (!state.running) {
    const pending = Promise.resolve().then(load).then((value) => {
      state.last = { value, settledAt: clock() };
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

/** For tests. */
export function clearScanSwr(): void {
  entries.clear();
}
