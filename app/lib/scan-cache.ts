import "server-only";
import { statSync } from "node:fs";
import { clearScanSwr } from "./scan-swr";

/*
 * Unit VW140 (Q-A 3:179.1 "A, B and a scan cache for the list"): small memory caches that cut the number of `await` calls
 * of the pages `/translate` and `/translate/<book>`. Each await makes about 3 debug lines in the React development server,
 * and the book page awaited about 22,930 times (Q-A 3:178.1 finding, tools/aki-main/VW140/findings.md).
 * Three caches, all in this one new file (new helpers sit in new files, because the dev server keeps old module instances):
 *   1. the config cache: viewer.config.json and the environment values are parsed once. A sync stat of the file gives the stamp
 *      (mtime, size, inode), so a changed file shows at once. No await, no timer.
 *   2. the real-path cache: the real path of the data folder is kept 5 seconds (Q-A 3:179.1 part A). The per-file link check stays.
 *   3. the scan cache: the folder scan of finished runs is kept 30 seconds for the list `/translate` only (Q-A 3:179.1 part C).
 * A failed load is never cached.
 */

// ---------------------------------------------------------------- 1. config cache

interface ConfigEntry {
  stamp: string;
  value: unknown;
}
const configEntries = new Map<string, ConfigEntry>();

/**
 * Stamp of a file from a sync stat: "mtime:size:inode", or "none" when the file does not exist.
 * Returns null for any other error. A null stamp turns the cache off for that call, so the normal read shows the error.
 */
export function fileStamp(file: string): string | null {
  try {
    const st = statSync(file);
    return `${st.mtimeMs}:${st.size}:${st.ino}`;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? "none" : null;
  }
}

export function cachedConfig<T>(key: string, stamp: string | null): T | null {
  if (stamp === null) return null;
  const hit = configEntries.get(key);
  return hit && hit.stamp === stamp ? (hit.value as T) : null;
}

export function storeConfig(key: string, stamp: string | null, value: unknown): void {
  if (stamp === null) return;
  if (configEntries.size > 20) configEntries.clear();
  configEntries.set(key, { stamp, value });
}

/** For tests. */
export function clearConfigCache(): void {
  configEntries.clear();
}

// ---------------------------------------------------------------- 2. real-path cache

export const REAL_BASE_TTL_MS = 5000;
const realBases = new Map<string, { at: number; value: string }>();

export function cachedRealBase(base: string, now: number = Date.now()): string | null {
  const hit = realBases.get(base);
  return hit && now - hit.at < REAL_BASE_TTL_MS ? hit.value : null;
}

export function storeRealBase(base: string, value: string, now: number = Date.now()): void {
  if (realBases.size > 20) realBases.clear();
  realBases.set(base, { at: now, value });
}

/** For tests. */
export function clearRealBaseCache(): void {
  realBases.clear();
}

// ---------------------------------------------------------------- 3. scan cache

export const SCAN_TTL_MS = 30_000;
const scans = new Map<string, { at: number; promise: Promise<unknown> }>();

/**
 * The result of `load` for `key`, kept `ttl` milliseconds. Two calls at the same time share one load.
 * A load that fails leaves nothing in the cache.
 */
export function cachedScan<T>(key: string, load: () => Promise<T>, now: number = Date.now(), ttl: number = SCAN_TTL_MS): Promise<T> {
  const hit = scans.get(key);
  if (hit && now - hit.at < ttl) return hit.promise as Promise<T>;
  if (scans.size > 20) scans.clear();
  const promise = load();
  const entry = { at: now, promise };
  scans.set(key, entry);
  promise.catch(() => {
    if (scans.get(key) === entry) scans.delete(key);
  });
  return promise;
}

/** For tests. */
export function clearScanCache(): void {
  scans.clear();
  clearScanSwr();
}
