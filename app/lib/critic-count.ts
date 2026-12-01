/**
 * Unit VW135 R3, owner change of default D2 (Q-A 3:165.4 "Change D2: add a count"): the grey sentence of a Completed book says how many critic calls failed.
 * Report 20261128-134305-9c8644: "why is this `completed` but have error?"
 * status.json keeps only the LAST error. The count comes from the history file of the book (book-store/<book>/history.jsonl):
 * each page row has the event `page-done` (the page was accepted) or `page-failed` (the page was not accepted), with the number `critic_failures` of its failed critic calls.
 * Pure file: no import, no file read. The reader is lib/book-critic-count.ts. New file on purpose (the dev server keeps old module instances).
 */

export interface CriticCount {
  /** The number of failed critic calls on accepted pages. */
  calls: number;
  /** The number of accepted pages with at least one failed critic call. */
  pages: number;
}

function rec(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/**
 * The count of the failed critic calls of the accepted pages of one book.
 * [unit default VW135] A page counts by its LAST event: a later `page-failed` removes the page, a later `page-done` of a rerun replaces an older one.
 * An event with no text in `page`, or a `critic_failures` that is not a whole number above 0, adds nothing.
 * Returns null when the events are not a list or no accepted page has a failed critic call. The caller then shows the sentence with no count.
 */
export function criticCount(events: unknown): CriticCount | null {
  if (!Array.isArray(events)) return null;
  const last = new Map<string, Record<string, unknown>>();
  for (const raw of events) {
    const e = rec(raw);
    if (!e || typeof e.page !== "string" || e.page === "") continue;
    if (e.event === "page-done" || e.event === "page-failed") last.set(e.page, e);
  }
  let calls = 0;
  let pages = 0;
  for (const e of last.values()) {
    if (e.event !== "page-done") continue;
    const n = e.critic_failures;
    if (typeof n !== "number" || !Number.isInteger(n) || n <= 0) continue;
    calls += n;
    pages += 1;
  }
  return calls > 0 ? { calls, pages } : null;
}

/**
 * The grey sentence of a Completed book. `page` is the short page name of the last error (for example p011) or null, `box` is the box of the last error.
 * With a count: "3 critic calls failed on 2 pages. The pages were accepted. Last failure: p011, box box-critic.ED_0."
 * With no count (no history, or no proof in it): "A critic call failed on p011, box box-critic.ED_0 (page accepted)."
 */
export function criticNoteText(page: string | null, box: string, count: CriticCount | null): string {
  const at = page ?? "a page";
  if (!count) return `A critic call failed on ${at}, box ${box} (page accepted).`;
  const calls = `${count.calls} critic ${count.calls === 1 ? "call" : "calls"} failed`;
  const pages = `${count.pages} ${count.pages === 1 ? "page" : "pages"}`;
  const ok = count.pages === 1 ? "The page was accepted." : "The pages were accepted.";
  return `${calls} on ${pages}. ${ok} Last failure: ${page ?? "a page"}, box ${box}.`;
}
