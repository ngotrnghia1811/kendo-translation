"use client";
import Link from "next/link";
import type { Role } from "@/lib/htv-types";
import { LINK_BAR_TEXT } from "@/lib/view-link";

// Unit VW157 (Q-A 3:41.2): use the Reader toolbar shape without the top band colors.
const BAR_BUTTON = "inline-flex min-h-[44px] items-center rounded border border-line px-2.5 py-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:h-9 md:min-h-0";
const OPEN_PAGE = " border-tab-on bg-tab-on font-semibold text-tab-on-ink";

// Bar of the reader pages (unit RC1, round 63). The reader pages are for reading only.
// Unit VW144 step a (plan item P73; owner visual issue c5gnturf5v60pbu; Q-A 3:191.5 rows S2 and S3, Q-A 3:192.3 rows R2 to R4): the role links (Human translation, Readers, Human versions,
// Visual issues, Links), the name with the role, the button Sign out and the select View as moved into the top band (components/Nav.tsx). The props stay, so no page needs a change.
// What stays are the links of the reading itself: All books, Book page, Search, Dictionary. Unit VW105 (Q-A 3:60.4 row 1): `onProfile` marks the profile page: "All books" is then a link.
// Unit VW120 (Q-A 3:107.5 row 9): for a visitor of a view-only link (`linkVisitor`) the bar shows "View-only link" at the right: no profile link, no Sign out.
// Unit VW124 (Q-A 3:117.4 row 1): the link "Search" (to /search) sits in the bar of every reader page, also for a visitor of a view-only link. `onSearch` marks the search page.
// Unit VW126 (Q-A 3:116.8 "a kendo dict web page (for all roles)"): the link "Dictionary" (to /dictionary) sits next to "Search" for every role. `onDictionary` marks the dictionary page.
// Unit VW149 (Q-A 3:19.2 RV5): onBook keeps All books a link on the Book screen and on the offline copy list.
// Unit VW158 (Q-A 3:43.2): no item is open on the admin pages.
export default function ReaderBar({ backHref, onBook = false, onProfile = false, onSearch = false, onDictionary = false, linkVisitor = false, noItemOpen = false }: { name?: string; email?: string; role?: Role; approved?: boolean; backHref?: string; onBook?: boolean; onProfile?: boolean; onSearch?: boolean; onDictionary?: boolean; linkVisitor?: boolean; noItemOpen?: boolean }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line pb-2 text-sm" data-reader-bar>
      <nav aria-label="Reader links" className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Link href="/read" className={BAR_BUTTON + (backHref || onBook || onProfile || onSearch || onDictionary || noItemOpen ? "" : OPEN_PAGE)}>
          All books
        </Link>
        {backHref ? (
          <Link href={backHref} className={BAR_BUTTON}>
            Book page
          </Link>
        ) : null}
        <Link href="/search" className={BAR_BUTTON + (onSearch ? OPEN_PAGE : "")} aria-current={onSearch ? "page" : undefined} data-search-link>
          Search
        </Link>
        <Link href="/dictionary" className={BAR_BUTTON + (onDictionary ? OPEN_PAGE : "")} aria-current={onDictionary ? "page" : undefined} data-dictionary-link>
          Dictionary
        </Link>
      </nav>
      {linkVisitor ? (
        <span data-user data-link-visitor>
          {LINK_BAR_TEXT}
        </span>
      ) : null}
    </div>
  );
}
