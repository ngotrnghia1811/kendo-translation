// VW134 (card P54.10): server-free tests of the proposals of each book. The owner design is Q-A 3:162.3 and 3:162.4 ("Accept rows 1 to 3", "Accept rows 4 to 6")
// and the defaults D1 to D5 of Q-A 3:163.4. The tab "Agent proposals" of /dictionary reads <data>/book-store/<book>/proposals.jsonl of every book
// and the old shared file <data>/termbase/proposals.jsonl. The Viewer never writes a proposal row.
//   part 1  the pure helper lib/proposal-files.ts: order, a proposal_id in two files counts once (D2), a shared row of a page that the file of its book holds from another run is skipped (D6), a row of a page that the book file lacks stays (D5), bad lines stay
//   part 2  termbasePaths and readTermbaseState on a made-up termbase folder and a made-up book store: paths, the merged text, missing folders, dot folders, nothing written
//   part 3  the merged rows: one group for a term of two books (count 2, both books), the same proposal_id once
//   part 4  the sources: no new library, no server-only import and no file access in the pure helper, no write to a proposals file
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw134-test.mjs
// The last line is "<n> passed, <m> failed". Made-up data only (no real e-mail address, no real book). No network.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, promises as fs } from "node:fs";
import path from "node:path";
import { checker, madeUpRoot, snapshot } from "./vw-test-kit.mjs";
import { installAppHooks } from "./vw-test-kit.mjs";
import { madeUpProposalRows, proposalRow, pyDumps, writeMadeUpTermbase } from "./vw126-fixtures.mjs";

const app = path.resolve(import.meta.dirname, "..");
if (!process.env.TMPDIR) throw new Error("Set TMPDIR to a folder of the unit.");
installAppHooks(app, "/dictionary");
const { check, done } = checker();
const read = (rel) => readFileSync(path.join(app, rel), "utf8");

const PF = await import("../lib/proposal-files.ts");
const PC = await import("../lib/proposals-core.ts");
const TF = await import("../lib/termbase-files.ts");

const lines = (rows) => rows.map((r) => pyDumps(r)).join("\n") + "\n";
const row = (book, n, o = {}) => proposalRow({ kind: "add", ja_term: o.ja_term ?? `語${n}`, reading: o.reading ?? "ご", romaji: "go", concise_en: o.concise_en ?? `word ${n}`, box: "ED_3", page: n, book, n, ...o });
const ids = (text) => PC.parseProposalRows(text).rows.map((r) => r.proposal_id);

// ---------------------------------------------------------------- part 1
const A1 = row("book_a", 1);
const A2 = row("book_a", 2);
const B1 = row("book_b", 3);
const C1 = row("book_c", 4);

await check("part 1: the shared file comes first, then the books by name; the text ends with one line break", () => {
  const m = PF.mergeProposalFiles(lines([C1]), [
    { book: "book_b", text: lines([B1]) },
    { book: "book_a", text: lines([A1]) },
  ]);
  assert.deepEqual(ids(m.text), [C1.proposal_id, A1.proposal_id, B1.proposal_id]);
  assert.ok(m.text.endsWith("\n") && !m.text.endsWith("\n\n"));
  assert.equal(m.bookFiles, 2);
});

await check("part 1: an empty shared file and no book gives an empty text", () => {
  const m = PF.mergeProposalFiles("", []);
  assert.equal(m.text, "");
  assert.equal(m.duplicates, 0);
  assert.equal(m.skippedShared, 0);
});

await check("part 1 (D2): a proposal_id in two files counts once", () => {
  // C1 sits in the shared file and in a file of book_a (the book key of the row is book_c, which has no file of its own).
  const m = PF.mergeProposalFiles(lines([C1]), [{ book: "book_a", text: lines([A1, C1]) }]);
  assert.deepEqual(ids(m.text).sort(), [A1.proposal_id, C1.proposal_id].sort());
  assert.equal(m.duplicates, 1);
});

await check("part 1 (D2): a proposal_id twice in one file counts once", () => {
  const m = PF.mergeProposalFiles(lines([A1, A1, A2]), []);
  assert.deepEqual(ids(m.text), [A1.proposal_id, A2.proposal_id]);
  assert.equal(m.duplicates, 1);
});

