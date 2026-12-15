import { promises as fs } from "node:fs";
import path from "node:path";
import { BOOK_STORE as STORE, TRAINING_STORE as PHASE2_BOOK, safeName } from "./book-run-rules";
import { deriveFacts, isFinalListState, runNumberOf, type BookFacts, type ListInput, type MarkFile, type StatusFile } from "./book-status-rules";
import { titleOf } from "./title-of";

// VW176: the Mac and S2 read the same file facts. The caller supplies the data folder.
const LISTS = path.join("pilot-run", "lists");
const BOXES = ["TS", "TL", "ED", "QA"].flatMap((s) => [0, 1, 2, 3].map((l) => `${s}_${l}`));

interface Entry {
  mtimeMs: number;
  size: number;
  ino: number;
  text: string;
  json: { ok: true; value: unknown } | { ok: false };
}
const cache = new Map<string, Entry>();

/** Read a file again only when its modification time, size, or inode changed. */
export async function readCached(file: string, fresh = false): Promise<Entry | null> {
  let st;
  try {
    st = await fs.stat(file);
  } catch {
    cache.delete(file);
    return null;
  }
  if (!st.isFile()) return null;
  const hit = fresh ? undefined : cache.get(file);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size && hit.ino === st.ino) return hit;
  let text: string;
  try {
    text = await fs.readFile(file, "utf-8");
  } catch {
    cache.delete(file);
    return null;
  }
  let json: Entry["json"];
  try {
    json = { ok: true, value: JSON.parse(text) };
  } catch {
    json = { ok: false };
  }
  const e: Entry = { mtimeMs: st.mtimeMs, size: st.size, ino: st.ino, text, json };
  cache.set(file, e);
  return e;
}

export async function readJsonFile(file: string, fresh = false): Promise<"missing" | "bad" | { value: unknown }> {
  const e = await readCached(file, fresh);
  if (!e) return "missing";
  return e.json.ok ? { value: e.json.value } : "bad";
}

export async function exists(file: string): Promise<boolean> {
  try {
    await fs.stat(file);
    return true;
  } catch {
    return false;
  }
}

export async function dirNames(dir: string): Promise<string[]> {
  try {
    const items = await fs.readdir(dir, { withFileTypes: true });
    return items.filter((i) => i.isDirectory()).map((i) => i.name);
  } catch {
    return [];
  }
}

/** Same check as pid_alive in store.py. Signal 0 sends no signal. EPERM means the process exists. */
export function pidAlive(pid: unknown): boolean {
  if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
  return true;
}

export function obj(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

async function runNumberOfBook(bookDir: string, phase: string | null | undefined): Promise<number | null> {
  for (const box of BOXES) {
    const e = await readCached(path.join(bookDir, "prompts", box, "current"));
    if (!e) continue;
    const n = runNumberOf([e.text], phase);
    if (n !== null) return n;
  }
  return null;
}

export async function phase2Ready(root: string): Promise<boolean> {
  for (const box of BOXES) if (!(await exists(path.join(root, STORE, PHASE2_BOOK, "prompts", box, "current")))) return false;
  return true;
}

/** The newest restart-refused event in history.jsonl, or null. */
async function readRefusal(dir: string, fresh: boolean): Promise<BookFacts["refusal"]> {
  const e = await readCached(path.join(dir, "history.jsonl"), fresh);
  if (!e) return null;
  let out: BookFacts["refusal"] = null;
  for (const line of e.text.split("\n")) {
    if (!line.includes("restart-refused")) continue;
    try {
      const v = obj(JSON.parse(line));
      if (v && v.event === "restart-refused") out = { reason: typeof v.reason === "string" ? v.reason : null, requested_utc: typeof v.requested_utc === "string" ? v.requested_utc : null };
    } catch {
      /* skip a broken line */
    }
  }
  return out;
}

/** Pilot lists supply the state of a book with no status.json. */
export async function loadLists(root: string): Promise<{ lists: ListInput[]; lastListEnd: number | null }> {
  const lists: ListInput[] = [];
  let lastListEnd: number | null = null;
  for (const stamp of (await dirNames(path.join(root, LISTS))).filter(safeName)) {
    const dir = path.join(root, LISTS, stamp);
    const p = await readJsonFile(path.join(dir, "progress.json"));
    if (p === "missing" || p === "bad") continue;
    const l = await readJsonFile(path.join(dir, "list.json"));
    const s = await readJsonFile(path.join(dir, "list-summary.json"));
    lists.push({
      stamp,
      progress: p.value,
      list: typeof l === "string" ? null : l.value,
      summary: typeof s === "string" ? null : s.value,
      pauseExists: await exists(path.join(dir, "PAUSE")),
    });
    const prog = obj(p.value);
    const state = typeof prog?.state === "string" ? prog.state : "";
    const upd = typeof prog?.updated_epoch === "number" ? prog.updated_epoch : null;
    if (upd !== null && isFinalListState(state) && (lastListEnd === null || upd > lastListEnd)) lastListEnd = upd;
  }
  return { lists, lastListEnd };
}

/** Read the status, mark, and related files of one book. */
export async function readFacts(root: string, slug: string, pages: number | null, titles: Map<string, string>, lists: ListInput[], ph2: boolean, fresh: boolean): Promise<{ facts: BookFacts; hasStatusFile: boolean }> {
  const dir = path.join(root, STORE, slug);
  const rel = `${STORE}/${slug}/status.json`;
  const sf = await readJsonFile(path.join(dir, "status.json"), fresh);
  const statusUnreadable = sf === "bad" || (typeof sf !== "string" && obj(sf.value) === null);
  const status = typeof sf === "string" || statusUnreadable ? null : (obj(sf.value) as StatusFile);
  const mf = await readJsonFile(path.join(dir, "request.json"), fresh);
  const markUnreadable = mf === "bad" || (typeof mf !== "string" && obj(mf.value) === null);
  const mark = typeof mf === "string" || markUnreadable ? null : (obj(mf.value) as MarkFile);
  const facts: BookFacts = {
    slug,
    title: titleOf(titles, slug),
    bookPages: pages ?? (typeof status?.book_pages === "number" && status.book_pages > 0 ? status.book_pages : null),
    status,
    statusUnreadable,
    statusFile: rel,
    pauseExists: await exists(path.join(dir, "PAUSE")),
    mark,
    markUnreadable,
    pidAlive: status ? pidAlive(status.pid) : false,
    runNumber: status ? await runNumberOfBook(dir, status.phase) : null,
    derived: status || statusUnreadable ? null : deriveFacts(slug, lists),
    phase2Ready: ph2,
    refusal: mark?.action === "restart" ? await readRefusal(dir, fresh) : null,
  };
  return { facts, hasStatusFile: sf !== "missing" };
}
