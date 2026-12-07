// VW150 (card P73.6) and the VW147 hover text tweak: server-free tests. No network, no server, no real data written.
// Owner picks: Q-A 3:29.2 "Accept rows 1 and 2" (dev reports 20261203-143304-b7143c and 20261205-194525-9256f9), Q-A 3:27.4 "Fix the hover text".
//   part 1  lib/critic-running-note.ts and lib/last-error-kept.ts: the exact sentence, the kept Last error text
//   part 2  lib/book-status-rules.ts buildRow: a Running row with an accepted critic error shows the grey sentence, every other error keeps the red line
//   part 3  components/BookRow.tsx: the Running row draws the grey sentence and no red line
//   part 4  lib/run-times.ts runTimesTitle: one page shows "(p066)", several pages keep "(p064 to p083)"
//   part 5  the sources: the new files have the pins, book-detail.ts keeps the Last error box
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw150-test.mjs
// The last line is "<n> passed, <m> failed". The made-up data follows the real shape of status.json (read on 2026-12-07, values copied by hand).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
if (!process.env.TMPDIR) throw new Error("Set TMPDIR to a folder of the unit.");
installAppHooks(app, "/");
const { check, done } = checker();
const read = (rel) => readFileSync(path.join(app, rel), "utf8");
const req = createRequire(path.join(app, "package.json"));
const { createElement: h } = req("react");
const { renderToStaticMarkup } = req("react-dom/server");

const RULES = await import("../lib/book-status-rules.ts");
const NOTE = await import("../lib/critic-running-note.ts");
const KEPT = await import("../lib/last-error-kept.ts");
const RT = await import("../lib/run-times.ts");
const { default: BookRow } = await import("../components/BookRow.tsx");

const textOf = (html) => html.replace(/<[^>]*>/g, "").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const NOW = 1_800_000_000;
const iso = (sec) => new Date(sec * 1000).toISOString().replace(/\.\d+Z$/, "Z");
const facts = (o) => ({
  slug: "made_up_book", title: "Made up book", bookPages: 20, status: null, statusUnreadable: false, statusFile: "book-store/made_up_book/status.json",
  pauseExists: false, mark: null, markUnreadable: false, pidAlive: true, runNumber: 1, derived: null, phase2Ready: true, refusal: null, ...o,
});
const running = (o = {}) => ({ state: "running", phase: "agent-phase-4", pid: 4242, heartbeat_utc: iso(NOW - 5), started_utc: iso(NOW - 600), updated_utc: iso(NOW - 5), running_page: "made_up_book/p088", running_boxes: ["QA_1"], pages_done: 2, pages_total: 20, book_pages: 20, run_id: "2026-12-05T19:00:00-08:00", fail_pages: [], ...o });
const completed = (o = {}) => ({ state: "completed", stop_reason: "target-reached", phase: "agent-phase-3", pid: null, updated_utc: iso(NOW - 3600), pages_done: 20, pages_total: 20, book_pages: 20, fail_pages: [], ...o });
const CRITIC_ERR = { page: "made_up_book/p085", box: "box-critic.QA_0", text: "box-critic.QA_0: launcher error event: {\"type\": \"provider.content-filter\"}", file: "data/pilot-run/made_up_book_p085/20261206T014430Z-r41/failed/box-critic.QA_0.json", utc: iso(NOW - 900) };
const FORWARD_ERR = { page: "made_up_book/p088", box: "TL_1", text: "TL_1: launcher error event: x", file: null, utc: iso(NOW - 10) };
const build = (status, o = {}) => RULES.buildRow(facts({ status, ...o }), NOW);
const SENTENCE = "A critic call failed on p085, box box-critic.QA_0. The page was accepted. The run went on.";

// ---------------------------------------------------------------- part 1
await check("part 1 row 1: the sentence of a Running row, with a page, and with no page name", () => {
  assert.equal(NOTE.runningCriticNoteText("p085", "box-critic.QA_0"), SENTENCE);
  assert.equal(NOTE.runningCriticNoteText(null, "box-critic.QA_1"), "A critic call failed on a page, box box-critic.QA_1. The page was accepted. The run went on.");
});

