import type { LabelKey, StatusFile } from "./book-status-rules";
import { parseUtcIso, pstDateTime } from "./pst";

export interface RunTimes {
  startEpoch: number | null;
  stopEpoch: number | null;
  end: "running" | "stopped" | "completed" | "unknown";
  stopText: string | null;
  pagesThisRun: number | null;
  firstPage: string | null;
  lastPage: string | null;
  pagesDone: number | null;
  pagesTotal: number | null;
}

type HistoryEvent = Record<string, unknown>;

export function parseRunHistory(text: string): HistoryEvent[] {
  const events: HistoryEvent[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const value: unknown = JSON.parse(line);
      if (value && typeof value === "object" && !Array.isArray(value)) events.push(value as HistoryEvent);
    } catch {
      // A broken line does not hide the rest of the history.
    }
  }
  return events;
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function shortPage(value: unknown): string | null {
  return typeof value === "string" ? (/(?:^|\/)(p\d{3,})$/.exec(value)?.[1] ?? null) : null;
}

function reasonText(reason: unknown, text: unknown): string | null {
  if (reason === "pause") return "stopped by Pause";
  if (reason === "ctrl-c") return "stopped by Ctrl-C";
  if (reason === "forward-failure") {
    const details = typeof text === "string" ? /\bpage [\w.-]+\/(p\d{3,}) completed with failures \(([A-Z]+_\d+):/.exec(text) : null;
    return details ? `forward failure on ${details[1]}, box ${details[2]}` : "forward failure";
  }
  return typeof reason === "string" && /^[\w.-]+$/.test(reason) ? reason.replaceAll("-", " ") : null;
}

// Unit VW147 (Q-A 3:16.5): The hover text shows facts from the last start of this phase.
export function deriveRunTimes(events: readonly HistoryEvent[], status: StatusFile, key: LabelKey): RunTimes {
  const matchesPhase = (event: HistoryEvent) => event.phase == null || event.phase === status.phase;
  const startIndex = events.findLastIndex((event) => event.event === "start" && matchesPhase(event));
  const start = events[startIndex];
  const startEpoch = parseUtcIso(start?.utc);
  const pagesDone = count(status.pages_done);
  const from = count(start?.pages_done);
  let stopped: HistoryEvent | undefined;
  let completed: HistoryEvent | undefined;
  let pageEvents = 0;
  for (let i = startIndex + 1; start && i < events.length; i++) {
    const item = events[i];
    if (item.event === "start") break;
    if (!matchesPhase(item)) continue;
    const epoch = parseUtcIso(item.utc);
    if (startEpoch !== null && epoch !== null && epoch < startEpoch) continue;
    if (item.event === "page-done") pageEvents++;
    if (epoch === null) continue;
    if (item.event === "stopped") stopped = item;
    if (item.event === "completed") completed = item;
  }
  const pagesThisRun = !start ? null
    : start.pages_done == null ? pageEvents
    : pagesDone !== null && from !== null ? count(pagesDone - from) : null;
  const result: RunTimes = {
    startEpoch,
    stopEpoch: null,
    end: "unknown",
    stopText: null,
    pagesThisRun,
    firstPage: shortPage(start?.first_page),
    lastPage: pagesThisRun !== null && pagesThisRun > 0 ? shortPage(status.last_accepted_page) : null,
    pagesDone,
    pagesTotal: count(status.pages_total),
  };
  if (key === "running" || key === "running-pause") {
    result.end = "running";
  } else if (key === "unexpected" && !stopped) {
    result.stopText = "no stop event written";
  } else if (key === "stopped" || key === "failure" || key === "completed" || (key === "unexpected" && stopped)) {
    result.end = key === "completed" ? "completed" : "stopped";
    const epoch = parseUtcIso(stopped?.utc ?? (key === "completed" ? completed?.utc : null) ?? status.updated_utc);
    result.stopEpoch = epoch !== null && (startEpoch === null || epoch >= startEpoch) ? epoch : null;
    if (result.end === "stopped") result.stopText = reasonText(stopped?.reason ?? status.stop_reason, stopped?.text ?? status.stop_text);
  }
  return result;
}

function duration(seconds: number): string {
  const min = Math.max(0, Math.floor(seconds / 60));
  return min < 120 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

export function runTimesTitle(rt: RunTimes, now: number, key: LabelKey): string {
  const { startEpoch, stopEpoch, end } = rt;
  let latest = "Latest run: start time not known.";
  if (startEpoch !== null) {
    latest = `Latest run: started ${pstDateTime(startEpoch)}`;
    if (end === "running") {
      const elapsed = Math.max(0, now - startEpoch);
      const time = elapsed >= 7200 ? `about ${Math.round(elapsed / 3600)} h` : duration(elapsed);
      latest += `, still running (${time})`;
    } else if (end === "stopped" || end === "completed") {
      latest += stopEpoch === null ? `, ${end} at an unknown time` : `, ${end} ${pstDateTime(stopEpoch)} (${duration(stopEpoch - startEpoch)})`;
    }
    latest += ".";
  }
  // Unit VW147 tweak (Q-A 3:27.4 "Fix the hover text"): a run of one page shows "(p066)", not "(p066 to p066)".
  const range = rt.pagesThisRun && rt.firstPage && rt.lastPage ? (rt.firstPage === rt.lastPage ? ` (${rt.firstPage})` : ` (${rt.firstPage} to ${rt.lastPage})`) : "";
  const total = rt.pagesDone === null || rt.pagesTotal === null ? "not known" : `${rt.pagesDone} of ${rt.pagesTotal}`;
  return [
    latest,
    ...(key !== "completed" && rt.stopText ? [`Stop reason: ${rt.stopText}.`] : []),
    `Pages done in this run: ${rt.pagesThisRun ?? "not known"}${range}.`,
    `Pages done in total: ${total}.`,
  ].join("\n");
}
