import type { Metadata } from "next";
import AdminBooksRow from "@/components/AdminBooksRow";
import LiveAdminBooks from "@/components/LiveAdminBooks";
import { ADMIN_BOOKS_ITEM } from "@/lib/band-rules";
import { BOOK_RUN_SOURCE } from "@/lib/book-run-rules";
import { loadMonitor } from "@/lib/book-status";
import { groupRows, groupShows, progressText, summarize } from "@/lib/book-status-rules";
import { requireAdmin } from "@/lib/htv-session";
import { monitorEnabled } from "@/lib/monitor";
import { listBookStatus, listOpensOfSource, loadLiveAdminBooks } from "@/lib/pb";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: ADMIN_BOOKS_ITEM.label };

export default async function AdminBooksPage() {
  const session = await requireAdmin(ADMIN_BOOKS_ITEM.href);
  if ("down" in session) return <p role="alert" className="text-red-700">{session.down}</p>;
  if (!(await monitorEnabled())) {
    const books = await loadLiveAdminBooks(session.token);
    const status = books === null ? null : await listBookStatus(session.token).catch(() => null);
    return <LiveAdminBooks books={books} status={status} />;
  }

  const data = await loadMonitor();
  const opens = data.ok ? await listOpensOfSource(session.token, BOOK_RUN_SOURCE).catch(() => null) : null;
  const countByBook = new Map<string, number>();
  for (const open of opens ?? []) countByBook.set(open.book, (countByBook.get(open.book) ?? 0) + 1);

  return (
    <section className="min-w-0">
      <h1 className="mb-2 text-2xl font-semibold">{ADMIN_BOOKS_ITEM.label}</h1>
      <p className="text-muted">Every book is listed with its status. Press a row to unfold the details of that book. Readers see the Agent text of an open run only. A change reaches a site after the next S2 run.</p>
      {!data.ok ? <p role="alert" className="mt-4 text-red-700">{data.error}</p> : (
        <>
          <p className="mt-4 text-sm text-muted">{summarize(data.rows).text}</p>
          {opens === null ? <p role="alert" className="mt-2 text-sm text-red-700">Could not read the open runs.</p> : null}
          {groupRows(data.rows).filter(({ group, rows }) => groupShows(group, rows.length)).map(({ group, rows }) => (
            <section key={group} data-admin-books-group={group} className="mt-5 space-y-2">
              <h2 className="text-sm font-semibold text-muted">{group}</h2>
              {rows.map((row) => (
                <AdminBooksRow key={row.slug} slug={row.slug} title={row.title || row.slug}
                  status={{ key: row.key, label: row.label, symbol: row.symbol }}
                  progress={row.pagesDone === null ? progressText(row) : `${progressText(row)} translated`}
                  openCount={opens === null ? null : (countByBook.get(row.slug) ?? 0)} />
              ))}
            </section>
          ))}
        </>
      )}
      <section className="mt-6 rounded border border-line bg-white p-4">
        <h2 className="mb-2 font-semibold">Show on a site</h2>
        <p className="text-sm text-muted">Run S2 in the app folder. Make a dry run first, then add --apply.</p>
        <pre className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm"><code>node scripts/sync-runs.mjs --superuser EMAIL</code></pre>
        <pre className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm"><code>node scripts/sync-runs.mjs --url https://pb-v2.kendotranslation.com --opens-from http://127.0.0.1:8090 --superuser EMAIL --opens-superuser EMAIL2</code></pre>
      </section>
    </section>
  );
}
