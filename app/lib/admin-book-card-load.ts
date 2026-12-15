import "server-only";
import { humanCountsOf, issuesOfBook } from "./admin-book-card-rules";
import { adminMarks, listOpensOfBook, readerAllPages } from "./pb";
import { OPEN_SOURCES } from "./reader-opens-rule";
import { listIssues } from "./visual-issues";

export async function loadBookOpenCount(token: string, book: string) {
  const opened = await Promise.all(OPEN_SOURCES.map((source) => listOpensOfBook(token, source, book)));
  return opened.flat().filter((run) => run.book === book).length;
}

export async function loadBookHumanCounts(token: string, book: string, total: number | null) {
  if (total === null) return null;
  const [pages, marks] = await Promise.all([readerAllPages(token), adminMarks(token)]);
  return humanCountsOf(book, total, pages, marks.chosen, marks.checked);
}

export async function loadBookIssues(token: string, book: string) {
  const { issues, total } = await listIssues(token);
  return issuesOfBook(book, issues, total);
}
