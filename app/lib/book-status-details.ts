import { promises as fs } from "node:fs";
import path from "node:path";
import { archiveRunText, NO_RUN_ID_TEXT, pagesDoneText, promptsCells, type BookRunRow, type LastError } from "./book-detail-rules";
import { obj } from "./book-facts";
import { placeText } from "./book-run-rules";
import { passCounts, type BookRunFacts } from "./book-runs";
import type { MonitorRow } from "./book-status-rules";
import { keptLastErrorText } from "./last-error-kept";
import { parseUtcIso } from "./pst";
import { BOXES, PHASE_NUMBER, pageNumberOf, parseVersionLabel } from "./restart-rules";

type ReadJson = (rel: string) => Promise<unknown>;
type ReadText = (rel: string) => Promise<string | null>;

/** The prompt versions from the first page run. */
export async function usedLabels(folderRel: string | null, readJson: ReadJson): Promise<Record<string, string> | null> {
  if (!folderRel) return null;
  const block = obj(obj(await readJson(`${folderRel}/run.json`))?.prompts);
  if (!block) return null;
  const out: Record<string, string> = {};
  for (const b of BOXES) {
    const v = obj(block[b])?.version;
    if (typeof v === "string") out[b] = v;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** The prompt versions at the end of a run. Ignore pointers of another phase. */
export async function endLabels(dir: string, phase: string | null, readText: ReadText): Promise<Record<string, string> | null> {
  const phaseNum = phase ? (PHASE_NUMBER[phase] ?? null) : null;
  const end: Record<string, string> = {};
  for (const b of BOXES) {
    let text: string | null = null;
    try {
      text = await readText(`${dir}/prompts/${b}/current`);
    } catch {
      text = null;
    }
    const label = text?.trim() ?? "";
    const p = parseVersionLabel(label);
    if (p && (phaseNum === null || p.phase === phaseNum)) end[b] = label;
  }
  return Object.keys(end).length > 0 ? end : null;
}

/** VW77e: use the existing order of readBookRuns. */
export async function loadRunRows(runs: readonly BookRunFacts[], readJson: ReadJson, readText: ReadText): Promise<BookRunRow[]> {
  const out: BookRunRow[] = [];
  for (const r of runs) {
    const dirRel = r.dir;
    const pageDocs = r.pointers
      .map((p) => ({ n: pageNumberOf(p.pageId), folder: p.folder }))
      .filter((p): p is { n: number; folder: string } => p.n !== null && p.folder !== null)
      .sort((a, b) => a.n - b.n);
    const start = pageDocs.length > 0 ? await usedLabels(pageDocs[0].folder, readJson) : null;
    const ended = r.place !== "current" || r.state === "completed";
    const end = ended ? await endLabels(dirRel, r.phase, readText) : null;
    const cells = promptsCells(start, end);
    const { pass, fail, total } = passCounts(r);
    const folder = r.place === "archive" ? path.posix.basename(dirRel) : null;
    const t = r.runId ? archiveRunText(r.runId) : folder ? archiveRunText(folder) : { text: NO_RUN_ID_TEXT, isRunId: false };
    out.push({
      key: `${r.place}:${folder ?? r.runId ?? "none"}`,
      place: r.place,
      placeText: placeText(r.place),
      folder: folder ?? "",
      runText: t.text,
      runIdForm: t.isRunId,
      runId: r.runId,
      noRunIdReason: r.noRunIdReason,
      phase: r.phase,
      pagesDone: r.pagesDone,
      pagesTotal: r.pagesTotal,
      pagesText: pagesDoneText(r.pagesDone, r.pagesTotal),
      promptsStart: cells.start,
      promptsEnd: ended ? cells.end : "The run has not ended",
      passPages: pass,
      failPages: fail,
      totalPages: total,
    });
  }
  return out;
}

/** VW150: the Details view keeps a running book's last critic error. */
export function lastErrorOf(row: MonitorRow, lastError: unknown): LastError | null {
  const stored = obj(lastError);
  const text = row.error || (row.criticNote && (row.key === "running" || row.key === "running-pause") ? keptLastErrorText(stored) : null);
  return text ? { text, file: row.errorFile, epoch: parseUtcIso(stored?.utc) } : null;
}

/** S2 reads only run files that resolve inside its data folder. */
export async function snapshotRunRows(root: string, runs: readonly BookRunFacts[]): Promise<BookRunRow[]> {
  if (runs.length === 0) return [];
  const base = await fs.realpath(root);
  const text: ReadText = async (rel) => {
    try {
      const full = await fs.realpath(path.resolve(base, rel));
      return full.startsWith(base + path.sep) ? await fs.readFile(full, "utf-8") : null;
    } catch {
      return null;
    }
  };
  return loadRunRows(runs, async (rel) => {
    try {
      return JSON.parse(await text(rel) ?? "null");
    } catch {
      return null;
    }
  }, text);
}
