import type { BookRunRow, LastError } from "./book-detail-rules";
import { lastErrorOf } from "./book-status-details";
import { buildRow, progressText, type BookFacts, type GroupName } from "./book-status-rules";

export interface BookStatusRow {
  group: GroupName;
  label: string;
  symbol: string;
  progress: string;
  pagesDone: number | null;
  pagesTotal: number | null;
  pageTime: string;
  lastError: LastError | null;
  runs: BookRunRow[];
}

export interface BookStatusRecord {
  book: string;
  snapshot_utc: string;
  group: GroupName;
  label: string;
  symbol: string;
  progress: string;
  pages_done: number;
  pages_total: number;
  page_time: string;
  last_error: LastError | null;
  runs: BookRunRow[];
}

/** Build the saved row with the Mac rule and the time supplied by S2. */
export function buildBookStatusRow(facts: BookFacts, runs: BookRunRow[], now: number): BookStatusRow {
  const row = buildRow(facts, now);
  return {
    group: row.group, label: row.label, symbol: row.symbol,
    progress: progressText(row), pagesDone: row.pagesDone, pagesTotal: row.pagesTotal,
    pageTime: row.minutes === null ? "–" : `${row.minutes} min`,
    lastError: lastErrorOf(row, facts.status?.last_error), runs,
  };
}

/** PocketBase number fields cannot store null. Use -1 for an unknown count. */
export function bookStatusRecord(book: string, row: BookStatusRow, snapshotUtc: string): BookStatusRecord {
  return {
    book, snapshot_utc: snapshotUtc, group: row.group, label: row.label, symbol: row.symbol, progress: row.progress,
    pages_done: row.pagesDone ?? -1, pages_total: row.pagesTotal ?? -1, page_time: row.pageTime, last_error: row.lastError, runs: row.runs,
  };
}
