import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { criticCount, type CriticCount } from "./critic-count";

/**
 * Unit VW135 R3, D2 count (Q-A 3:165.4): reads the file history.jsonl of one book folder and gives the count of the failed critic calls of the accepted pages (lib/critic-count.ts).
 * `dir` is the book folder (<data>/book-store/<book>) that the caller already checked as a safe name. Only the file `history.jsonl` in it is read. This file never writes.
 * Only the lines that name `page-done` or `page-failed` are parsed. A broken line is skipped. A file above 5 MB, a missing file, or any read problem gives null.
 * The result is cached by the modification time, the size and the inode of the file. `fresh` skips the cache.
 * New file on purpose: the dev server keeps old module instances (build-units.md, "Viewer units: app copy").
 */

const MAX_BYTES = 5_000_000;

interface Hit {
  mtimeMs: number;
  size: number;
  ino: number;
  count: CriticCount | null;
}
const cache = new Map<string, Hit>();

export async function readCriticCount(dir: string, fresh = false): Promise<CriticCount | null> {
  const full = path.join(dir, "history.jsonl");
  let st;
  try {
    st = await fs.stat(full);
  } catch {
    cache.delete(full);
    return null;
  }
  if (!st.isFile() || st.size > MAX_BYTES) return null;
  const hit = cache.get(full);
  if (!fresh && hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size && hit.ino === st.ino) return hit.count;
  let count: CriticCount | null = null;
  try {
    const events: unknown[] = [];
    for (const line of (await fs.readFile(full, "utf-8")).split("\n")) {
      if (!line.includes("page-done") && !line.includes("page-failed")) continue;
      try {
        events.push(JSON.parse(line));
      } catch {
        /* skip a broken line */
      }
    }
    count = criticCount(events);
  } catch {
    count = null;
  }
  cache.set(full, { mtimeMs: st.mtimeMs, size: st.size, ino: st.ino, count });
  return count;
}
