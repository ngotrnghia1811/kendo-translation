// Unit VW133 (Q-A 3:143.2 note, Q-A 3:144.4 rows 1, 2 and 4): the pure rules of the review report of a book. No file access, so a test imports it with no server.
// The review files of a book are `<data>/book-store/<book>/review/*.md` (a data folder of the Translator, not git). `report.md` is the main file.
// The loader `lib/review-load.ts` reads the files. This file only decides which names and paths the loader may touch.
import path from "node:path";

/** The folder of the review files, inside the book folder. */
export const REVIEW_DIR = "review";
/** The main file. The button "Review report" shows only when this file exists. */
export const REVIEW_MAIN_FILE = "report.md";
/** A file over this size is not read. The real files are 0.01 to 0.03 MB. */
export const REVIEW_MAX_BYTES = 2_000_000;

/**
 * The same rule as `isSafeSegment` in lib/safe-path.ts (the check of the other Monitor pages): letters, digits, ".", "_", "-", a letter or digit first, no "..".
 * A copy here, so this file needs no file access. The test compares the two on a list of names.
 */
export function isReviewSlug(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v) && !v.includes("..");
}

/**
 * Unit VW133 (Q-A 3:144.4 row 4): "A book slug or a file name with `..`, a slash, a backslash, a NUL byte or a name that does not end in `.md` is refused."
 * A name passes when all of these hold:
 *   - It is text of 4 to 100 characters and it ends in ".md" (small letters).
 *   - It starts with a letter or a digit, so there is no hidden file and no path start.
 *   - It holds only letters, digits, ".", "_", "-" and the space. A slash, a backslash, a NUL byte, a colon and any other mark are refused.
 *   - It holds no "..".
 */
export function isReviewFileName(v: unknown): v is string {
  return typeof v === "string" && v.length >= 4 && v.length <= 100 && /^[\p{L}\p{N}][\p{L}\p{N}._ -]*\.md$/u.test(v) && !v.includes("..");
}

export type ReviewPick = { ok: true; name: string } | { ok: false };

/**
 * The file that the address asks for. `?file=` holds the name. No key gives report.md.
 * An empty value, two values, or a name that fails the check gives { ok: false }, and the page answers "not found".
 */
export function pickReviewFile(param: string | string[] | undefined): ReviewPick {
  if (param === undefined) return { ok: true, name: REVIEW_MAIN_FILE };
  return isReviewFileName(param) ? { ok: true, name: param } : { ok: false };
}

/** The address of the review page of a book. The main file has no `file` key. */
export function reviewHref(slug: string, file: string = REVIEW_MAIN_FILE): string {
  const base = `/monitor/${encodeURIComponent(slug)}/review`;
  return file === REVIEW_MAIN_FILE ? base : `${base}?file=${encodeURIComponent(file)}`;
}

/** The names for the list on the review page: only names that pass the check, report.md first, the others sorted by name. */
export function sortReviewNames(names: readonly string[]): string[] {
  const ok = [...new Set(names.filter(isReviewFileName))];
  return ok.sort((a, b) => (a === REVIEW_MAIN_FILE ? -1 : b === REVIEW_MAIN_FILE ? 1 : a.localeCompare(b, "en")));
}

/** The folder of the review files of a book, or null when the data folder, or the book name, is not safe. It touches no file. */
export function reviewDirOf(dataRoot: string, slug: string): string | null {
  if (!dataRoot || !isReviewSlug(slug)) return null;
  return path.join(dataRoot, "book-store", slug, REVIEW_DIR);
}

/** The path of one review file, or null when the book name or the file name fails the check. It touches no file. */
export function reviewFileOf(dataRoot: string, slug: string, name: unknown): string | null {
  const dir = reviewDirOf(dataRoot, slug);
  if (!dir || !isReviewFileName(name)) return null;
  return path.join(dir, name);
}

/** True when `file` is below `dir` (both are real paths). A sibling folder that starts with the same letters, such as review2, is not below review. */
export function isBelow(dir: string, file: string): boolean {
  return file.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep) && file.length > dir.length + 1;
}

/** A file size in MB with 2 decimals (Q-A rule: sizes in MB). 0.0124 MB shows "0.01 MB", and a size under 0.005 MB shows "under 0.01 MB". */
export function sizeMbText(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "–";
  const mb = bytes / 1_000_000;
  return mb < 0.005 ? "under 0.01 MB" : `${mb.toFixed(2)} MB`;
}
