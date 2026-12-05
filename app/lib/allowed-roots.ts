import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { loadConfig, peekConfig } from "./config";

/*
 * Unit VW146 (Q-A 3:6.1, owner pick: "Viewer fix, then switch again"): the folders outside the data folder where a link may lead.
 * The key allowedDataRoots of viewer.config.json names them (lib/config.ts). One use: <T2>/data/pilot-run is a link to the external disk.
 * The round 44 answer 13 rule stays: "Server-side file reads only inside that folder: reject paths that leave it."
 * lib/safe-path.ts resolveInside asks this file only when the real path of a file is outside the data folder.
 * The real paths of the roots are kept 5 seconds, like the real path of the data folder (lib/scan-cache.ts).
 * This file is new on purpose: the dev server keeps old module instances, so a new helper sits in a new file (VW77a 500 episode).
 */

export const REAL_ROOTS_TTL_MS = 5000;
const realRoots = new Map<string, { at: number; value: string[] }>();

/**
 * The real paths of the allowed folders from the cache, with no await. [] when the key is not set.
 * Returns null when the config or the real paths are not cached yet. Then the caller awaits loadRealRoots.
 */
export function peekRealRoots(now: number = Date.now()): string[] | null {
  const cfg = peekConfig();
  if (!cfg) return null;
  // The dev server can hold a config object from before this unit. It has no key, so it counts as an empty list.
  const list = cfg.allowedDataRoots ?? [];
  if (list.length === 0) return [];
  const hit = realRoots.get(list.join("\0"));
  return hit && now - hit.at < REAL_ROOTS_TTL_MS ? hit.value : null;
}

/**
 * The real paths of the allowed folders, read from the disk. A folder that does not exist (a disk that is not plugged in) is skipped.
 * A config that does not load gives [], so the caller refuses the link (fail closed).
 */
export async function loadRealRoots(now: number = Date.now()): Promise<string[]> {
  let roots: readonly string[];
  try {
    roots = (await loadConfig()).allowedDataRoots ?? [];
  } catch {
    return [];
  }
  const value: string[] = [];
  for (const root of roots) {
    try {
      value.push(await fs.realpath(root));
    } catch {
      // The folder is missing: no real path, so nothing is allowed through it.
    }
  }
  if (realRoots.size > 20) realRoots.clear();
  realRoots.set(roots.join("\0"), { at: now, value });
  return value;
}

/** True when `real` is one of the real roots or sits below one. The separator keeps "/a/data-evil" out of "/a/data". */
export function isInsideRoots(real: string, roots: readonly string[]): boolean {
  return roots.some((r) => real === r || real.startsWith(r + path.sep));
}

/** For tests. */
export function clearRealRootsCache(): void {
  realRoots.clear();
}