await check("part 1 row 2: keptLastErrorText gives the text of the red line as before, and null with no text", () => {
  assert.equal(KEPT.keptLastErrorText(CRITIC_ERR), RULES.errorLine(CRITIC_ERR.page, CRITIC_ERR.box, CRITIC_ERR.text));
  assert.match(KEPT.keptLastErrorText(CRITIC_ERR), /^Error on p085, box box-critic.QA_0: /);
  assert.equal(KEPT.keptLastErrorText(null), null);
  assert.equal(KEPT.keptLastErrorText({ page: "made_up_book/p085", box: "box-critic.QA_0", text: "" }), null);
  assert.equal(KEPT.keptLastErrorText({ text: "plain text" }), "Error: plain text");
});

// ---------------------------------------------------------------- part 2
await check("part 2 row 1: Running, last error is a critic call of an accepted page: grey sentence, no red line, error count 0, the file kept", () => {
  const r = build(running({ last_error: CRITIC_ERR }));
  assert.equal(r.key, "running");
  assert.equal(r.error, null);
  assert.equal(r.errorCount, 0);
  assert.equal(r.criticNote, SENTENCE);
  assert.equal(r.errorFile, "pilot-run/made_up_book_p085/20261206T014430Z-r41/failed/box-critic.QA_0.json");
});

await check("part 2 row 1: Running with a pause request (running-pause) gets the sentence too", () => {
  const r = build(running({ last_error: CRITIC_ERR }), { pauseExists: true });
  assert.equal(r.key, "running-pause");
  assert.equal(r.error, null);
  assert.equal(r.criticNote, SENTENCE);
});

await check("part 2 row 2: Running with a critic error on a page that IS in fail_pages keeps the red line", () => {
  const r = build(running({ last_error: CRITIC_ERR, fail_pages: ["made_up_book/p085"] }));
  assert.match(r.error, /^Error on p085, box box-critic.QA_0: /);
  assert.equal(r.errorCount, 1);
  assert.equal(r.criticNote, null);
});

await check("part 2 row 2: Running with a forward box error keeps the red line and has no sentence", () => {
  const r = build(running({ last_error: FORWARD_ERR }));
  assert.match(r.error, /^Error on p088, box TL_1: /);
  assert.equal(r.errorCount, 1);
  assert.equal(r.criticNote, null);
});

await check("part 2 row 2: a critic error with no box, with no page, or with a box that is not a critic keeps the red line", () => {
  for (const le of [{ ...CRITIC_ERR, box: undefined }, { ...CRITIC_ERR, page: undefined }, { ...CRITIC_ERR, box: "critic.QA_0" }, { ...CRITIC_ERR, box: "TS_3" }]) {
    const r = build(running({ last_error: le }));
    assert.equal(r.criticNote, null, JSON.stringify(le));
    assert.ok(r.error && r.error.startsWith("Error"), JSON.stringify(le));
  }
});

await check("part 2 row 2: a Running row whose last error has no text has neither the line nor the sentence", () => {
  const r = build(running({ last_error: { ...CRITIC_ERR, text: "" } }));
  assert.equal(r.error, null);
  assert.equal(r.criticNote, null);
});

await check("part 2 row 2: Stopped by failure, Stopped and Unexpected rows with a critic error keep the red line", () => {
  const failure = build(completed({ state: "stopped", stop_reason: "forward-failure", stop_text: "stopped: x", last_error: CRITIC_ERR }));
  assert.equal(failure.key, "failure");
  assert.match(failure.error, /^Error on p085/);
  assert.equal(failure.criticNote, null);
  const stopped = build(completed({ state: "stopped", stop_reason: "pause", last_error: CRITIC_ERR }));
  assert.equal(stopped.key, "stopped");
  assert.match(stopped.error, /^Error on p085/);
  assert.equal(stopped.criticNote, null);
  const gone = build(running({ heartbeat_utc: iso(NOW - 4000), updated_utc: iso(NOW - 4000), last_error: CRITIC_ERR }), { pidAlive: false });
  assert.equal(gone.key, "unexpected");
  assert.match(gone.error, /^Error on p085/);
  assert.equal(gone.criticNote, null);
});

await check("part 2: a Completed row keeps the VW135 sentence (no count) and does not get the Running sentence", () => {
  const r = build(completed({ last_error: CRITIC_ERR }));
  assert.equal(r.criticNote, "A critic call failed on p085, box box-critic.QA_0 (page accepted).");
  assert.equal(r.error, null);
});

