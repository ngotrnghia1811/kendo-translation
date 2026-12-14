import Link from "next/link";
import { notFound } from "next/navigation";
import BookFlagCard from "@/components/BookFlagCard";
import { mergeBookFlags } from "@/lib/book-flags";
import { requireAdmin } from "@/lib/htv-session";
import { bookFlagCounts, bookFlagStateOf, catalogInfo } from "@/lib/pb";
import { isSafeSegment } from "@/lib/safe-path";

export const dynamic = "force-dynamic";

export default async function AdminBookPage({ params }: { params: Promise<{ book: string }> }) {
  const { book } = await params;
  const href = `/admin/books/${encodeURIComponent(book)}`;
  const session = await requireAdmin(href);
  if ("down" in session) return <p role="alert" className="text-red-700">{session.down}</p>;
  if (!isSafeSegment(book)) notFound();
  const catalog = (await catalogInfo(session.token, book)).get(book);
  if (catalog?.kind !== "book") notFound();
  const [state, { total, counts }] = await Promise.all([
    bookFlagStateOf(session.token, book).catch(() => ({ flags: mergeBookFlags(null), lastChange: "Could not read what Readers see. Readers see the defaults." })),
    bookFlagCounts(session.token, book),
  ]);
  return <section className="min-w-0">
    <Link href="/admin/books" className="text-sm underline">Books</Link>
    <h1 className="my-3 wrap-anywhere text-2xl font-semibold">{catalog.title || book}</h1>
    <BookFlagCard book={book} initial={state} total={total} counts={counts} />
  </section>;
}
