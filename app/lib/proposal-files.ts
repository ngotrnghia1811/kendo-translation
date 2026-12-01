/*
 * Unit VW134 (owner design Q-A 3:162.3, 3:162.4, 3:163.4 rows D1 to D5): the tab "Agent proposals" reads the proposals file of each book
 * (<data>/book-store/<book>/proposals.jsonl, unit TR112) and the old shared file (<data>/termbase/proposals.jsonl, unit TR102).
 * This file holds the pure part: it joins the texts of these files into one text that parseProposalRows reads. It reads no file and writes nothing.
 * No server-only import, so that a test and a client file can use it.
 *
 * Rules:
 *   - Order: the shared file first, then the files of the books by book name.
 *   - D2: a proposal_id that is in two files counts once (the first line wins).
 *   - D6 (unit default, not an owner word yet): a row of the shared file is skipped when the file of its book holds a row of the SAME page from ANOTHER run.
 *     Reason: the write of unit TR112 removes the old rows of a page from the file of the book and adds the rows of the new run. The shared file still holds
 *     a copy of the old rows (the split script only copies), so without this rule the removed rows would show again. A row of a page that the file of the
 *     book does not have yet stays (D5: a book on older code keeps writing to the shared file until it restarts).
 *   - A line that is not JSON, not an object, or has no proposal_id stays in the text, so that parseProposalRows counts it as a bad line.
 */

export interface BookProposalText {
  /** The folder name of the book in book-store/. */
  book: string;
  text: string;
}

export interface MergedProposalText {
  text: string;
  /** Lines with a proposal_id that was already in the text (D2). */
  duplicates: number;
  /** Lines of the shared file that were skipped because the book of the line has its own file (D6). */
  skippedShared: number;
  /** How many book files were read. */
  bookFiles: number;
}

type J = Record<string, unknown>;

interface LineFacts {
  id: string;
  book: string;
  page: string;
  run: string;
}

/** The facts of a line, or null when the line is not a JSON object with a proposal_id. */
function lineFacts(line: string): LineFacts | null {
  let row: unknown;
  try {
    row = JSON.parse(line);
  } catch {
    return null;
  }
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const r = row as J;
  if (typeof r.proposal_id !== "string" || !r.proposal_id) return null;
  const s = (v: unknown): string => (typeof v === "string" ? v : "");
  return { id: r.proposal_id, book: s(r.book), page: s(r.page_id), run: s(r.run_id) };
}

/** Join the shared text and the texts of the books (see the rules at the top of this file). */
export function mergeProposalFiles(shared: string, books: BookProposalText[]): MergedProposalText {
  const ordered = [...books].sort((a, b) => (a.book < b.book ? -1 : a.book > b.book ? 1 : 0));
  // D6: for each book with its own file, the runs that wrote each page ("book/page" to the set of run_id values).
  const runsOfPage = new Map<string, Set<string>>();
  for (const b of ordered) {
    for (const line of b.text.split("\n")) {
      const f = line.trim() ? lineFacts(line) : null;
      if (!f || !f.page) continue;
      const key = b.book + "\u0000" + f.page;
      const set = runsOfPage.get(key) ?? new Set<string>();
      set.add(f.run);
      runsOfPage.set(key, set);
    }
  }
  const seen = new Set<string>();
  const out: string[] = [];
  let duplicates = 0;
  let skippedShared = 0;
  const take = (text: string, fromShared: boolean): void => {
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      const f = lineFacts(line);
      if (!f) {
        out.push(line);
        continue;
      }
      if (fromShared) {
        const runs = runsOfPage.get(f.book + "\u0000" + f.page);
        if (runs && [...runs].some((r) => r !== f.run)) {
          skippedShared++;
          continue;
        }
      }
      if (seen.has(f.id)) {
        duplicates++;
        continue;
      }
      seen.add(f.id);
      out.push(line);
    }
  };
  take(shared, true);
  for (const b of ordered) take(b.text, false);
  return { text: out.length ? out.join("\n") + "\n" : "", duplicates, skippedShared, bookFiles: ordered.length };
}
