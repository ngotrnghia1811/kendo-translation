import { pageNumberText } from "./readable-names";

type VersionStatus = "Human shown" | "Checked" | "Agent text only";

interface VersionPage {
  pageId: string;
  label: string;
  statuses: VersionStatus[];
}

export interface VersionBook {
  bookId: string;
  title: string;
  pageCount: number;
  pages: VersionPage[];
}

type Marks = Record<"chosen" | "checked", Pick<ReadonlySet<string>, "has">>;

export function groupVersionPages(
  pages: readonly { pageId: string }[],
  titles: Readonly<Record<string, string>>,
  marks: Marks,
): VersionBook[] {
  const books = new Map<string, VersionBook>();
  for (const { pageId } of pages) {
    const bookId = pageId.split("/")[0];
    let book = books.get(bookId);
    if (!book) {
      book = { bookId, title: (Object.hasOwn(titles, bookId) && titles[bookId]) || bookId, pageCount: 0, pages: [] };
      books.set(bookId, book);
    }
    const statuses: VersionStatus[] = [];
    if (marks.chosen.has(pageId)) statuses.push("Human shown");
    if (marks.checked.has(pageId)) statuses.push("Checked");
    if (statuses.length === 0) statuses.push("Agent text only");
    const label = pageNumberText(pageId).replace(/^page /, "Page ");
    book.pages.push({ pageId, label, statuses });
    book.pageCount++;
  }
  return [...books.values()];
}

export function filterVersionBooks(books: VersionBook[], query: string): VersionBook[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return books;
  const pageNumber = /^p?0*(\d+)$/.exec(needle)?.[1];
  return books.flatMap((book) => {
    if (book.title.toLowerCase().includes(needle) || book.bookId.toLowerCase().includes(needle)) return [book];
    const pages = book.pages.filter((page) => pageNumber !== undefined && page.label === `Page ${pageNumber}`);
    return pages.length ? [{ ...book, pages }] : [];
  });
}

export function versionListSummary(books: readonly VersionBook[]): string {
  let total = 0;
  let shown = 0;
  let checked = 0;
  for (const book of books) {
    for (const page of book.pages) {
      total++;
      if (page.statuses.includes("Human shown")) shown++;
      if (page.statuses.includes("Checked")) checked++;
    }
  }
  return `${total} ${total === 1 ? "page" : "pages"} in ${books.length} ${books.length === 1 ? "book" : "books"}. ${shown} with a human version shown. ${checked} checked by a person.`;
}
