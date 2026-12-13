"use client";

import Link from "next/link";
import { useState } from "react";
import { filterVersionBooks, type VersionBook } from "@/lib/version-list-rules";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export default function AdminVersionList({ groups, selected }: { groups: VersionBook[]; selected: string | null }) {
  const [query, setQuery] = useState("");
  const visible = filterVersionBooks(groups, query);

  return (
    <nav id="version-pages" tabIndex={-1} aria-label="Pages with reader text" className="min-w-0 space-y-3 md:w-80 md:shrink-0" data-version-pages>
      {groups.length === 0 ? (
        <p className="text-sm text-muted">No page has reader text yet. A page appears here after S2 copies an open run.</p>
      ) : (
        <>
          <div className="rounded border border-line bg-white p-3">
            <label htmlFor="version-page-search" className="block text-sm font-semibold">Find a book or a page number</label>
            <input id="version-page-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} className={`mt-2 w-full rounded border border-line bg-white px-2 py-1.5 text-sm max-md:min-h-11 ${focusRing}`} />
          </div>
          {visible.length === 0 ? <p className="text-sm text-muted">No page matches.</p> : null}
          {visible.map((book) => (
            <section key={book.bookId} className="rounded border border-line bg-white p-3">
              <h2 className="mb-2 wrap-anywhere text-sm font-semibold">{`${book.title} (${book.pageCount} ${book.pageCount === 1 ? "page" : "pages"})`}</h2>
              <ul className="divide-y divide-line text-sm">
                {book.pages.map((page) => (
                  <li key={page.pageId}>
                    <Link
                      href={`/admin/versions?page=${encodeURIComponent(page.pageId)}`}
                      aria-current={selected === page.pageId ? "page" : undefined}
                      className={`flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-stone-100 max-md:min-h-11 ${focusRing}${selected === page.pageId ? " bg-stone-200 font-semibold" : ""}`}
                    >
                      <span className="min-w-0 wrap-anywhere" title={`Page ID ${page.pageId}`} data-version-page-name>{page.label}</span>
                      <span className="flex shrink-0 flex-wrap justify-end gap-x-2 text-xs text-muted">
                        {page.statuses.map((status) => <span key={status}>{status}</span>)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </nav>
  );
}