await check("part 1 (D6): a shared row of a page that the book file holds from another run is skipped", () => {
  // The run R2 wrote page 2 again: its file has a new row A2b for that page (other run, other proposal_id). The shared file still holds the old copy A2.
  const A2b = { ...row("book_a", 2, { n: 52 }), run_id: "20261129T000000Z/book_a_p002" };
  const A3 = row("book_a", 5);
  const m = PF.mergeProposalFiles(lines([A1, A2, C1]), [{ book: "book_a", text: lines([A1, A2b, A3]) }]);
  assert.deepEqual(ids(m.text), [A1.proposal_id, C1.proposal_id, A2b.proposal_id, A3.proposal_id]);
  assert.equal(m.skippedShared, 1);
  assert.equal(m.duplicates, 1);
  assert.ok(!ids(m.text).includes(A2.proposal_id), "the removed row must not come back from the shared file");
});

await check("part 1 (D5): a shared row of a page that the book file does not hold yet stays (a book on older code writes to the shared file)", () => {
  const A9 = row("book_a", 9);
  const m = PF.mergeProposalFiles(lines([A1, A9]), [{ book: "book_a", text: lines([A1]) }]);
  assert.deepEqual(ids(m.text), [A1.proposal_id, A9.proposal_id]);
  assert.equal(m.skippedShared, 0);
});

await check("part 1: a book with no file keeps its rows of the shared file", () => {
  const m = PF.mergeProposalFiles(lines([A1, B1]), [{ book: "book_a", text: lines([A2]) }]);
  assert.deepEqual(ids(m.text), [A1.proposal_id, B1.proposal_id, A2.proposal_id]);
});

await check("part 1: a book file that exists and is empty hides nothing", () => {
  const m = PF.mergeProposalFiles(lines([A1, B1]), [{ book: "book_a", text: "" }]);
  assert.deepEqual(ids(m.text), [A1.proposal_id, B1.proposal_id]);
  assert.equal(m.bookFiles, 1);
});

await check("part 1: a bad line (not JSON, not an object, no proposal_id) stays, and parseProposalRows counts it", () => {
  const text = "not json\n" + lines([A1]) + "[1,2]\n" + JSON.stringify({ book: "book_a" }) + "\n";
  const m = PF.mergeProposalFiles(text, [{ book: "book_b", text: "{bad\n" + lines([B1]) }]);
  const p = PC.parseProposalRows(m.text);
  assert.equal(p.rows.length, 2);
  assert.equal(p.bad, 4);
});

await check("part 1: the helper keeps the text of a line as it is (Python layout is not rewritten)", () => {
  const line = pyDumps(A1);
  const m = PF.mergeProposalFiles(line + "\n", []);
  assert.equal(m.text, line + "\n");
});

// ---------------------------------------------------------------- part 2
const { root: TMP } = await madeUpRoot("vw134-");
const termbaseDir = path.join(TMP, "data", "termbase");
const storeDir = path.join(TMP, "data", "book-store");
writeFileSync(path.join(TMP, "viewer.config.json"), JSON.stringify({ translatorDataDir: path.join(TMP, "data") }));
process.env.VIEWER_CONFIG = path.join(TMP, "viewer.config.json");
const clearEnv = () => {
  delete process.env.VIEWER_TERMBASE_DIR;
  delete process.env.VIEWER_BOOKSTORE_DIR;
};

await check("part 2: with no VIEWER_ variable the book store is <translatorDataDir>/book-store", async () => {
  clearEnv();
  const p = await TF.termbasePaths();
  assert.equal(p.bookStore, storeDir);
  assert.equal(p.proposals, path.join(termbaseDir, "proposals.jsonl"));
});

await check("part 2: VIEWER_TERMBASE_DIR alone gives no book store (a test never reads a real one)", async () => {
  clearEnv();
  process.env.VIEWER_TERMBASE_DIR = termbaseDir;
  const p = await TF.termbasePaths();
  assert.equal(p.bookStore, "");
  clearEnv();
});

