"use client";
import { useEffect, useState } from "react";
import type { MonitorData, GroupName } from "@/lib/book-status-rules";
import { NO_RUN_TEXT, agoText, emptyLine, groupRows, groupShows } from "@/lib/book-status-rules";
// Unit VW135 R1 (Q-A 3:164.2 "Own closed fold"): the pilot rows leave the six groups and the counts. They sit in their own closed fold at the end.
import { monitorTitle, realSummary } from "@/lib/monitor-summary"; // unit VW137: the same rule as the server title
import PilotFold from "./PilotFold";
import { pstClockSeconds } from "@/lib/format";
import { allBooksText } from "@/lib/tokens-view";
// Unit VW127 (Q-A 3:122.4 rows 4 and 6): the update time in green, its age and the counts in bold. The texts stay the same.
import { HlDuration, HlNumberParts, HlText, HlTime } from "./HlSpan";
import { useLive } from "./useLive";
import { useGroupOpen } from "./monitor-open-store";
import BookRow from "./BookRow";
import Phase2Row from "./Phase2Row";
import Phase2Articles from "./Phase2Articles";
import { runningGroupNote } from "@/lib/phase2-articles";
// Unit VW99 (round 91), Q-A 3:27.3 and D1, D2 of Q-A 3:28.3: tabs "Phase 2 run | Books". The title, the update time, the button Refresh
// and the banners stay above the tabs. The one poll of the page feeds both tabs, as before.
import { Tabs } from "./Tabs";
import { DASHBOARD_TABS, dashboardDefaultTab } from "@/lib/tabs";

// Unit VW77a (round 80), VISION-viewer 15.24.4: the Monitor dashboard "/" on this Mac. It shows one row per book, in six groups.
// Unit VW77b1 (round 81) adds the buttons (components/RowButtons.tsx). A press reads the rows again at once (refresh), so a new mark shows within one poll.
// Unit VW77b2 (round 82) adds Restart and Clear mark. Unit VW77c (round 86) adds the link Details on each row (components/BookRow.tsx).
// Still no Run settings page (unit VW77d).
const GROUP_SYMBOL: Record<GroupName, string> = {
  "Needs attention": "▲",
  "Waiting for a run": "◇",
  Running: "●",
  Stopped: "■",
  Completed: "✓",
  "Not started": "○",
};

// [unit default VW77a] The page polls every 3 s while the tab is visible, with or without a live row, so a new mark and a start show without a click.
// VISION 15.24.4.6 polls only while a row runs. Other option: poll only then and use the button Refresh.
const POLL_BANNER_AFTER = 3;

