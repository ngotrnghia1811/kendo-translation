// Unit VW137 (owner pick Q-A 3:164.2 "Own closed fold" and the accepted default D5 of unit VW135, Q-A 3:165.4): the summary line, the tab title and the token line of the
// Monitor dashboard `/` on this Mac count the real rows only. A pilot row does not count.
// Fault found in the live check of 2026-11-30 18:54 PST: the summary line said "4 needs attention" and the tab title said "(5) Monitor dashboard", because the server
// title (app/app/page.tsx, generateMetadata) still read `data.summary`, which counts the pilot row too. One rule in one place: the page and the dashboard both call this file.
// No import of a server file, so the browser can use it. New file on purpose: the dev server keeps old module instances (build-units.md, "Viewer units: app copy").
import { summarize, tabTitle, type MonitorData, type MonitorRow, type MonitorSummary } from "./book-status-rules";
import { splitPilots } from "./pilot-split";

/** The real rows, the pilot rows, and the summary of the real rows. With no pilot row the summary of the data stays as it is (the same object). */
export function realSummary(data: Pick<MonitorData, "rows" | "summary">): { real: MonitorRow[]; pilots: MonitorRow[]; summary: MonitorSummary } {
  const { real, pilots } = splitPilots(data.rows);
  return { real, pilots, summary: pilots.length === 0 ? data.summary : summarize(real) };
}

/** The tab title of the Monitor dashboard: "(N) Monitor dashboard" with N = the real rows in Needs attention. No prefix at 0. */
export function monitorTitle(data: Pick<MonitorData, "rows" | "summary">): string {
  return tabTitle(realSummary(data).summary.counts["Needs attention"]);
}
