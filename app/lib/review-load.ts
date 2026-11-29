import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { REVIEW_MAIN_FILE, REVIEW_MAX_BYTES, isBelow, isReviewFileName, reviewDirOf, reviewFileOf, sortReviewNames } from "./review-rules";

// Unit VW133 (Q-A 3:143.2 note, Q-A 3:144.4 rows 1 and 4): read the review files of a book. Read only: no write, no model call, no network.
// The only folder that is read: `<data>/book-store/<book>/review/` (files that end in .md, one level, no sub-folder).
// Safety (Q-A 3:144.4 row 4), in this order:
//   1. The book name and the file name pass the pure rules of lib/review-rules.ts (no "..", no slash, no backslash, no NUL byte, ends in .md).
//   2. The real path of the review folder is below the real path of the book folder, and the real path of the file is below the real path of the review folder.
//      A link that points out of the folder, so, gives "not found".
//   3. The entry is a regular file (not a folder, not a pipe) and not over REVIEW_MAX_BYTES.

export interface ReviewFileInfo {
  name: string;
  /** The real path of the file (read it with fs.readFile). */
  file: string;
  bytes: number;
  /** Time of the last change, in epoch seconds. */
  mtime: number;
}

const notFound = (e: unknown): boolean => ["ENOENT", "ENOTDIR"].includes((e as NodeJS.ErrnoException)?.code ?? "");

/** The real path of the review folder of a book, or null when it does not exist, is not a folder, or leaves the book folder. */
async function realReviewDir(dataRoot: string, slug: string): Promise<string | null> {
  const dir = reviewDirOf(dataRoot, slug);
  if (!dir) return null;
  try {
    const book = await fs.realpath(path.dirname(dir));
    const real = await fs.realpath(dir);
    if (!(await fs.stat(real)).isDirectory() || !isBelow(book, real)) return null;
    return real;
  } catch (e) {
    if (notFound(e)) return null;
    throw e;
  }
}

/** The facts of one review file, or null when the name is refused, the file is missing, is no regular file, or leaves the review folder. */
export async function statReviewFile(dataRoot: string, slug: string, name: string): Promise<ReviewFileInfo | null> {
  const wanted = reviewFileOf(dataRoot, slug, name);
  if (!wanted) return null;
  const dir = await realReviewDir(dataRoot, slug);
  if (!dir) return null;
  try {
    const real = await fs.realpath(wanted);
    if (!isBelow(dir, real)) return null;
    const st = await fs.stat(real);
    if (!st.isFile()) return null;
    return { name, file: real, bytes: st.size, mtime: st.mtimeMs / 1000 };
  } catch (e) {
    if (notFound(e)) return null;
    throw e;
  }
}

/** True when the book has the main file review/report.md. The button "Review report" shows only then. */
export async function bookHasReviewReport(dataRoot: string, slug: string): Promise<boolean> {
  return (await statReviewFile(dataRoot, slug, REVIEW_MAIN_FILE)) !== null;
}

/** The names of the review files of a book (files that end in .md, in the review folder only), report.md first. No folder gives []. */
export async function listReviewFiles(dataRoot: string, slug: string): Promise<string[]> {
  const dir = await realReviewDir(dataRoot, slug);
  if (!dir) return [];
  const names: string[] = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (!e.isFile() || !isReviewFileName(e.name)) continue; // a link, a folder, or a name that fails the check is left out
    names.push(e.name);
  }
  return sortReviewNames(names);
}

export type ReviewRead = { kind: "ok"; info: ReviewFileInfo; text: string } | { kind: "too-large"; info: ReviewFileInfo } | { kind: "missing" };

/** Read one review file as text. A missing or refused file gives "missing". A file over REVIEW_MAX_BYTES gives "too-large" and is not read. */
export async function readReviewFile(dataRoot: string, slug: string, name: string): Promise<ReviewRead> {
  const info = await statReviewFile(dataRoot, slug, name);
  if (!info) return { kind: "missing" };
  if (info.bytes > REVIEW_MAX_BYTES) return { kind: "too-large", info };
  return { kind: "ok", info, text: await fs.readFile(info.file, "utf8") };
}