function Group({ group, rows, data, now, onChanged }: { group: GroupName; rows: ReturnType<typeof groupRows>[number]["rows"]; data: MonitorData; now: number; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useGroupOpen(group);
  // Unit VW94 (Q-A 3:17.4): the phase 2 articles give no book row. While the phase 2 run runs, the empty group Running says where the run shows.
  const note = group === "Running" && rows.length === 0 ? runningGroupNote(data.phase2?.key) : null;
  const empty = rows.length === 0 ? (note ?? emptyLine(group, data.lastListEnd, now)) : null;
  return (
    <details
      data-group={group}
      open={open}
      onToggle={(e) => {
        if (e.currentTarget.open !== open) setOpen(e.currentTarget.open);
      }}
      className="mb-4 rounded border border-line bg-white"
    >
      <summary className="cursor-pointer rounded-t bg-section px-3 py-2 font-semibold text-section-ink">
        <span aria-hidden="true">{GROUP_SYMBOL[group]}</span> {group} ({rows.length})
      </summary>
      {empty ? <p className="px-3 pb-2 text-sm text-muted">{empty}</p> : null}
      {rows.length > 0 ? (
        <ul className="border-t border-line">
          {rows.map((r) => (
            <BookRow key={r.slug} row={r} now={now} onChanged={onChanged} />
          ))}
        </ul>
      ) : null}
    </details>
  );
}

export default function MonitorDashboard({ initial }: { initial: MonitorData }) {
  const { data, refresh, failures } = useLive<MonitorData>("/api/monitor/books", initial, () => true);
  // The clock of the page. The relative times ("21 h ago") update every 30 s with no request (VISION 15.24.4.6).
  const [tick, setTick] = useState(initial.generatedAt);
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now() / 1000), 30_000);
    return () => clearInterval(id);
  }, []);
  const now = Math.max(tick, data.generatedAt);
  // Unit VW135 R1: the six groups, the summary line, the tab title and the token line count the real rows only. Unit VW137: realSummary() is the same rule as the server title (app/app/page.tsx).
  const { real, pilots, summary } = realSummary(data);
  const needs = summary.counts["Needs attention"]; // the live announcement of the count (data-needs-live)
  // The tab title: the same function as the server title. A pilot row does not count.
  const title = monitorTitle(data);
  useEffect(() => {
    document.title = title;
  }, [title]);
  const groups = groupRows(real);
  return (
    <section data-monitor-dashboard>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-xl font-semibold">Monitor dashboard</h1>
        <span data-updated className="text-sm text-muted">
          Updated <HlTime>{pstClockSeconds(data.generatedAt)}</HlTime> (<HlDuration>{agoText(data.generatedAt, now, true)}</HlDuration>)
        </span>
        <button type="button" onClick={() => void refresh()} className="rounded border border-line px-2.5 py-1 text-sm text-foreground">
          Refresh
        </button>
      </div>
      {failures >= POLL_BANNER_AFTER ? (
        <p role="alert" data-poll-banner className="mb-3 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">
          The Viewer server does not answer. This page shows the data from {pstClockSeconds(data.generatedAt)}.
        </p>
      ) : null}
      {!data.ok ? (
        <p role="alert" data-data-error className="text-red-700">
          {data.error}
        </p>
      ) : (
        <>
          {/* VISION 15.24.4.7: the summary line announces a change of the count of Needs attention only. It stays above the tabs. */}
          <span role="status" aria-live="polite" className="sr-only" data-needs-live>
            {needs} {needs === 1 ? "book needs" : "books need"} attention
          </span>
          <Tabs label="Parts of the Monitor dashboard" idBase="monitor" tabs={DASHBOARD_TABS} fallback={dashboardDefaultTab(initial.phase2?.key)}>
            {(open) =>
              open === "phase2" ? (
                <>
                  {/* Unit VW91 (round 91), Q-A 3:4.6: the live Phase 2 row. It shows the old fixed line when the store has no status.json. It refreshes with the same poll as the rows. */}
                  <Phase2Row view={data.phase2} now={now} articles={data.phase2Articles} />
                  {/* Unit VW94 (round 91), Q-A 3:17.4 "One grouped row": the 40 phase 2 articles below the phase 2 row, closed at the first paint. */}
                  <Phase2Articles view={data.phase2Articles} />
                </>
              ) : (
                <>
                  <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <p data-monitor-summary className="text-sm">
                      <HlNumberParts text={summary.text} />
                    </p>
                    {/* Unit VW93 (Q-A 3:15.2, 3:15.3): input / output tokens of all books in place of the model cost. No dollar amount shows. */}
                    <p data-monitor-tokens className="text-sm text-muted">
                      <HlText text={allBooksText(summary.tokens)} />
                    </p>
                  </div>
                  {data.noRun ? (
                    <p data-no-run className="mb-4 text-muted">
                      {NO_RUN_TEXT}
                    </p>
                  ) : null}
                  {groups
                    .filter((g) => groupShows(g.group, g.rows.length))
                    .map((g) => (
                      <Group key={g.group} group={g.group} rows={g.rows} data={data} now={now} onChanged={refresh} />
                    ))}
                  {pilots.length > 0 ? <PilotFold rows={pilots} now={now} onChanged={refresh} /> : null}
                </>
              )
            }
          </Tabs>
        </>
      )}
    </section>
  );
}
