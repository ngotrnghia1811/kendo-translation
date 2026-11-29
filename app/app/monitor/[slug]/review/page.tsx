import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import MarkdownView from "@/components/MarkdownView";
import { RawId } from "@/components/Named";
import { dataRoot } from "@/lib/config";
import { loadBookFresh } from "@/lib/book-status";
import { bookTitle } from "@/lib/books";
import { parseMarkdown } from "@/lib/markdown-lite";
import { monitorEnabled, requireMonitor } from "@/lib/monitor";
import { pstDateTime } from "@/lib/pst";
import { listReviewFiles, readReviewFile, statReviewFile } from "@/lib/review-load";
import { REVIEW_MAIN_FILE, pickReviewFile, reviewHref, sizeMbText } from "@/lib/review-rules";
import { isSafeSegment } from "@/lib/safe-path";

export const dynamic = "force-dynamic";

// Unit VW133 (Q-A 3:143.2 note: "write this into a report md and add a button in that book page so I can view the report on the monitor also.", Q-A 3:144.4 rows 1 to 4):
// the review report of one book, on the Monitor dashboard on this Mac only. Address: /monitor/<book>/review, and ?file=<name>.md for another file of the folder.
// Read only. With the monitor off, the route shows the 404 page (round 58 answer 7), as the other Monitor pages do.
// "Not found" (404) for: a book name that is not safe or not in the book set (the same check as /monitor/<book>), a file name that fails the check
// (`..`, a slash, a backslash, a NUL byte, no .md end, an empty value), and a book with no review folder.
// A name that passes the check but has no file in the folder shows a short line and the list of the files that exist [unit default VW133].
// The tab title names the book by its title, and by the folder name when the book has no title (Q-A 3:17.4).

type SearchParams = { [key: string]: string | string[] | undefined };

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  if (!(await monitorEnabled())) return {};
  const { slug } = await params;
  if (!isSafeSegment(slug)) return {};
  const title = await bookTitle(slug).catch(() => "");
  return { title: `Review report: ${title && title !== slug ? `${title} (${slug})` : slug}` };
}

export default async function BookReviewPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> }) {
  await requireMonitor();
  const { slug } = await params;
  if (!isSafeSegment(slug)) notFound();
  const pick = pickReviewFile((await searchParams).file);
  if (!pick.ok) notFound();
  const found = await loadBookFresh(slug);
  if (!found) notFound();
  const root = await dataRoot();
  const names = await listReviewFiles(root, slug);
  if (names.length === 0) notFound(); // no review folder, or no .md file in it
  const { row } = found;
  const named = row.title !== row.slug;
  const read = await readReviewFile(root, slug, pick.name);
  const sizes = new Map<string, number>();
  for (const n of names) sizes.set(n, (await statReviewFile(root, slug, n))?.bytes ?? 0);
  return (
    <section data-review-page={slug}>
      <Link href={`/monitor/${encodeURIComponent(slug)}`} data-review-back className="text-sm text-muted hover:text-foreground">
        ← Details of {named ? row.title : slug}
      </Link>
      <h1 data-review-heading className="mt-2 mb-1 flex flex-wrap items-baseline gap-x-2 text-xl font-semibold">
        <span>Review report{named ? `: ${row.title}` : ""}</span>
        <RawId>{slug}</RawId>
      </h1>
      <p className="mb-3 text-sm text-muted">
        The review files of this book. They are Markdown files in the book data folder <code className="font-mono">book-store/{slug}/review/</code>. This page only reads them.
      </p>
      {names.length > 1 || !names.includes(pick.name) ? (
        <nav data-review-files aria-label="Review files of this book" className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
          <span className="text-muted">Files:</span>
          {names.map((n) => {
            const current = n === pick.name;
            return (
              <Link
                key={n}
                href={reviewHref(slug, n)}
                data-review-file={n}
                aria-current={current ? "page" : undefined}
                title={`${n}, ${sizeMbText(sizes.get(n) ?? 0)}`}
                className={`rounded border px-2 py-0.5 ${current ? "border-foreground bg-stone-100 font-semibold" : "border-line bg-white hover:bg-stone-50"}`}
              >
                {n}
              </Link>
            );
          })}
        </nav>
      ) : null}
      {read.kind === "ok" ? (
        <>
          <p data-review-meta className="mb-3 text-xs text-muted">
            File <span className="font-mono">{read.info.name}</span>, {sizeMbText(read.info.bytes)}, last changed {pstDateTime(read.info.mtime)}.
          </p>
          <article data-review-body className="rounded border border-line bg-white px-4 py-3 sm:px-6">
            <MarkdownView blocks={parseMarkdown(read.text)} />
          </article>
        </>
      ) : read.kind === "too-large" ? (
        <p data-review-missing role="status" className="rounded border border-line bg-white px-4 py-3 text-sm">
          The file <span className="font-mono">{read.info.name}</span> is {sizeMbText(read.info.bytes)}. This page shows files up to 2 MB only.
        </p>
      ) : (
        <p data-review-missing role="status" className="rounded border border-line bg-white px-4 py-3 text-sm">
          There is no file <span className="font-mono">{pick.name}</span> in the review folder of this book.
          {pick.name === REVIEW_MAIN_FILE ? " Open one of the files above." : ""}
        </p>
      )}
    </section>
  );
}