await check("part 2: summarize counts no error for the Running critic row and one for a forward error", () => {
  assert.equal(RULES.summarize([build(running({ last_error: CRITIC_ERR }))]).errors, 0);
  assert.equal(RULES.summarize([build(running({ last_error: FORWARD_ERR }))]).errors, 1);
});

await check("part 2: a Running row with no last error has no sentence and no red line", () => {
  const r = build(running());
  assert.equal(r.criticNote, null);
  assert.equal(r.error, null);
});

// ---------------------------------------------------------------- part 3
await check("part 3 row 1: the Running row draws the grey sentence and the file link, and no red error line", () => {
  const html = renderToStaticMarkup(h(BookRow, { row: build(running({ last_error: CRITIC_ERR })), now: NOW, onChanged: async () => {} }));
  assert.ok(html.includes("data-row-critic-note"));
  assert.ok(!html.includes("data-row-error"));
  // BoxText draws the box code with a hidden help text (sr-only), so the sentence is not one run of characters. Check its two ends.
  const t = textOf(html);
  assert.ok(t.includes("A critic call failed on p085, box box-critic.QA_0"));
  assert.ok(t.includes("The page was accepted. The run went on."));
  assert.ok(html.includes('data-box-code="box-critic.QA_0"'));
  assert.ok(html.includes("data-error-file"));
});

await check("part 3 row 2: the Running row with a forward error draws the red line and no grey sentence", () => {
  const html = renderToStaticMarkup(h(BookRow, { row: build(running({ last_error: FORWARD_ERR })), now: NOW, onChanged: async () => {} }));
  assert.ok(html.includes("data-row-error"));
  assert.ok(!html.includes("data-row-critic-note"));
});

// ---------------------------------------------------------------- part 4
const rt = (o) => ({ startEpoch: NOW - 600, stopEpoch: null, end: "running", pagesThisRun: 1, firstPage: "p066", lastPage: "p066", pagesDone: 66, pagesTotal: 150, stopText: null, ...o });

await check("part 4 hover text: a run of one page shows (p066) and not (p066 to p066)", () => {
  const t = RT.runTimesTitle(rt({}), NOW, "running");
  assert.ok(t.includes("Pages done in this run: 1 (p066)."), t);
  assert.ok(!t.includes("p066 to p066"), t);
});

await check("part 4 hover text: several pages keep the range, no pages show no range", () => {
  assert.ok(RT.runTimesTitle(rt({ pagesThisRun: 20, firstPage: "p064", lastPage: "p083" }), NOW, "running").includes("Pages done in this run: 20 (p064 to p083)."));
  assert.ok(RT.runTimesTitle(rt({ pagesThisRun: 0, firstPage: null, lastPage: null }), NOW, "running").includes("Pages done in this run: 0."));
  assert.ok(RT.runTimesTitle(rt({ pagesThisRun: null, firstPage: null, lastPage: null }), NOW, "running").includes("Pages done in this run: not known."));
});

// ---------------------------------------------------------------- part 5
await check("part 5: the sources: pure files, the Running branch, the kept Last error box", () => {
  const note = read("lib/critic-running-note.ts");
  assert.ok(!/^import /m.test(note), "critic-running-note.ts has no import");
  const kept = read("lib/last-error-kept.ts");
  assert.ok(kept.includes('import { errorLine } from "./book-status-rules"') && !/readFile|fs\./.test(kept));
  const rules = read("lib/book-status-rules.ts");
  assert.ok(rules.includes('(key === "running" || key === "running-pause") && acceptedCriticError(le, st.fail_pages)'));
  assert.ok(rules.includes("r.criticNote = runningCriticNoteText(pageShort(le.page), asStr(le.box) ?? \"\")"));
  const detail = read("lib/book-detail.ts");
  assert.ok(detail.includes("keptLastErrorText(rec(status?.last_error))") && detail.includes('row.key === "running" || row.key === "running-pause"'));
  assert.ok(/if \(row\.error\) lastError = /.test(detail), "the Last error of a red row is unchanged");
  assert.ok(!/@\w+\.\w+/.test(note + kept), "no e-mail address");
});

done();