await check("part 2: VIEWER_BOOKSTORE_DIR sets the book store", async () => {
  clearEnv();
  process.env.VIEWER_TERMBASE_DIR = termbaseDir;
  process.env.VIEWER_BOOKSTORE_DIR = storeDir;
  const p = await TF.termbasePaths();
  assert.equal(p.bookStore, storeDir);
  clearEnv();
});

// The made-up termbase has the 9 made-up rows of the books made_up_book (8 rows) and second_book (1 row).
await writeMadeUpTermbase(termbaseDir);
const SHARED = madeUpProposalRows();
const sharedBooks = new Map();
for (const r of SHARED) sharedBooks.set(r.book, (sharedBooks.get(r.book) ?? 0) + 1);

const state = async (withStore = true) => {
  clearEnv();
  process.env.VIEWER_TERMBASE_DIR = termbaseDir;
  if (withStore) process.env.VIEWER_BOOKSTORE_DIR = storeDir;
  const paths = await TF.termbasePaths();
  const st = await TF.readTermbaseState(paths);
  clearEnv();
  return st;
};

await check("part 2: a missing book store folder gives the text of the shared file, byte for byte", async () => {
  const st = await state();
  assert.equal(st.proposalsText, await fs.readFile(path.join(termbaseDir, "proposals.jsonl"), "utf8"));
  assert.equal(st.proposalsExists, true);
});

// The book store: made_up_book has its own file with 2 new rows (one of them has the term of the shared row of second_book); .hidden and empty_book are ignored.
// N1 is page 31 again, written by a later run, so the old shared row of page 31 must not show (D6). N2 is a new page.
const N1 = { ...row("made_up_book", 41, { page: 31, ja_term: "引き逆胴", reading: "ひきぎゃくどう", concise_en: "retreating strike to the left side" }), run_id: "20261129T000000Z/made_up_book_p031" };
const N2 = row("made_up_book", 42, { ja_term: "新語", reading: "しんご", concise_en: "new word" });
await fs.mkdir(path.join(storeDir, "made_up_book"), { recursive: true });
await fs.mkdir(path.join(storeDir, "empty_book"), { recursive: true });
await fs.mkdir(path.join(storeDir, ".hidden"), { recursive: true });
await fs.writeFile(path.join(storeDir, "made_up_book", "proposals.jsonl"), lines([N1, N2]));
await fs.writeFile(path.join(storeDir, ".hidden", "proposals.jsonl"), lines([row(".hidden", 99)]));
await fs.writeFile(path.join(storeDir, "a-file.txt"), "not a folder\n");

await check("part 2: the old shared row of a page that the book file holds from a later run does not show; every other shared row stays", async () => {
  const st = await state();
  const got = ids(st.proposalsText);
  const old31 = SHARED.filter((r) => r.page_id === "made_up_book/p031");
  assert.equal(old31.length, 1);
  assert.ok(!got.includes(old31[0].proposal_id), "old shared row of page 31 must not show");
  const rest = SHARED.filter((r) => r.page_id !== "made_up_book/p031").map((r) => r.proposal_id);
  assert.deepEqual(got.sort(), [...rest, N1.proposal_id, N2.proposal_id].sort());
});

await check("part 2: a folder that starts with a dot, a folder with no proposals file, and a plain file are ignored", async () => {
  const st = await state();
  assert.ok(!st.proposalsText.includes(".hidden"));
  assert.ok(!st.proposalsText.includes("not a folder"));
});

await check("part 2: with no VIEWER_BOOKSTORE_DIR (a test setup) the shared file is read alone", async () => {
  const st = await state(false);
  assert.equal(ids(st.proposalsText).length, SHARED.length);
});

await check("part 2: proposalsExists is true when only a book file exists", async () => {
  const dir2 = path.join(TMP, "data2", "termbase");
  await writeMadeUpTermbase(dir2, { proposals: false });
  const store2 = path.join(TMP, "data2", "book-store");
  await fs.mkdir(path.join(store2, "solo"), { recursive: true });
  await fs.writeFile(path.join(store2, "solo", "proposals.jsonl"), lines([row("solo", 7)]));
  clearEnv();
  process.env.VIEWER_TERMBASE_DIR = dir2;
  process.env.VIEWER_BOOKSTORE_DIR = store2;
  const st = await TF.readTermbaseState(await TF.termbasePaths());
  clearEnv();
  assert.equal(st.proposalsExists, true);
  assert.equal(ids(st.proposalsText).length, 1);
});

