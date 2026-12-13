import { isTranslatedPage } from "./reader-translated";
import { hasAgentRecord } from "./reader-web";

export interface LiveAdminBook {
  slug: string;
  title: string;
  opens: number | null;
  pages: number | null;
}

// Unit VW173 (Q-A 5:13.4): use only records on the live site. A failed read is not zero.
export function liveAdminBooksOf(
  books: Map<string, string>,
  opens: { book: string }[] | null,
  pages: { item_id: string; page_id: string; n: number; run_id: string }[] | null,
  versions: { page_id: string }[] | null,
): LiveAdminBook[] {
  const openCounts = new Map<string, number>();
  for (const row of opens ?? []) {
    if (books.has(row.book)) openCounts.set(row.book, (openCounts.get(row.book) ?? 0) + 1);
  }
  const pageSets = new Map<string, Set<number>>();
  if (pages !== null && versions !== null) {
    const humanIds = new Set(versions.map((row) => row.page_id));
    for (const row of pages) {
      const n = Number(row.n);
      if (!books.has(row.item_id) || !Number.isInteger(n) || n <= 0) continue;
      if (!isTranslatedPage({ agent: hasAgentRecord({ run_id: String(row.run_id ?? "") }), human: humanIds.has(row.page_id) })) continue;
      const numbers = pageSets.get(row.item_id) ?? new Set<number>();
      numbers.add(n);
      pageSets.set(row.item_id, numbers);
    }
  }
  return [...books].map(([slug, title]) => ({
    slug, title,
    opens: opens === null ? null : openCounts.get(slug) ?? 0,
    pages: pages === null || versions === null ? null : pageSets.get(slug)?.size ?? 0,
  })).sort((a, b) => a.title.localeCompare(b.title) || a.slug.localeCompare(b.slug));
}
