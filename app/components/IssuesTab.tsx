import { pstDateTime } from "@/lib/pst";
import { ISSUE_LEVELS, ISSUE_OUTCOMES, issueStepsHref, type BookIssues, type IssueStop } from "@/lib/issues-rules";
import IssuesHistory from "./IssuesHistory";

const box = "rounded border border-line bg-white p-4";
const head = "bg-stone-50 text-left text-xs font-semibold uppercase text-muted";
const field = "px-2 py-1.5";

function Stop({ stop }: { stop: IssueStop }) {
  return (
    <div className="text-sm">
      <p><span className="font-semibold">{stop.reason}</span> · {stop.epoch === null ? "Time not recorded" : pstDateTime(stop.epoch)}{stop.afterPage ? ` · After ${stop.afterPage}` : " · Page not recorded"}</p>
      <p className="text-muted">{stop.text}</p>
    </div>
  );
}

export default function IssuesTab({ slug, issues }: { slug: string; issues: BookIssues | null }) {
  if (!issues) return <p className="text-sm text-muted">The issue files are not available.</p>;
  const anyIssue = issues.currentStop || issues.earlierStops.length || issues.causes.length || issues.pages.length;
  return (
    <div data-book-issues className="space-y-4">
      {issues.fileProblems.map(({ file, count }) => <p key={file} className="text-sm text-muted">Could not read {file}{count > 1 ? ` (${count} files)` : ""}.</p>)}
      {!anyIssue ? <p className="text-sm text-muted">No issues recorded for this book.</p> : (
        <>
          <section data-issues-part="stops" className={box}>
            <h2 className="mb-2 text-lg font-semibold">Stops</h2>
            <h3 className="text-sm font-semibold">Current stop</h3>
            {issues.currentStop ? <Stop stop={issues.currentStop} /> : <p className="text-sm text-muted">No current stop.</p>}
            <h3 className="mt-3 text-sm font-semibold">Earlier stops</h3>
            {issues.earlierStops.length ? <ul className="space-y-2">{issues.earlierStops.map((stop, i) => <li key={i}><Stop stop={stop} /></li>)}</ul> : <p className="text-sm text-muted">No earlier stops.</p>}
          </section>
          <section data-issues-part="counts" className={box}>
            <h2 className="mb-2 text-lg font-semibold">Cause and card</h2>
            {issues.causes.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" aria-label="Counts by cause and card">
                  <thead className={head}><tr><th scope="col" className={field}>Cause</th><th scope="col" className={field}>Card</th><th scope="col" className={field}>Failed tries</th><th scope="col" className={field}>Outcomes</th></tr></thead>
                  <tbody>{issues.causes.map((row) => (
                    <tr key={`${row.cause}:${row.card ?? ""}`} className="border-t border-line align-top">
                      <th scope="row" className={`${field} text-left font-medium`}>{row.cause}</th>
                      <td className={field}>{row.card ?? "Not recorded"}</td>
                      <td className={`${field} tabular-nums`}>{row.failedTries}</td>
                      <td className={field}>{ISSUE_OUTCOMES.flatMap((outcome) => row.outcomes[outcome] ? [`${outcome}: ${row.outcomes[outcome]}`] : []).join(" · ")}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="text-sm text-muted">No failed tries.</p>}
            <h3 className="mb-2 mt-4 text-sm font-semibold">Counts by level</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums" aria-label="Counts by level">
                <thead className={head}><tr><th scope="col" className={field}>Level</th><th scope="col" className={field}>Calls</th><th scope="col" className={field}>Tries</th><th scope="col" className={field}>Failed tries</th><th scope="col" className={field}>Failed calls</th></tr></thead>
                <tbody>{ISSUE_LEVELS.filter((level) => level !== "Other roles" || issues.levels[level].calls > 0).map((level) => {
                  const n = issues.levels[level];
                  return <tr key={level} className="border-t border-line"><th scope="row" className={`${field} text-left font-medium`}>{level}</th><td className={field}>{n.calls}</td><td className={field}>{n.tries}</td><td className={field}>{n.failedTries}</td><td className={field}>{n.failedCalls}</td></tr>;
                })}</tbody>
              </table>
            </div>
          </section>
          <IssuesHistory slug={slug} history={issues.history} />
          <section data-issues-part="pages" className={box}>
            <h2 className="mb-2 text-lg font-semibold">Pages with an issue</h2>
            {issues.pages.length ? <ul className="divide-y divide-line text-sm">{issues.pages.map((page) => (
              <li key={page.page} className="flex flex-wrap gap-x-4 gap-y-1 py-2">
                <a className="font-mono font-medium underline" href={issueStepsHref(slug, page.page)} aria-label={`Steps for ${page.page}`}>{page.page}</a>
                {page.fail ? <strong>FAIL</strong> : null}
                {page.tries || page.failedCalls ? <span className="text-muted">{page.tries} failed {page.tries === 1 ? "try" : "tries"} · {page.failedCalls} failed {page.failedCalls === 1 ? "call" : "calls"}</span> : !page.fail ? <span className="text-muted">Issue in the page summary</span> : null}
              </li>
            ))}</ul> : <p className="text-sm text-muted">No pages with an issue.</p>}
          </section>
        </>
      )}
    </div>
  );
}
