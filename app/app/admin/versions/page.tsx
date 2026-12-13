import type { Metadata } from "next";
import AdminVersionList from "@/components/AdminVersionList";
import AdminVersionPanel from "@/components/AdminVersionPanel";
import ReaderBar from "@/components/ReaderBar";
import { requireAdmin } from "@/lib/htv-session";
import { adminMarks, readerAllPages } from "@/lib/pb";
import { isSafeSegment } from "@/lib/safe-path";
import { bookTitlesOf } from "@/lib/htv-book-titles";
import { groupVersionPages, versionListSummary } from "@/lib/version-list-rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Human versions (admin)" };

// Admin page of the human versions and the page checks (unit RC1, round 63 answer 6). Only the admin role opens it.
// The list groups pages by book. The panel shows saved versions of the page in the address (?page=slug/pNNN).
export default async function AdminVersionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const raw = (Array.isArray(q.page) ? q.page[0] : q.page) ?? null;
  const s = await requireAdmin("/admin/versions");
  if ("down" in s) return <p role="alert" className="text-red-700">{s.down}</p>;
  const pages = await readerAllPages(s.token);
  const marks = await adminMarks(s.token);
  const titles = await bookTitlesOf(s.token, [...new Set(pages.map((p) => p.pageId.split("/")[0]))]);
  const groups = groupVersionPages(pages, titles, marks);
  const m = typeof raw === "string" ? /^([^/]+)\/(p\d+)$/.exec(raw) : null;
  const selected = m && isSafeSegment(m[1]) && pages.some((p) => p.pageId === raw) ? raw : null;
  return (
    <>
      <ReaderBar name={s.user.name} email={s.user.email} role={s.user.role} approved={s.user.approved} noItemOpen />
      <header className="mb-5 space-y-2">
        <h1 className="text-2xl font-semibold">Human versions and page checks</h1>
        <p className="text-sm">Choose a page to read its saved human versions, show one to readers, or mark the page as checked by a person.</p>
        <p className="text-sm text-muted">{versionListSummary(groups)}</p>
      </header>
      <div className="flex flex-col gap-6 md:flex-row">
        <AdminVersionList groups={groups} selected={selected} />
        {selected ? (
          <div className="min-w-0 flex-1 wrap-anywhere max-md:order-first">
            <a href="#version-pages" className="mb-3 inline-flex items-center rounded px-2 text-sm font-medium text-accent underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-md:min-h-11 md:hidden">Choose another page</a>
            <AdminVersionPanel key={selected} pageId={selected} bookTitle={titles[selected.split("/")[0]] ?? ""} />
          </div>
        ) : pages.length > 0 ? <p className="min-w-0 flex-1 text-sm text-muted">Choose a page in the list.</p> : null}
      </div>
    </>
  );
}
