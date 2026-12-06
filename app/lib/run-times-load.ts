import "server-only";
import { promises as fs } from "node:fs";
import type { LabelKey, StatusFile } from "./book-status-rules";
import { deriveRunTimes, parseRunHistory, type RunTimes } from "./run-times";
import { isSafeSegment, resolveInside } from "./safe-path";

const historyCache = new Map<string, { stamp: string; events: Promise<ReturnType<typeof parseRunHistory>> }>();

export async function readRunHistory(root: string, slug: string): Promise<Awaited<ReturnType<typeof parseRunHistory>> | null> {
  if (!isSafeSegment(slug)) return null;
  try {
    const file = await resolveInside(`book-store/${slug}/history.jsonl`, root);
    const real = await fs.realpath(file);
    const stat = await fs.stat(real);
    if (!stat.isFile()) return null;
    const stamp = `${stat.mtimeMs}:${stat.size}:${stat.ino}`;
    const cached = historyCache.get(real);
    if (cached?.stamp === stamp) return await cached.events;
    const events = fs.readFile(real, "utf8").then(parseRunHistory);
    historyCache.set(real, { stamp, events });
    try {
      return await events;
    } catch {
      if (historyCache.get(real)?.events === events) historyCache.delete(real);
      return null;
    }
  } catch {
    return null;
  }
}

export async function readRunTimes(root: string, slug: string, status: StatusFile, key: LabelKey): Promise<RunTimes | null> {
  const events = await readRunHistory(root, slug);
  return events ? deriveRunTimes(events, status, key) : null;
}
