import Link from "next/link";
import { ADMIN_BOOKS_ITEM } from "@/lib/band-rules";
import { GROUPS, groupShows } from "@/lib/book-status-rules";
import type { BookStatusRecord } from "@/lib/book-status-snapshot";
import type { LiveAdminBook } from "@/lib/live-admin-books";
import BookStatusDetails, { StatusLabel } from "./BookStatusDetails";

export default function LiveAdminBooks({ books, status }: { books: LiveAdminBook[] | null; status: BookStatusRecord[] | null }) {
  const byBook = new Map((status ?? []).map((row) => [row.book, row]));
  const groups = GROUPS.map((group) => ({ group, books: (books ?? []).filter((book) => (byBook.get(book.slug)?.group ?? "Not started") === group) }));
  const summary = groups.map(({ group, books }) => `${books.length} ${group.toLowerCase()}`).join(" · ");
  const row = ({ slug, title, opens, pages }: LiveAdminBook) => {
    const record = status === null ? null : byBook.get(slug);
    return <details key={slug} data-admin-book={slug} className="min-w-0 rounded border border-line bg-white">
      <summary className="min-h-11 cursor-pointer rounded px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        <span className="inline-flex w-[calc(100%-1.25rem)] min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 align-middle">
          <Link className="min-w-0 wrap-anywhere font-semibold underline" href={`/admin/books/${encodeURIComponent(slug)}`}>{title}</Link>
          <StatusLabel status={record} />
          <span className="ml-auto text-sm">Open runs: {opens ?? "Not available"}</span>
          <span className="text-sm">Pages readers see: {pages ?? "Not available"}</span>
        </span>
      </summary>
      {record ? <BookStatusDetails status={record} /> : <div className="border-t border-line p-3 text-sm"><StatusLabel status={record} /></div>}
    </details>;
  };
  return (
    <section className="min-w-0">
      <h1 className="mb-2 text-2xl font-semibold">{ADMIN_BOOKS_ITEM.label}</h1>
      <p className="text-muted">Open and Close stay on this Mac. S2 does not copy open records from this Mac to the live site.</p>
      <p className="mt-2 text-muted">The Open runs column counts only records on the live site. A book can show pages with no open runs on the live site.</p>
      <p className="mt-2 text-muted">Status of each book as of its last S2 upload, in PST.</p>
      {books === null ? <p role="alert" className="mt-4 text-red-700">Could not read the live books.</p>
        : books.length === 0 ? <p className="mt-4 text-muted">No books on the live site.</p>
          : status === null ? <div className="mt-4 space-y-2">{books.map(row)}</div> : <>
            <p className="mt-4 text-sm text-muted">{summary}</p>
            {groups.filter(({ group, books }) => books.length > 0 && groupShows(group, books.length)).map(({ group, books }) => (
              <section key={group} data-admin-books-group={group} className="mt-5 space-y-2">
                <h2 className="text-sm font-semibold text-muted">{group}</h2>
                {books.map(row)}
              </section>
            ))}
          </>}
    </section>
  );
}
