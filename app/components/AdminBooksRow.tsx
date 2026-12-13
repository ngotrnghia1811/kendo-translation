"use client";

import Link from "next/link";
import { useRef, useState, type SyntheticEvent } from "react";
import { NO_ERROR_TEXT, NO_RUNS_TEXT } from "@/lib/book-detail-rules";
import type { AdminBookDetail } from "@/app/api/admin/books/[slug]/route";
import type { MonitorRow } from "@/lib/book-status-rules";
import { jsonViewHref } from "@/lib/json-view";
import { pstDateTimeOrDash } from "@/lib/pst-more";
import BookRunsTable from "./BookRunsTable";
import { BoxText } from "./BoxCode";
import StateLabel from "./StateLabel";

interface Props {
  slug: string;
  title: string;
  status: Pick<MonitorRow, "key" | "label" | "symbol">;
  progress: string;
  openCount: number | null;
}

export default function AdminBooksRow({ slug, title, status, progress, openCount }: Props) {
  const requested = useRef(false);
  const [detail, setDetail] = useState<AdminBookDetail | null>(null);
  const [message, setMessage] = useState("");

  async function load(event: SyntheticEvent<HTMLDetailsElement>) {
    if (!event.currentTarget.open || requested.current) return;
    requested.current = true;
    setMessage("Please wait.");
    try {
      const result = await fetch(`/api/admin/books/${encodeURIComponent(slug)}`, { cache: "no-store" });
      if (!result.ok) throw new Error();
      setDetail(await result.json());
      setMessage("");
    } catch {
      requested.current = false;
      setMessage("Could not read the details. Close the row and try again.");
    }
  }

  const opens = openCount === null ? "Open count not available" : openCount === 0 ? "None open" : openCount === 1 ? "1 run open" : `${openCount} runs open`;
  return (
    <details data-admin-book={slug} onToggle={load} className="min-w-0 rounded border border-line bg-white">
      <summary className="min-h-11 cursor-pointer rounded px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        <span className="inline-flex w-[calc(100%-1.25rem)] min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 align-middle">
          <span className="min-w-0 wrap-anywhere font-semibold">{title}</span>
          <StateLabel row={status} />
          <span className="text-sm text-muted">{progress}</span>
          <span data-admin-book-opens className="ml-auto text-sm font-medium">{opens}</span>
        </span>
      </summary>
      {message ? <p role="status" className="px-3 pb-3 text-sm">{message}</p> : null}
      {detail ? (
        <div className="min-w-0 space-y-4 border-t border-line p-3">
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <div><dt className="font-semibold">Pages done</dt><dd>{detail.pagesDone}</dd></div>
            <div><dt className="font-semibold">Page time</dt><dd>{detail.pageTime}</dd></div>
            <div className="min-w-0 wrap-anywhere">
              <dt className="font-semibold">Last error</dt>
              <dd>
                {detail.lastError ? (
                  <div className="text-red-700">
                    <p><BoxText text={detail.lastError.text} /></p>
                    {detail.lastError.epoch !== null ? <p>Time: {pstDateTimeOrDash(detail.lastError.epoch)}</p> : null}
                    {detail.lastError.file ? <p><a className="underline" href={jsonViewHref(detail.lastError.file)}>File: {detail.lastError.file}</a></p> : null}
                  </div>
                ) : <p className="text-muted">{NO_ERROR_TEXT}</p>}
              </dd>
            </div>
          </dl>
          <div className="min-w-0">
            <h3 className="mb-2 font-semibold">Runs</h3>
            {detail.runs.length ? <BookRunsTable slug={slug} runs={detail.runs} title={title} /> : <p className="text-sm text-muted">{NO_RUNS_TEXT}</p>}
          </div>
          <Link className="text-sm underline" href={`/monitor/${encodeURIComponent(slug)}`} prefetch={false}>Open the full Details page</Link>
        </div>
      ) : null}
    </details>
  );
}
