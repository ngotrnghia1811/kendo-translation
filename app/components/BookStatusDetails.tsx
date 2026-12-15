import { BoxText } from "./BoxCode";
import { NO_ERROR_TEXT, NO_RUNS_TEXT } from "@/lib/book-detail-rules";
import type { BookStatusRecord } from "@/lib/book-status-snapshot";
import { phaseText } from "@/lib/book-status-rules";
import { pstDateTime } from "@/lib/pst";

export function StatusTime({ stamp }: { stamp: string }) {
  const ms = stamp.endsWith("Z") ? Date.parse(stamp) : NaN;
  return <span className="text-sm text-muted">{Number.isFinite(ms) ? `Status of ${pstDateTime(ms / 1000)}` : "Status time not available"}</span>;
}

/** A failed read is null. An absent record is undefined. */
export function StatusLabel({ status }: { status: BookStatusRecord | null | undefined }) {
  if (status === null) return <span className="text-muted">Not available</span>;
  if (!status) return <span className="text-muted">Status not uploaded yet</span>;
  return <>
    <span><span aria-hidden="true">{status.symbol} </span>{status.label}</span>
    <span className="text-sm text-muted">{status.pages_done < 0 ? status.progress : `${status.progress} translated`}</span>
    <StatusTime stamp={status.snapshot_utc} />
  </>;
}

export default function BookStatusDetails({ status }: { status: BookStatusRecord }) {
  return <div className="min-w-0 space-y-4 border-t border-line p-3">
    <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      <div><dt className="font-semibold">Pages done</dt><dd>{status.progress}</dd></div>
      <div><dt className="font-semibold">Page time</dt><dd>{status.page_time}</dd></div>
      <div className="min-w-0 wrap-anywhere">
        <dt className="font-semibold">Last error</dt>
        <dd>{status.last_error ? <div className="text-red-700">
          <p><BoxText text={status.last_error.text} /></p>
          {status.last_error.epoch !== null ? <p>Time: {pstDateTime(status.last_error.epoch)}</p> : null}
          {status.last_error.file ? <p>File: {status.last_error.file}</p> : null}
        </div> : <p className="text-muted">{NO_ERROR_TEXT}</p>}</dd>
      </div>
    </dl>
    <div className="min-w-0 overflow-x-auto">
      <h3 className="mb-2 font-semibold">Runs</h3>
      {status.runs.length ? <table className="w-full text-sm">
        <thead><tr className="border-b border-line text-left">
          {["Run ID", "Phase", "Pages done", "Prompts at start", "Prompts at end", "Place"].map((name) => <th scope="col" key={name} className="p-2">{name}</th>)}
        </tr></thead>
        <tbody>{status.runs.map((run) => <tr key={run.key} className="border-b border-line align-top">
          <th scope="row" className="p-2 text-left font-medium">{run.runText}</th>
          <td className="p-2">{phaseText(run.phase) ?? "–"}</td>
          <td className="p-2">{run.pagesText}</td>
          <td className="p-2">{run.promptsStart}</td>
          <td className="p-2">{run.promptsEnd}</td>
          <td className="p-2">{run.placeText}</td>
        </tr>)}</tbody>
      </table> : <p className="text-sm text-muted">{NO_RUNS_TEXT}</p>}
    </div>
  </div>;
}
