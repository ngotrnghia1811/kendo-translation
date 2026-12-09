import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { dataRoot } from "./config";
import { folderToPageId } from "./format";
import { listDir } from "./json";
import { resolveInside } from "./safe-path";
import { cachedScanSwr } from "./scan-swr";
import type { BookPage } from "./types";

export const PILOT = "pilot-run";
type ScanRows = [string, BookPage[]][];
type Summary = { qa?: { QA_3?: { verdict?: BookPage["verdict"]; page_score?: BookPage["score"] } } };
const DISK_VERSION = 1;
const MAX_DISK_BYTES = 20 * 1024 * 1024;
const MAX_FUTURE_MS = 60_000;
const writes = new Map<string, Promise<void>>();

function stampedRuns(names: string[]): string[] {
  return names.filter((n) => /^\d{8}T\d{6}Z/.test(n)).sort().reverse();
}

/** Run folders of a page, newest first. */
export async function runFoldersOf(pageFolder: string): Promise<string[]> {
  return stampedRuns(await listDir(`${PILOT}/${pageFolder}`));
}

function missing(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "ENOTDIR";
}

async function scanPilot(dataDir: string): Promise<ScanRows> {
  const byId = new Map<string, BookPage[]>();
  // Reject a disk error so the cache keeps its last good scan.
  for (const name of await fs.readdir(await resolveInside(PILOT, dataDir))) {
    if (name.startsWith(".")) continue;
    const parsed = folderToPageId(name);
    if (!parsed) continue;
    const folder = `${PILOT}/${name}`;
    const runs = stampedRuns(await fs.readdir(await resolveInside(folder, dataDir)).catch((error) => {
      if (!missing(error)) throw error;
      return [];
    }));
    if (runs.length === 0) continue;
    let summary: Summary | null = null;
    try {
      summary = JSON.parse(await fs.readFile(await resolveInside(`${folder}/${runs[0]}/summary.json`, dataDir), "utf8"));
    } catch (error) {
      if (!(error instanceof SyntaxError) && !missing(error) && (error as NodeJS.ErrnoException).code !== "EISDIR") throw error;
    }
    const q = summary?.qa?.QA_3;
    const list = byId.get(parsed.slug) ?? [];
    list.push({
      pageId: `${parsed.slug}/${parsed.page}`,
      pageName: parsed.page,
      runFolder: runs[0],
      verdict: q?.verdict ?? null,
      score: q?.page_score ?? null,
    });
    byId.set(parsed.slug, list);
  }
  for (const pages of byId.values()) pages.sort((a, b) => a.pageId.localeCompare(b.pageId));
  return [...byId];
}

function isPage(value: unknown): value is BookPage {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<BookPage>;
  return typeof p.pageId === "string" && typeof p.pageName === "string" && typeof p.runFolder === "string" &&
    (p.verdict === null || typeof p.verdict === "string") && (p.score === null || Number.isFinite(p.score));
}

function booksDiskStore(dataDir: string) {
  const dir = path.resolve(/* turbopackIgnore: true */ process.cwd(), "..", "data", "scan-cache");
  const hash = createHash("sha1").update(dataDir).digest("hex").slice(0, 16);
  const file = path.join(dir, `books-scan-${hash}.json`);
  return {
    async read() {
      const stat = await fs.stat(file);
      if (!stat.isFile() || stat.size === 0 || stat.size > MAX_DISK_BYTES) return null;
      const raw = await fs.readFile(file);
      if (raw.length > MAX_DISK_BYTES) return null;
      const saved = JSON.parse(raw.toString("utf8"));
      if (saved?.version !== DISK_VERSION || saved.dataDir !== dataDir || !Number.isFinite(saved.savedAtMs) ||
          saved.savedAtMs > Date.now() + MAX_FUTURE_MS || !Array.isArray(saved.rows) ||
          !saved.rows.every((r: unknown) => Array.isArray(r) && r.length === 2 && typeof r[0] === "string" &&
            Array.isArray(r[1]) && r[1].every(isPage))) return null;
      return { value: saved.rows as ScanRows, savedAtMs: saved.savedAtMs as number };
    },
    async write(rows: ScanRows, savedAtMs: number) {
      const pending = (writes.get(file) ?? Promise.resolve()).catch(() => {}).then(async () => {
        const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
        try {
          await fs.mkdir(dir, { recursive: true });
          await fs.writeFile(temp, JSON.stringify({ version: DISK_VERSION, dataDir, savedAtMs, rows }));
          await fs.rename(temp, file);
        } catch (error) {
          await fs.unlink(temp).catch(() => {});
          throw error;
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

export async function scanBookPages(): Promise<Map<string, BookPage[]>> {
  const dataDir = await dataRoot();
  const rows = await cachedScanSwr(`books-scan\u0000${dataDir}`, () => scanPilot(dataDir), {
    disk: booksDiskStore(dataDir),
  }).catch((error) => {
    // If no saved scan exists, an absent pilot-run still gives books without runs.
    if (missing(error)) return [];
    throw error;
  });
  return new Map(rows);
}
