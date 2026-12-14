import { readBookFlags, readerPageRecords, readerVersionRecords, searchBookFlags, type PageHit, type ReaderHumanVersion } from "./pb";
import { BOOK_FLAG_DEFAULTS, type BookFlags } from "./book-flags";
import { firstLineHit } from "./search-core";
import type { Role } from "./htv-types";
import type { DashWork, ReaderPageRecord } from "./reader-types";

export function searchPageSource(rec: ReaderPageRecord, flags: Readonly<BookFlags> | undefined): ReaderPageRecord {
  if (flags?.ed3 !== false) return rec;
  return { ...rec, rows: rec.rows.map((r) => ({ ...r, ed3: "", edMarks: [] })), extras: rec.extras.map((e) => ({ ...e, en: "" })) };
}

export function searchHumanText(version: ReaderHumanVersion | undefined, flags: Readonly<BookFlags> | undefined): string[] {
  return flags?.human === false ? [] : (version?.rows ?? []).map((r) => r.text).filter(Boolean);
}

const restricted = (flags: Readonly<BookFlags>) => !flags.ed3 || !flags.human;

export async function flagsForBookSearch(token: string, role: Role, work: DashWork): Promise<BookFlags | undefined> {
  if (role !== "reader" || work.kind !== "book") return undefined;
  const flags = await readBookFlags(token, work.slug);
  return restricted(flags) ? flags : undefined;
}

/** The saved search columns include hidden text. Recheck only hits from restricted books before counting them. */
export async function filterBookSearchHits(token: string, role: Role, works: Map<string, DashWork>, hits: PageHit[], folded: string) {
  const flags = new Map<string, Readonly<BookFlags>>();
  if (role !== "reader" || !hits.length) return { hits, flags };
  for (const [book, value] of await searchBookFlags(token)) {
    if (works.get(book)?.kind === "book" && restricted(value)) flags.set(book, value);
  }
  if (!flags.size) return { hits, flags };
  const ids = hits.filter((h) => flags.has(h.itemId)).map((h) => h.pageId);
  const keep = new Set<string>();
  for (let i = 0; i < ids.length; i += 40) {
    const batch = ids.slice(i, i + 40);
    const [recs, versions] = await Promise.all([readerPageRecords(token, batch), readerVersionRecords(token, batch)]);
    for (const rec of recs) {
      const f = flags.get(rec.itemId) ?? BOOK_FLAG_DEFAULTS;
      if (firstLineHit(searchPageSource(rec, f), searchHumanText(versions.get(rec.pageId), f), folded)) keep.add(rec.pageId);
    }
  }
  return { hits: hits.filter((h) => !flags.has(h.itemId) || keep.has(h.pageId)), flags };
}
