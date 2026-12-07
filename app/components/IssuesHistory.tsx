"use client";

import { useState } from "react";
import { pstDateTime } from "@/lib/pst";
import { ISSUE_CAUSES, type IssueCause } from "@/lib/issues-causes";
import { HISTORY_BATCH, HISTORY_LIMIT, ISSUE_TOKENS, issueHistoryRows, issueStepsHref, type IssueTry } from "@/lib/issues-rules";

const TOKEN_LABELS = { input: "Input", output: "Output", reasoning: "Reasoning", cache_read: "Cache read", cache_write: "Cache write" };
const chip = (on: boolean) => `min-h-11 rounded border px-3 py-1 text-sm ${on ? "border-tab-on bg-tab-on font-semibold text-tab-on-ink" : "border-line bg-white hover:border-tab-on"}`;

export default function IssuesHistory({ slug, history }: { slug: string; history: IssueTry[] }) {
  const [cause, setCause] = useState<IssueCause | null>(null);
  const [failedOnly, setFailedOnly] = useState(false);
  const [limit, setLimit] = useState(HISTORY_BATCH);
  const { rows, more } = issueHistoryRows(history, cause, failedOnly, limit);
  return (
    <section data-issues-part="history" className="rounded border border-line bg-white p-4">
      <h2 className="text-lg font-semibold">History</h2>
      <p className="my-2 text-sm text-muted">Times show when the call started. The records do not give a time for each try.</p>
      {history.length > 0 ? (
        <>
          <div className="my-3 flex flex-wrap gap-2" aria-label="History filters" role="group">
            {ISSUE_CAUSES.map((name) => (
              <button key={name} type="button" className={chip(cause === name)} aria-pressed={cause === name} onClick={() => { setCause(cause === name ? null : name); setLimit(HISTORY_BATCH); }}>{name}</button>
            ))}
            <button type="button" className={chip(failedOnly)} aria-pressed={failedOnly} onClick={() => { setFailedOnly(!failedOnly); setLimit(HISTORY_BATCH); }}>Failed calls only</button>
          </div>
          {history.length === HISTORY_LIMIT ? <p className="mb-2 text-sm text-muted">History filters use the newest 1,000 failed tries. Counts use all records.</p> : null}
          {rows.length === 0 ? <p className="text-sm text-muted">No failed tries match these filters.</p> : (
            <div className="divide-y divide-line" aria-label="Failed tries">
              <div aria-hidden="true" className="hidden grid-cols-5 gap-2 px-2 py-1 text-xs font-semibold uppercase text-muted md:grid">
                <span>When</span><span>Where</span><span>Card and model</span><span>Cause</span><span>Outcome</span>
              </div>
              {rows.map((row) => (
                <details key={row.id} data-issue-try className="py-1">
                  <summary className="cursor-pointer list-none rounded px-2 py-2 text-sm hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-accent">
                    <span className="grid grid-cols-2 gap-x-2 gap-y-1 md:grid-cols-5">
                      <span className="tabular-nums">{row.epoch === null ? "Time not recorded" : pstDateTime(row.epoch)}</span>
                      <span className="font-mono">{row.page}{row.box ? ` · ${row.box}` : ""}{row.step === null ? "" : ` · Step ${row.step}`}</span>
                      <span className="break-words">{[row.card, row.model].filter(Boolean).join(" · ") || "Not recorded"}</span>
                      <span>{row.cause}</span>
                      <span>{row.outcome}{row.callWaited && row.outcome !== "Waited" ? " · Call waited" : ""}</span>
                    </span>
                  </summary>
                  <div className="space-y-2 bg-stone-50 p-3 text-sm">
                    <p>{row.seconds === null ? "Seconds not recorded" : `${row.seconds} s`}{row.callFailed ? " · Call failed" : ""}</p>
                    <p>Tokens: {ISSUE_TOKENS.filter((key) => row.tokens[key] !== undefined).map((key) => `${TOKEN_LABELS[key]} ${row.tokens[key]}`).join(" · ") || "Not recorded"}</p>
                    <p>{row.error}</p>
                    <a className="font-medium underline" href={issueStepsHref(slug, row.page)}>Steps for {row.page}</a>
                  </div>
                </details>
              ))}
            </div>
          )}
          {more ? <button type="button" className={`${chip(false)} mt-3`} onClick={() => setLimit(limit + HISTORY_BATCH)}>Show more</button> : null}
        </>
      ) : <p className="text-sm text-muted">No failed tries.</p>}
    </section>
  );
}
