import Link from "next/link";
import type { BookIssues, HumanCounts } from "@/lib/admin-book-card-rules";
import type { BookStatusRecord } from "@/lib/book-status-snapshot";
import { exactPst } from "@/lib/pst-more";
import BookStatusDetails, { StatusLabel } from "./BookStatusDetails";

interface Props {
  status: BookStatusRecord | null | undefined;
  opens: number | null;
  pages: number | null;
  human: HumanCounts | null;
  issues: BookIssues | null;
}

const card = "mt-4 min-w-0 space-y-2 rounded border border-line bg-white p-4";

export default function AdminBookCards({ status, opens, pages, human, issues }: Props) {
  return <>
    <section className={card}>
      <h2 className="font-semibold">Book data status</h2>
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><StatusLabel status={status} /></p>
      <p className="flex flex-wrap gap-x-3 text-sm"><span>Open runs: {opens ?? "Not available"}</span><span>Pages readers see: {pages ?? "Not available"}</span></p>
      {status ? <BookStatusDetails status={status} /> : null}
    </section>
    <section className={card}>
      <h2 className="font-semibold">Human-translation data</h2>
      {human ? <ul className="text-sm">
        <li>Pages readers see: {human.total}</li>
        <li>Human shown: {human.human}</li>
        <li>Checked: {human.checked}</li>
        <li>Agent text only: {human.agentOnly}</li>
      </ul> : <p className="text-sm text-muted">Not available</p>}
      <Link className="text-sm underline" href="/admin/versions">Open /admin/versions</Link>
    </section>
    <section className={card}>
      <h2 className="font-semibold">Issues of this book</h2>
      {issues ? <>
        <p className="text-sm">Open: {issues.open} · Resolved: {issues.resolved}</p>
        {issues.limit ? <p className="text-sm text-muted">Counts use the first 1000 issues: open ones first, then the newest resolved.</p> : null}
        {issues.newest.length ? <ul className="space-y-2 text-sm">{issues.newest.map((issue) => <li key={issue.id} className="wrap-anywhere border-t border-line pt-2">
          <p>{[...issue.comment].slice(0, 120).join("")}</p>
          <p className="text-muted">{issue.linkName || issue.userName} · {exactPst(issue.created, false) || "(no time)"}</p>
        </li>)}</ul> : null}
      </> : <p className="text-sm text-muted">Not available</p>}
      <Link className="text-sm underline" href="/admin/issues">Open /admin/issues</Link>
    </section>
  </>;
}