await check("part 2: no file at all gives proposalsExists false and an empty text", async () => {
  const dir3 = path.join(TMP, "data3", "termbase");
  await writeMadeUpTermbase(dir3, { proposals: false });
  clearEnv();
  process.env.VIEWER_TERMBASE_DIR = dir3;
  process.env.VIEWER_BOOKSTORE_DIR = path.join(TMP, "data3", "book-store");
  const st = await TF.readTermbaseState(await TF.termbasePaths());
  clearEnv();
  assert.equal(st.proposalsExists, false);
  assert.equal(st.proposalsText, "");
});

await check("part 2: reading writes nothing (all files keep size and time) and the review file is not made", async () => {
  const before = await snapshot(path.join(TMP, "data"));
  await state();
  await state(false);
  const after = await snapshot(path.join(TMP, "data"));
  assert.deepEqual(after, before);
  await assert.rejects(fs.access(path.join(termbaseDir, "proposal-reviews.jsonl")));
});

// ---------------------------------------------------------------- part 3
await check("part 3: one term proposed in two books is one group with count 2 and both books", async () => {
  const dir4 = path.join(TMP, "data4", "termbase");
  await writeMadeUpTermbase(dir4, { proposals: false });
  const store4 = path.join(TMP, "data4", "book-store");
  const X1 = row("book_x", 11, { ja_term: "共通語", reading: "きょうつうご", concise_en: "shared word" });
  const Y1 = row("book_y", 12, { ja_term: "共通語", reading: "きょうつうご", concise_en: "shared word" });
  for (const [b, r] of [["book_x", X1], ["book_y", Y1]]) {
    await fs.mkdir(path.join(store4, b), { recursive: true });
    await fs.writeFile(path.join(store4, b, "proposals.jsonl"), lines([r]));
  }
  clearEnv();
  process.env.VIEWER_TERMBASE_DIR = dir4;
  process.env.VIEWER_BOOKSTORE_DIR = store4;
  const st = await TF.readTermbaseState(await TF.termbasePaths());
  clearEnv();
  const groups = PC.mergedProposals(PC.parseProposalRows(st.proposalsText).rows);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].count, 2);
  assert.deepEqual([...groups[0].books].sort(), ["book_x", "book_y"]);
});

await check("part 3: the same row in the shared file and in a file of another book counts once in the group", async () => {
  const S = row("book_s", 21, { ja_term: "重複語", reading: "ちょうふくご", concise_en: "double word" });
  const m = PF.mergeProposalFiles(lines([S]), [{ book: "book_t", text: lines([S]) }]);
  const groups = PC.mergedProposals(PC.parseProposalRows(m.text).rows);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].count, 1);
});

// ---------------------------------------------------------------- part 4
await check("part 4: the pure helper has no import and no file access", () => {
  const src = read("lib/proposal-files.ts");
  assert.ok(!/^\s*import\s/m.test(src), "the helper imports nothing");
  assert.ok(!/import\s+["']server-only["']/.test(src));
  assert.ok(!/node:fs|readFile|writeFile|appendFile/.test(src));
});

await check("part 4: termbase-files.ts never writes a proposals file", () => {
  const src = read("lib/termbase-files.ts");
  assert.ok(!/(appendFile|writeFile|rename|rm|open)\(\s*paths\.proposals/.test(src));
  assert.ok(!/(appendFile|writeFile|rename|rm|open)\([^)]*proposals\.jsonl/.test(src));
  assert.ok(!/(appendFile|writeFile|rename|rm|open)\(\s*path\.join\(bookStore/.test(src));
});

await check("part 4: no new library (package.json is not changed by this unit)", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ["modern-screenshot", "next", "react", "react-dom"]);
});

process.exitCode = done() ? 1 : 0;
