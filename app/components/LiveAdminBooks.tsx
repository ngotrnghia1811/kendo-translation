import Link from "next/link";
import { ADMIN_BOOKS_ITEM } from "@/lib/band-rules";
import type { LiveAdminBook } from "@/lib/live-admin-books";

export default function LiveAdminBooks({ books }: { books: LiveAdminBook[] | null }) {
  return (
    <section className="min-w-0">
      <h1 className="mb-2 text-2xl font-semibold">{ADMIN_BOOKS_ITEM.label}</h1>
      <p className="text-muted">Open and Close stay on this Mac. S2 does not copy open records from this Mac to the live site.</p>
      <p className="mt-2 text-muted">The Open runs column counts only records on the live site. A book can show pages with no open runs on the live site.</p>
      {books === null ? <p role="alert" className="mt-4 text-red-700">Could not read the live books.</p>
        : books.length === 0 ? <p className="mt-4 text-muted">No books on the live site.</p>
          : (
            <table className="mt-4 w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left">
                  <th scope="col" className="p-2">Book</th>
                  <th scope="col" className="p-2 text-right">Open runs</th>
                  <th scope="col" className="p-2 text-right">Pages readers see</th>
                </tr>
              </thead>
              <tbody>
                {books.map(({ slug, title, opens, pages }) => (
                  <tr key={slug} className="border-b border-line">
                    <th scope="row" className="wrap-anywhere p-2 text-left font-medium"><Link className="underline" href={`/admin/books/${encodeURIComponent(slug)}`}>{title}</Link></th>
                    <td className="p-2 text-right tabular-nums">{opens ?? "Not available"}</td>
                    <td className="p-2 text-right tabular-nums">{pages ?? "Not available"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
    </section>
  );
}
