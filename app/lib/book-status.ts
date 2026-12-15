import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { dataRoot } from "./config";
import { isSafeSegment } from "./safe-path";
import { dirNames, exists, loadLists, obj, phase2Ready, pidAlive, readCached, readFacts as readSharedFacts, readJsonFile } from "./book-facts";
import {
  DATA_ERROR_TEXT,
  buildRow,
  summarize,
  type BookFacts,
  type ListInput,
  type MonitorData,
  type MonitorRow,
} from "./book-status-rules";
import { loadPhase2 } from "./phase2-load";
// Unit VW94 (round 91): the grouped row of the phase 2 articles and the list filter. New files, so the dev server has no old instance of them.
import { isPhase2List } from "./phase2-articles";
import { plainTitle, rowsByKey, WEB_ARTICLE } from "./htv-titles";
import { loadPhase2Articles } from "./phase2-articles-load";
// Unit VW135 R4 (Q-A 3:164.3): one line for each try of the failed call of an error line. New file, so the dev server has no old instance of it.
import { readTries } from "./book-tries";
import { readRunTimes } from "./run-times-load";
import { readCriticCount } from "./book-critic-count"; // unit VW135 R3 (D2 count, Q-A 3:165.4)

/**
 * Server side of the Monitor dashboard (unit VW77a, round 80). It reads files and the clock, and calls the pure rules of book-status-rules.ts.
 * VISION-viewer.md 15.24.9, "How the Viewer reads it":
 *   - Book set: the slugs of pilot-sample/book-slugs.json, plus any book ID in a status.json or in a list folder.
 *   - A status.json is the truth when it exists. The pid check uses signal 0. A book without status.json gets a derived row from the list folders.
 *   - The Viewer reads a file again only when its modification time changed. The poll runs every 3 s.
 *   - A broken status.json gives the row "Status file unreadable". It never stops the page.
 * This code only reads. It writes no file. The buttons write through lib/book-actions.ts (unit VW77b1, round 81).
 * Unit VW77b1: a `fresh` read skips the cache, the write routes use it for the state check. The facts also hold phase2Ready and the refusal of a Restart.
 */

const STORE = "book-store";
const PHASE2_BOOK = "paired-dataset"; // prompts.py:26
export { pidAlive };

// ---------------------------------------------------------------- titles and book pages

/** item_id to the English title (else the Japanese title) from item-metadata/items.filled.jsonl, else items.draft.jsonl. Same rule as bookTitle in books.ts. */
async function loadTitles(root: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const name of ["items.filled.jsonl", "items.draft.jsonl"]) {
    const e = await readCached(path.join(root, "item-metadata", name));
    if (!e) continue;
    let titles = titleCache.get(e);
    if (!titles) {
      const rows: Record<string, unknown>[] = [];
      for (const line of e.text.split("\n")) {
        if (!line.trim()) continue;
        try {
          const r = JSON.parse(line) as Record<string, unknown>;
          if (r.item_id !== undefined) rows.push(r);
        } catch {
          /* skip a broken line */
        }
      }
      // Unit VW112 (Q-A 3:78.4 row 6): the shared title lookup of VW111 (lib/htv-titles.ts rowsByKey). A row matches by its full item_id,
      // and a web article also by its first 8 characters. Two web articles that share the 8 characters give no title (no guess).
      titles = new Map();
      for (const [key, r] of rowsByKey(rows, (r) => String(r.item_id), (r) => r.kind === WEB_ARTICLE)) titles.set(key, plainTitle(r.title_en, r.title_ja));
      titleCache.set(e, titles);
    }
    for (const [k, v] of titles) out.set(k, v);
    break;
  }
  return out;
}
const titleCache = new WeakMap<NonNullable<Awaited<ReturnType<typeof readCached>>>, Map<string, string>>();

// ---------------------------------------------------------------- the whole read

/**
 * The book set: the slugs of pilot-sample/book-slugs.json, plus any book folder of the store, plus any book ID in a list folder.
 * The store folder of phase 2 (paired-dataset) is no book: a phase 2 run has no book row (VISION 15.24.4.4) [unit default VW77b1].
 */
async function loadBookSet(root: string, lists: ListInput[]): Promise<Map<string, number | null>> {
  const bookPages = new Map<string, number | null>();
  const slugsFile = await readJsonFile(path.join(root, "pilot-sample", "book-slugs.json"));
  if (typeof slugsFile !== "string") {
    const books = obj(slugsFile.value)?.books;
    if (Array.isArray(books)) {
      for (const b of books) {
        const r = obj(b);
        if (r && typeof r.slug === "string" && isSafeSegment(r.slug)) bookPages.set(r.slug, typeof r.pages === "number" ? r.pages : null);
      }
    }
  }
  const storeDirs = (await dirNames(path.join(root, STORE))).filter(isSafeSegment);
  for (const b of storeDirs) if (!bookPages.has(b)) bookPages.set(b, null);
  for (const l of lists) {
    // Unit VW94 (Q-A 3:17.4): a list folder of phase 2 (book "paired-dataset") holds articles, not books. Its page IDs give no book row.
    // The callers pass only the other lists. This line guards a new caller. The articles show in the grouped row "Phase 2 articles" (lib/phase2-articles.ts).
    if (isPhase2List(l.progress)) continue;
    const pages = obj(l.progress)?.pages;
    if (!Array.isArray(pages)) continue;
    for (const p of pages) {
      const id = obj(p)?.page_id;
      const b = typeof id === "string" ? id.split("/")[0] : "";
      if (b && isSafeSegment(b) && !bookPages.has(b)) bookPages.set(b, null);
    }
  }
  bookPages.delete(PHASE2_BOOK);
  return bookPages;
}

