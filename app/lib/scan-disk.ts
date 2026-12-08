import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { HtvRun } from "./htv-types";

/** One page folder with at least one finished run (files mode). */
export interface FolderRuns {
  slug: string;
  page: string;
  runs: HtvRun[];
}

export const SCAN_DISK_VERSION = 1;
export const SCAN_DISK_MAX_BYTES = 20 * 1024 * 1024;
export const SCAN_DISK_MAX_FUTURE_MS = 60_000;

const writes = new Map<string, Promise<void>>();

export function scanDiskPath(
  dataDir: string,
  dir = path.resolve(/* turbopackIgnore: true */ process.cwd(), "..", "data", "scan-cache"),
): string {
  const hash = createHash("sha1").update(dataDir).digest("hex").slice(0, 16);
  return path.join(dir, `finished-folders-${hash}.json`);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function run(value: unknown): value is HtvRun {
  return record(value) && Object.keys(value).length === 5 &&
    typeof value.runId === "string" && typeof value.startedUtc === "string" &&
    typeof value.status === "string" && (value.verdict === "PASS" || value.verdict === "FAIL") &&
    (value.score === null || (typeof value.score === "number" && Number.isFinite(value.score)));
}

function row(value: unknown): value is FolderRuns {
  return record(value) && Object.keys(value).length === 3 &&
    typeof value.slug === "string" && typeof value.page === "string" &&
    Array.isArray(value.runs) && value.runs.every(run);
}

export function validateScanDisk(value: unknown, dataDir: string, now: number) {
  if (!record(value) || Object.keys(value).length !== 4 ||
      value.version !== SCAN_DISK_VERSION || value.dataDir !== dataDir ||
      typeof value.savedAtMs !== "number" || !Number.isFinite(value.savedAtMs) ||
      value.savedAtMs > now + SCAN_DISK_MAX_FUTURE_MS ||
      !Array.isArray(value.rows) || !value.rows.every(row)) return null;
  return { value: value.rows as FolderRuns[], savedAtMs: value.savedAtMs };
}

/** Unit VW156 (Q-A 3:40.7, 3:41.1 rows D1 to D8): keep only the last good scan on disk. */
export function scanDiskStore(dataDir: string, { dir, clock = Date.now }: { dir?: string; clock?: () => number } = {}) {
  const file = scanDiskPath(dataDir, dir);
  const folder = path.dirname(file);

  return {
    async read() {
      try {
        const stat = await fs.stat(file);
        if (!stat.isFile() || stat.size === 0 || stat.size > SCAN_DISK_MAX_BYTES) return null;
        const raw = await fs.readFile(file);
        if (raw.length > SCAN_DISK_MAX_BYTES) return null;
        return validateScanDisk(JSON.parse(raw.toString("utf8")), dataDir, clock());
      } catch {
        return null;
      }
    },
    async write(value: FolderRuns[], savedAtMs: number): Promise<void> {
      // Keep the saved rows if the scan finds nothing, for example if the data disk is not mounted.
      if (value.length === 0) return;

      // Write in scan order within this process. Rename makes each copy whole across processes.
      const pending = (writes.get(file) ?? Promise.resolve()).then(async () => {
        const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
        try {
          await fs.mkdir(folder, { recursive: true });
          await fs.writeFile(temp, JSON.stringify({ version: SCAN_DISK_VERSION, dataDir, savedAtMs, rows: value }));
          await fs.rename(temp, file);
        } catch {
          await fs.unlink(temp).catch(() => {});
        }
      });
      writes.set(file, pending);
      try {
        await pending;
      } finally {
        if (writes.get(file) === pending) writes.delete(file);
      }
    },
  };
}