/** The facts of one book. `fresh` reads status.json, request.json, and history.jsonl again, with no cache. Returns the facts and whether status.json exists. */
async function readFacts(root: string, slug: string, pages: number | null, titles: Map<string, string>, lists: ListInput[], ph2: boolean, fresh: boolean): Promise<{ facts: BookFacts; hasStatusFile: boolean }> {
  const dir = path.join(root, STORE, slug);
  const result = await readSharedFacts(root, slug, pages, titles, lists, ph2, fresh);
  const { status } = result.facts;
  // Unit VW135 R3: the count for the grey sentence on the Mac does not go into the snapshot.
  result.facts.criticCount = status?.state === "completed" && typeof status.last_error?.box === "string" && status.last_error.box.startsWith("box-critic.") ? await readCriticCount(dir, fresh) : null;
  return result;
}

/** A link to a failed file must point at a file that exists (VISION 15.24.4.3: "A link opens the file"). */
async function checkErrorFile(root: string, row: MonitorRow): Promise<void> {
  if (row.errorFile && (row.errorFile.split("/").includes("..") || path.isAbsolute(row.errorFile) || !(await exists(path.join(root, row.errorFile))))) row.errorFile = null;
}

export async function loadMonitor(nowMs: number = Date.now()): Promise<MonitorData> {
  const now = nowMs / 1000;
  const empty = (error: string): MonitorData => ({ ok: false, error, generatedAt: now, rows: [], summary: summarize([]), lastListEnd: null, noRun: false });
  let root: string;
  try {
    root = await dataRoot();
    if (!(await fs.stat(root)).isDirectory()) return empty(DATA_ERROR_TEXT);
  } catch {
    return empty(DATA_ERROR_TEXT);
  }
  const { lists, lastListEnd } = await loadLists(root);
  // Unit VW94 (Q-A 3:17.4): the book rows read only the lists that are not of phase 2. Else an older pilot row of an article (18d4ac29) copies the phase 2 state.
  const bookLists = lists.filter((l) => !isPhase2List(l.progress));
  const bookPages = await loadBookSet(root, bookLists);
  const titles = await loadTitles(root);
  const ph2 = await phase2Ready(root);
  const rows: MonitorRow[] = [];
  let statusFiles = 0;
  for (const [slug, pages] of bookPages) {
    const { facts, hasStatusFile } = await readFacts(root, slug, pages, titles, bookLists, ph2, false);
    if (hasStatusFile) statusFiles++;
    const row = buildRow(facts, now);
    await checkErrorFile(root, row);
    row.tries = await readTries(root, row.errorFile); // unit VW135 R4: null when the row has no failed file or the file has no attempts
    if (facts.status && row.key !== "not-started" && row.key !== "unreadable") {
      row.runTimes = await readRunTimes(root, slug, facts.status, row.key);
    }
    rows.push(row);
  }
  // Unit VW91 (round 91), Q-A 3:4.6: the live Phase 2 row. A status.json of the phase 2 store counts as a run record, so the text "No run found" does not show above it [unit default VW91].
  const phase2 = await loadPhase2(root, nowMs, pidAlive);
  // Unit VW94 (Q-A 3:17.4): the grouped row "Phase 2 articles" and the readable names of the phase 2 row. Null when no phase 2 list and no status.json exist.
  const phase2Articles = await loadPhase2Articles(root, lists, phase2?.key === "running" || phase2?.key === "running-pause");
  return { ok: true, error: null, generatedAt: now, rows, summary: summarize(rows), lastListEnd, noRun: lists.length === 0 && statusFiles === 0 && phase2 === null, phase2, phase2Articles };
}

/**
 * One book row for the write routes (unit VW77b1). The state check of a press needs a fresh read, so status.json, request.json, history.jsonl
 * are read again with no cache. Returns null when the slug is not in the book set (the route answers 404).
 * `root` is the data folder and 
 */
export async function loadBookFresh(slug: string, nowMs: number = Date.now()): Promise<{ row: MonitorRow; root: string } | null> {
  const root = await dataRoot();
  const { lists } = await loadLists(root);
  const bookLists = lists.filter((l) => !isPhase2List(l.progress)); // unit VW94, the same rule as loadMonitor
  const bookPages = await loadBookSet(root, bookLists);
  if (!bookPages.has(slug)) return null;
  const titles = await loadTitles(root);
  const { facts } = await readFacts(root, slug, bookPages.get(slug) ?? null, titles, bookLists, await phase2Ready(root), true);
  return { row: buildRow(facts, nowMs / 1000), root };
}
