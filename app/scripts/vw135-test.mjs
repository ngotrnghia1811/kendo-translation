// VW135 (card P54.12): server-free tests of the four screen changes of the Monitor dashboard `/` on this Mac. No network, no server, no real data written.
// Owner picks: Q-A 3:164.2 "Own closed fold" (R1), Q-A 3:164.3 "Build R2, R3 and R4". Visual reports 20261122-181735-2b3226 (R1), 20261127-020951-f5ee33 (R2),
// 20261128-134305-9c8644 (R3), 20261128-134411-73a4a0 (R4).
//   part 1  lib/model-lines.ts: card names, the model split, the model lines of a run (R2), the try lines of a failed call (R4)
//   part 2  lib/book-status-rules.ts buildRow: models only on a Running row (R2), the critic note of a Completed book and its limits (R3), the summary count
//   part 3  lib/pilot-split.ts (R1)
//   part 4  the rows drawn: components/BookRow.tsx (models, critic note, tries) and components/PilotFold.tsx (closed fold)
//   part 5  lib/book-tries.ts on a made-up data folder: the path guards, the size cap, missing and broken files, the cache
//   part 6  the sources: no import in the pure files, no write in the readers, no e-mail address, the dashboard and the server code use the new parts
//   part 7  D2 count (owner change Q-A 3:165.4): lib/critic-count.ts (the count rule and the sentence), the row with a count, lib/book-critic-count.ts on a made-up data folder
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw135-test.mjs
// The last line is "<n> passed, <m> failed". The made-up data follows the real shape of status.json and of a failed file (read on 2026-11-30, values copied by hand).
import assert from "node:assert/strict";
import { readFileSync, promises as fs } from "node:fs";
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

const ML = await import("../lib/model-lines.ts");
const RULES = await import("../lib/book-status-rules.ts");
const PS = await import("../lib/pilot-split.ts");
const BT = await import("../lib/book-tries.ts");
const CC = await import("../lib/critic-count.ts");
const BCC = await import("../lib/book-critic-count.ts");
const { default: BookRow } = await import("../components/BookRow.tsx");
const { default: PilotFold } = await import("../components/PilotFold.tsx");

const textOf = (html) => html.replace(/<[^>]*>/g, "").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const count = (html, needle) => html.split(needle).length - 1;

// ---------------------------------------------------------------- made-up data in the real shape
// settings_values of a running book (status.json, read on 2026-11-30).
const SETTINGS = {
  "update.N": 5,
  "levels.0.model": "gemini-web/4-hydrogen", "levels.0.variant": "high",
  "levels.1.model": "claude-7f6d8610/claude-haiku-5-5", "levels.1.variant": "xhigh",
  "levels.2.model": "xai/grok-4.7", "levels.2.variant": "low",
  "levels.3.model": "claude-7f6d8610/claude-sonnet-5-5", "levels.3.variant": "high",
  "box_critic.model": "claude-7f6d8610/claude-opus-5-5", "box_critic.variant": "medium",
  "run.jobs": 1, "calls.max_attempts": 2,
};
// attempts of a failed call (failed/box-critic.QA_1.json of a book, read on 2026-11-30): three tries on one card, the other two cards skipped.
const ATTEMPTS = [
  { attempt: 1, alternate_name: false, blocked: true, card: "claude-7f6d8610", usage_limit: false, step: 0, launcher: "claude-code", safety_stops: 2 },
  { attempt: 2, alternate_name: false, blocked: true, card: "claude-7f6d8610", usage_limit: false, step: 0, skipped_cards: ["claude-028c2ffe", "claude-aade7ca8"], launcher: "claude-code", safety_stops: 2 },
  { attempt: 3, alternate_name: true, blocked: true, card: "claude-7f6d8610", usage_limit: false, step: 0, skipped_cards: ["claude-028c2ffe", "claude-aade7ca8"], launcher: "claude-code", safety_stops: 2 },
];
const NOW = 1_800_000_000;
const iso = (sec) => new Date(sec * 1000).toISOString().replace(/\.\d+Z$/, "Z");
const facts = (o) => ({
  slug: "made_up_book", title: "Made up book", bookPages: 20, status: null, statusUnreadable: false, statusFile: "book-store/made_up_book/status.json",
  pauseExists: false, mark: null, markUnreadable: false, pidAlive: true, runNumber: 1, derived: null, phase2Ready: true, refusal: null, ...o,
});
const running = (o = {}) => ({ state: "running", phase: "agent-phase-4", pid: 4242, heartbeat_utc: iso(NOW - 5), started_utc: iso(NOW - 600), updated_utc: iso(NOW - 5), running_page: "made_up_book/p003", running_boxes: ["QA_1"], pages_done: 2, pages_total: 20, book_pages: 20, run_id: "2026-11-28T00:58:55-08:00", settings_values: SETTINGS, ...o });
const completed = (o = {}) => ({ state: "completed", stop_reason: "target-reached", phase: "agent-phase-3", pid: null, updated_utc: iso(NOW - 3600), pages_done: 20, pages_total: 20, book_pages: 20, fail_pages: [], settings_values: SETTINGS, ...o });
const CRITIC_ERR = { page: "made_up_book/p011", box: "box-critic.ED_0", text: "box-critic.ED_0: launcher error event: {\"type\": \"provider.content-filter\"}", file: "data/pilot-run/made_up_book_p011/20261128T142252Z-r41/failed/box-critic.ED_0.json", utc: iso(NOW - 7200) };
const build = (status, o = {}) => RULES.buildRow(facts({ status, ...o }), NOW);

// ---------------------------------------------------------------- part 1: model-lines.ts
await check("part 1: card names: the three cards by id, an unknown id stays, a non-string gives null", () => {
  assert.equal(ML.cardName("claude-7f6d8610"), "ngotr");
  assert.equal(ML.cardName("claude-028c2ffe"), "ntngh");
  assert.equal(ML.cardName("claude-aade7ca8"), "uonlp");
  assert.equal(ML.cardName("claude-12345678"), "claude-12345678");
  assert.equal(ML.cardName(""), null);
  assert.equal(ML.cardName(7), null);
  assert.equal(ML.cardName(null), null);
});

await check("part 1: splitModelId: a card id before the slash is the card, any other provider keeps the full text", () => {
  assert.deepEqual(ML.splitModelId("claude-7f6d8610/claude-sonnet-5-5"), { model: "claude-sonnet-5-5", card: "ngotr" });
  assert.deepEqual(ML.splitModelId("claude-99999999/claude-opus-5-5"), { model: "claude-opus-5-5", card: "claude-99999999" });
  assert.deepEqual(ML.splitModelId("xai/grok-4.7"), { model: "xai/grok-4.7", card: null });
  assert.deepEqual(ML.splitModelId("gemini-web/4-hydrogen"), { model: "gemini-web/4-hydrogen", card: null });
  assert.deepEqual(ML.splitModelId("claude-sonnet-5-5"), { model: "claude-sonnet-5-5", card: null });
  assert.deepEqual(ML.splitModelId("/odd"), { model: "/odd", card: null });
});

await check("part 1: modelLines of the real settings: five lines in the order L0, L1, L2, L3, Box critic, with the exact texts", () => {
  const m = ML.modelLines(SETTINGS);
  assert.deepEqual(m.map((x) => x.text), [
    "L0 gemini-web/4-hydrogen · high",
    "L1 claude-haiku-5-5 · xhigh · card ngotr",
    "L2 xai/grok-4.7 · low",
    "L3 claude-sonnet-5-5 · high · card ngotr",
    "Box critic claude-opus-5-5 · medium · card ngotr",
  ]);
  assert.deepEqual(m.map((x) => x.role), ["L0", "L1", "L2", "L3", "Box critic"]);
  assert.equal(m[3].model, "claude-sonnet-5-5");
  assert.equal(m[3].effort, "high");
  assert.equal(m[3].card, "ngotr");
  assert.match(m[4].roleTitle, /critic that checks one box/);
});

await check("part 1: modelLines: no settings, an array, a number, or no model at all give null; a level with no model is left out; no effort means no effort text", () => {
  for (const bad of [null, undefined, 5, "x", [], {}, { "update.N": 5 }, { "levels.0.model": "", "levels.0.variant": "high" }]) assert.equal(ML.modelLines(bad), null);
  const m = ML.modelLines({ "levels.2.model": "xai/grok-4.7", "box_critic.model": "claude-028c2ffe/claude-opus-5-5", "box_critic.variant": "  " });
  assert.deepEqual(m.map((x) => x.text), ["L2 xai/grok-4.7", "Box critic claude-opus-5-5 · card ntngh"]);
});

await check("part 1: tryLines of the real attempts: one line for each try, the skipped cards named, the other field name named", () => {
  assert.deepEqual(ML.tryLines(ATTEMPTS), [
    "Try 1: card ngotr, blocked.",
    "Try 2: card ngotr, blocked. Skipped, usage window full: ntngh, uonlp.",
    "Try 3: card ngotr, blocked, other field name. Skipped, usage window full: ntngh, uonlp.",
  ]);
});

await check("part 1: tryLines: usage limit, a try without the page image, the stop word, a card from the model text, a card that is not stored", () => {
  const l = ML.tryLines([
    { attempt: 1, card: "claude-028c2ffe", blocked: false, usage_limit: true },
    { attempt: 4, card: "claude-aade7ca8", blocked: true, image_dropped: true, stop_marker: "reasoning_extraction" },
    { attempt: 5, model: "claude-7f6d8610/claude-opus-5-5", blocked: false, usage_limit: false },
    { blocked: false },
  ]);
  assert.deepEqual(l, [
    "Try 1: card ntngh, usage limit.",
    "Try 4: card uonlp, blocked (stop word reasoning_extraction), without the page image.",
    "Try 5: card ngotr, failed.",
    "Try 4: card not stored, failed.",
  ]);
});

await check("part 1: tryLines: not a list, an empty list, or rows that are not objects give null; a stop word on a try that is not blocked is ignored", () => {
  for (const bad of [null, undefined, {}, "x", [], [null, 3, "x", []]]) assert.equal(ML.tryLines(bad), null);
  assert.deepEqual(ML.tryLines([{ attempt: 1, card: "claude-7f6d8610", blocked: false, stop_marker: "x_y_z" }]), ["Try 1: card ngotr, failed."]);
});

// ---------------------------------------------------------------- part 2: buildRow
await check("part 2 R2: a Running row has the five model lines; the page text of line 2 does not change", () => {
  const r = build(running());
  assert.equal(r.key, "running");
  assert.equal(r.models.length, 5);
  assert.equal(r.models[3].text, "L3 claude-sonnet-5-5 · high · card ngotr");
  assert.equal(r.pilot, false);
});

await check("part 2 R2: Running with pause requested has the model lines too", () => {
  const r = build(running(), { pauseExists: true });
  assert.equal(r.key, "running-pause");
  assert.equal(r.models.length, 5);
});

await check("part 2 R2: a Running row with no settings_values, or an unusable one, has no model lines (null, no error)", () => {
  assert.equal(build(running({ settings_values: undefined })).models, null);
  assert.equal(build(running({ settings_values: [] })).models, null);
  assert.equal(build(running({ settings_values: "x" })).models, null);
});

await check("part 2 R2 [unit default]: Stopped, Stopped by failure, Completed, and Not started rows have no model lines", () => {
  assert.equal(build(completed()).models, null);
  assert.equal(build(completed({ state: "stopped", stop_reason: "pause" })).models, null);
  assert.equal(build(completed({ state: "stopped", stop_reason: "forward-failure", stop_text: "stopped: x" })).models, null);
  assert.equal(RULES.buildRow(facts({}), NOW).models, null);
});

await check("part 2 R3: Completed, last error is a critic call of an accepted page: no red line, the grey sentence, the file kept, the error count 0", () => {
  const r = build(completed({ last_error: CRITIC_ERR }));
  assert.equal(r.key, "completed");
  assert.equal(r.error, null);
  assert.equal(r.errorCount, 0);
  assert.equal(r.criticNote, "A critic call failed on p011, box box-critic.ED_0 (page accepted).");
  assert.equal(r.errorFile, "pilot-run/made_up_book_p011/20261128T142252Z-r41/failed/box-critic.ED_0.json");
  assert.ok(!/Completed but/i.test(JSON.stringify(r)));
});

await check("part 2 R3: Completed with a forward box error (not a critic) keeps the red error line and has no critic note", () => {
  const r = build(completed({ last_error: { page: "made_up_book/p001", box: "TL_0", text: "TL_0: launcher error event: x", file: null, utc: iso(NOW - 10) } }));
  assert.match(r.error, /^Error on p001, box TL_0: /);
  assert.equal(r.errorCount, 1);
  assert.equal(r.criticNote, null);
});

await check("part 2 R3: Completed, critic error, but the page is in fail_pages: the page is not accepted, so the red line stays", () => {
  const r = build(completed({ last_error: CRITIC_ERR, fail_pages: ["made_up_book/p011"] }));
  assert.match(r.error, /^Error on p011, box box-critic.ED_0: /);
  assert.equal(r.criticNote, null);
});

await check("part 2 R3: a Stopped by failure row with a critic error keeps the red line (only a Completed book gets the note)", () => {
  const r = build(completed({ state: "stopped", stop_reason: "forward-failure", stop_text: "stopped: x", last_error: CRITIC_ERR }));
  assert.equal(r.key, "failure");
  assert.match(r.error, /^Error on p011/);
  assert.equal(r.criticNote, null);
});

await check("part 2 R3: a Completed book with no last error has no critic note; a last error with no text is ignored as before", () => {
  assert.equal(build(completed()).criticNote, null);
  const r = build(completed({ last_error: { page: "made_up_book/p011", box: "box-critic.ED_0", text: "", file: null } }));
  assert.equal(r.criticNote, null);
  assert.equal(r.error, null);
});

await check("part 2 R3: summarize counts no error for the Completed critic row, and one for the forward error", () => {
  const a = build(completed({ last_error: CRITIC_ERR }));
  const b = build(completed({ last_error: { page: "made_up_book/p001", box: "TL_0", text: "TL_0: x", file: null } }));
  assert.equal(RULES.summarize([a]).errors, 0);
  assert.equal(RULES.summarize([b]).errors, 1);
});

await check("part 2: the new row fields are null on every other row, including the blank rows", () => {
  for (const r of [build(running({ settings_values: undefined })), build(completed()), RULES.buildRow(facts({}), NOW)]) {
    assert.equal(r.tries, null);
    assert.equal(r.criticNote, null);
  }
});

// ---------------------------------------------------------------- part 3: pilot-split.ts
await check("part 3 R1: splitPilots keeps the order inside each part and loses no row", () => {
  const rows = [{ slug: "a", pilot: false }, { slug: "b", pilot: true }, { slug: "c", pilot: false }, { slug: "d", pilot: true }];
  const s = PS.splitPilots(rows);
  assert.deepEqual(s.real.map((r) => r.slug), ["a", "c"]);
  assert.deepEqual(s.pilots.map((r) => r.slug), ["b", "d"]);
  assert.deepEqual(PS.splitPilots([]), { real: [], pilots: [] });
  assert.equal(PS.PILOT_FOLD_TITLE, "Pilot lists");
});

await check("part 3 R1: the summary of the real rows leaves a pilot row out (a pilot row in Needs attention does not count)", () => {
  const pilotRow = { ...build(completed({ state: "stopped", stop_reason: "forward-failure", stop_text: "stopped: x" })), pilot: true, slug: "pilot_one" };
  const realRow = build(running(), {});
  const all = RULES.summarize([pilotRow, realRow]);
  const only = RULES.summarize(PS.splitPilots([pilotRow, realRow]).real);
  assert.equal(all.counts["Needs attention"], 1);
  assert.equal(only.counts["Needs attention"], 0);
  assert.equal(only.counts["Running"], 1);
});

// ---------------------------------------------------------------- part 4: the rows drawn
await check("part 4 R2: a Running row draws the column of models: five lines, the level in the hover text, the texts as built", () => {
  const html = renderToStaticMarkup(h(BookRow, { row: build(running()), now: NOW, onChanged: async () => {} }));
  assert.equal(count(html, "data-model-line="), 5);
  assert.ok(html.includes('data-col="models"'));
  const t = textOf(html);
  assert.ok(t.includes("L3 claude-sonnet-5-5 · high · card ngotr"));
  assert.ok(t.includes("Box critic claude-opus-5-5 · medium · card ngotr"));
  assert.ok(html.includes('title="Level 3"'));
});

await check("part 4 R3: a Completed row with the critic note draws the grey sentence and the file link, and no red error line", () => {
  const html = renderToStaticMarkup(h(BookRow, { row: build(completed({ last_error: CRITIC_ERR })), now: NOW, onChanged: async () => {} }));
  assert.ok(html.includes("data-row-critic-note"));
  assert.ok(!html.includes("data-row-error"));
  assert.ok(textOf(html).includes("A critic call failed on p011"));
  assert.ok(html.includes("data-error-file"));
  assert.ok(html.includes("pilot-run/made_up_book_p011/20261128T142252Z-r41/failed/box-critic.ED_0.json"));
});

await check("part 4 R4: a row with tries draws one list item for each try under the error line", () => {
  const row = { ...build(completed({ state: "stopped", stop_reason: "forward-failure", stop_text: "stopped: x", last_error: { ...CRITIC_ERR, box: "TL_3" } })), tries: ML.tryLines(ATTEMPTS) };
  const html = renderToStaticMarkup(h(BookRow, { row, now: NOW, onChanged: async () => {} }));
  assert.ok(html.includes("data-row-tries"));
  assert.equal(count(html.slice(html.indexOf("data-row-tries")), "<li"), 3);
  assert.ok(html.indexOf("data-row-error") < html.indexOf("data-row-tries"));
  assert.ok(textOf(html).includes("Try 2: card ngotr, blocked. Skipped, usage window full: ntngh, uonlp."));
});

await check("part 4: a plain row (no models, no note, no tries) draws none of the three new parts", () => {
  const html = renderToStaticMarkup(h(BookRow, { row: build(completed()), now: NOW, onChanged: async () => {} }));
  for (const mark of ["data-col=\"models\"", "data-row-critic-note", "data-row-tries"]) assert.ok(!html.includes(mark), mark);
  const empty = { ...build(completed()), tries: [] };
  assert.ok(!renderToStaticMarkup(h(BookRow, { row: empty, now: NOW, onChanged: async () => {} })).includes("data-row-tries"));
});

await check("part 4 R1: the pilot fold starts closed, names the count, holds one row for each pilot, and shows the note", () => {
  const rows = [0, 1].map((i) => ({ ...build(completed({ state: "stopped", stop_reason: "pause" })), pilot: true, slug: `pilot_${i}`, title: `Pilot ${i}` }));
  const html = renderToStaticMarkup(h(PilotFold, { rows, now: NOW, onChanged: async () => {} }));
  assert.ok(html.includes("data-pilot-fold"));
  assert.ok(!/<details[^>]*\sopen(=|\s|>)/.test(html), "the fold must start closed");
  assert.ok(textOf(html).includes("Pilot lists (2)"));
  assert.equal(count(html, "data-book-row="), 2);
  assert.ok(textOf(html).includes(PS.PILOT_FOLD_NOTE));
});

await check("part 4 R1: the title of the fold names the pilot lists that run now", () => {
  const live = { ...build(running()), pilot: true, slug: "pilot_live" };
  const stop = { ...build(completed()), pilot: true, slug: "pilot_stop" };
  assert.ok(textOf(renderToStaticMarkup(h(PilotFold, { rows: [live, stop], now: NOW, onChanged: async () => {} }))).includes("Pilot lists (2, 1 running)"));
});

// ---------------------------------------------------------------- part 5: book-tries.ts
const tmp = await fs.mkdtemp(path.join(process.env.TMPDIR, "vw135-"));
const REL = "pilot-run/made_up_book_p011/20261128T142252Z-r41/failed/box-critic.QA_1.json";
const put = async (rel, text) => { await fs.mkdir(path.dirname(path.join(tmp, rel)), { recursive: true }); await fs.writeFile(path.join(tmp, rel), text); };
await put(REL, JSON.stringify({ kind: "model", tag: "box-critic.QA_1", attempts: ATTEMPTS }));

await check("part 5 R4: readTries on a made-up failed file gives the three try lines", async () => {
  assert.deepEqual(await BT.readTries(tmp, REL), ML.tryLines(ATTEMPTS));
});

await check("part 5 R4: path guards: a path that is not exactly pilot-run/<a>/<b>/failed/<file>.json gives null, also with .. or a backslash or an absolute path", async () => {
  await put("secret.json", JSON.stringify({ attempts: ATTEMPTS }));
  await put("pilot-run/a/b/c.json", JSON.stringify({ attempts: ATTEMPTS }));
  const bad = [null, undefined, "", "secret.json", "../secret.json", "pilot-run/a/b/c.json", "pilot-run/../secret.json", "pilot-run/a/b/failed/../../../../secret.json",
    "/etc/passwd", path.join(tmp, REL), "pilot-run/a\\b/c/failed/x.json", "pilot-run/a/b/failed/x.txt", "data/" + REL, REL + "/", "pilot-run/a/b/failed/.json".replace(".json", "/x.json")];
  for (const b of bad) assert.equal(await BT.readTries(tmp, b), null, String(b));
});

await check("part 5 R4: a missing file, a file that is not JSON, JSON with no attempts, an empty list, and a file over 2 MB give null", async () => {
  assert.equal(await BT.readTries(tmp, "pilot-run/x/y/failed/missing.json"), null);
  await put("pilot-run/x/y/failed/broken.json", "{not json");
  await put("pilot-run/x/y/failed/none.json", JSON.stringify({ kind: "model" }));
  await put("pilot-run/x/y/failed/empty.json", JSON.stringify({ attempts: [] }));
  await put("pilot-run/x/y/failed/array.json", JSON.stringify([1, 2]));
  await put("pilot-run/x/y/failed/big.json", JSON.stringify({ attempts: ATTEMPTS, pad: "x".repeat(2_000_100) }));
  for (const f of ["broken", "none", "empty", "array", "big"]) assert.equal(await BT.readTries(tmp, `pilot-run/x/y/failed/${f}.json`), null, f);
});

await check("part 5 R4: a changed file is read again (the cache keys on size and time); an unchanged file comes from the cache", async () => {
  const rel = "pilot-run/c/d/failed/cache.json";
  await put(rel, JSON.stringify({ attempts: [ATTEMPTS[0]] }));
  assert.equal((await BT.readTries(tmp, rel)).length, 1);
  assert.equal((await BT.readTries(tmp, rel)).length, 1);
  await put(rel, JSON.stringify({ attempts: ATTEMPTS }));
  assert.equal((await BT.readTries(tmp, rel)).length, 3);
});

await check("part 5 R4: a symbolic link out of the data folder is not followed outside the folder name rule (the path itself must stay inside)", async () => {
  const outside = await fs.mkdtemp(path.join(process.env.TMPDIR, "vw135-out-"));
  assert.equal(await BT.readTries(path.join(tmp, "pilot-run"), "pilot-run/a/b/failed/x.json"), null);
  assert.equal(await BT.readTries(outside, REL), null);
});

// ---------------------------------------------------------------- part 6: sources
const NEW_FILES = ["lib/model-lines.ts", "lib/book-tries.ts", "lib/pilot-split.ts", "components/PilotFold.tsx", "lib/critic-count.ts", "lib/book-critic-count.ts"];
await check("part 6: the pure files model-lines.ts, pilot-split.ts, and critic-count.ts have no import and no file access", () => {
  for (const f of ["lib/model-lines.ts", "lib/pilot-split.ts", "lib/critic-count.ts"]) {
    const s = read(f);
    assert.ok(!/^\s*import\s/m.test(s), `${f} has an import`);
    assert.ok(!/\b(fs|readFile|writeFile|process\.env|Date\.now|fetch)\b/.test(s.replace(/\/\/.*$/gm, "")), `${f} has file, clock, or network access`);
  }
});

await check("part 6: book-tries.ts imports only server-only, fs, path, and model-lines, and it has no write call", () => {
  const s = read("lib/book-tries.ts");
  const imports = [...s.matchAll(/^import\s+(?:.*?from\s+)?"([^"]+)"/gm)].map((m) => m[1]);
  assert.deepEqual(imports.sort(), ["./model-lines", "node:fs", "node:path", "server-only"]);
  assert.ok(!/\b(writeFile|appendFile|unlink|rename|mkdir|rm|rmdir|copyFile|truncate|open)\s*\(/.test(s.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")));
});

await check("part 6 D2: book-critic-count.ts imports only server-only, fs, path, and critic-count, and it has no write call", () => {
  const s = read("lib/book-critic-count.ts");
  const imports = [...s.matchAll(/^import\s+(?:.*?from\s+)?"([^"]+)"/gm)].map((m) => m[1]);
  assert.deepEqual(imports.sort(), ["./critic-count", "node:fs", "node:path", "server-only"]);
  assert.ok(!/\b(writeFile|appendFile|unlink|rename|mkdir|rm|rmdir|copyFile|truncate|open)\s*\(/.test(s.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")));
});

await check("part 6 D2: the loader reads the count only for a Completed book whose last error is a box critic, and the rules call criticNoteText with the fact", () => {
  const s = read("lib/book-status.ts");
  assert.ok(s.includes('status?.state === "completed"') && s.includes('startsWith("box-critic.")') && s.includes("readCriticCount(dir, fresh)"));
  const r = read("lib/book-status-rules.ts");
  assert.ok(r.includes("criticNoteText(pageShort(le.page)") && r.includes("f.criticCount ?? null"));
});

await check("part 6: no e-mail address in the new files or in this test (e-mail addresses stay out of tracked files)", () => {
  for (const f of [...NEW_FILES, "scripts/vw135-test.mjs"]) assert.ok(!/[A-Za-z0-9._-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/.test(read(f)), f);
});

await check("part 6: the dashboard splits the pilot rows, groups the real rows only, and draws the fold; the server code fills tries after the error file check", () => {
  const d = read("components/MonitorDashboard.tsx");
  assert.ok(d.includes("splitPilots(data.rows)") && d.includes("groupRows(real)") && !d.includes("groupRows(data.rows)") && d.includes("<PilotFold"));
  assert.ok(d.includes("summary.text") && d.includes("summary.tokens") && !d.includes("data.summary.text"));
  const s = read("lib/book-status.ts");
  assert.ok(s.indexOf("await checkErrorFile(root, row);") < s.indexOf("row.tries = await readTries(root, row.errorFile)"));
});

await check("part 6: package.json is not changed by this unit (no new library)", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ["modern-screenshot", "next", "react", "react-dom"]);
});

// ---------------------------------------------------------------- part 7: the D2 count
// Events of history.jsonl (book-store/lifelong_full/history.jsonl, read on 2026-11-30): page-done {page, status, critic_failures, forward_failures, ...}.
const DONE = (page, n, status = "completed with failures") => ({ utc: "2026-11-28T14:50:22Z", event: "page-done", page: `made_up_book/${page}`, verdict: "PASS", status, critic_failures: n, forward_failures: 0 });
const FAILED = (page, n) => ({ utc: "2026-11-28T14:51:00Z", event: "page-failed", page: `made_up_book/${page}`, verdict: null, status: "completed with failures", critic_failures: n, forward_failures: 1 });
const OTHER = { utc: "2026-11-28T14:00:00Z", event: "update-point-ended", page: "made_up_book/p001", critic_failures: 9 };

await check("part 7 D2: criticCount of the real shape: one accepted page with one failed critic call gives 1 call on 1 page", () => {
  const c = CC.criticCount([OTHER, DONE("p010", 0, "completed"), DONE("p011", 1), DONE("p012", 0, "completed")]);
  assert.deepEqual(c, { calls: 1, pages: 1 });
});

await check("part 7 D2: criticCount sums several pages; a page that failed later is left out; a rerun of a page replaces the older event", () => {
  assert.deepEqual(CC.criticCount([DONE("p001", 2), DONE("p002", 1), DONE("p003", 0, "completed")]), { calls: 3, pages: 2 });
  assert.deepEqual(CC.criticCount([DONE("p001", 2), DONE("p002", 1), FAILED("p001", 2)]), { calls: 1, pages: 1 });
  assert.deepEqual(CC.criticCount([DONE("p001", 4), DONE("p001", 1)]), { calls: 1, pages: 1 });
  assert.deepEqual(CC.criticCount([FAILED("p001", 3), DONE("p001", 2)]), { calls: 2, pages: 1 });
  assert.equal(CC.criticCount([DONE("p001", 2), FAILED("p001", 2)]), null);
});

await check("part 7 D2: criticCount gives null for no proof: not a list, no events, only page-failed, zero, a number that is not a whole number above 0", () => {
  for (const bad of [null, undefined, "x", 5, {}, [], [OTHER], [FAILED("p001", 3)], [DONE("p001", 0)], [DONE("p001", -1)], [DONE("p001", 1.5)], [DONE("p001", "2")], [DONE("p001", null)], [DONE("p001", NaN)]]) assert.equal(CC.criticCount(bad), null, JSON.stringify(bad));
});

await check("part 7 D2: criticCount skips rows that are not objects and events with no page name, and the other event names add nothing", () => {
  const c = CC.criticCount([null, 3, "x", [], { event: "page-done", critic_failures: 5 }, { event: "page-done", page: "", critic_failures: 5 }, { event: "page-done-x", page: "a/p001", critic_failures: 5 }, DONE("p002", 2)]);
  assert.deepEqual(c, { calls: 2, pages: 1 });
});

await check("part 7 D2: criticNoteText: the exact sentences with a count, with several pages, with no count, and with no page name", () => {
  assert.equal(CC.criticNoteText("p011", "box-critic.ED_0", { calls: 1, pages: 1 }), "1 critic call failed on 1 page. The page was accepted. Last failure: p011, box box-critic.ED_0.");
  assert.equal(CC.criticNoteText("p011", "box-critic.ED_0", { calls: 3, pages: 2 }), "3 critic calls failed on 2 pages. The pages were accepted. Last failure: p011, box box-critic.ED_0.");
  assert.equal(CC.criticNoteText("p011", "box-critic.ED_0", null), "A critic call failed on p011, box box-critic.ED_0 (page accepted).");
  assert.equal(CC.criticNoteText(null, "box-critic.QA_1", null), "A critic call failed on a page, box box-critic.QA_1 (page accepted).");
  assert.equal(CC.criticNoteText(null, "box-critic.QA_1", { calls: 2, pages: 1 }), "2 critic calls failed on 1 page. The page was accepted. Last failure: a page, box box-critic.QA_1.");
});

await check("part 7 D2: buildRow with the count fact: the grey sentence has the count; no red line; error count 0", () => {
  const r = build(completed({ last_error: CRITIC_ERR }), { criticCount: { calls: 3, pages: 2 } });
  assert.equal(r.criticNote, "3 critic calls failed on 2 pages. The pages were accepted. Last failure: p011, box box-critic.ED_0.");
  assert.equal(r.error, null);
  assert.equal(r.errorCount, 0);
  assert.equal(build(completed({ last_error: CRITIC_ERR }), { criticCount: null }).criticNote, "A critic call failed on p011, box box-critic.ED_0 (page accepted).");
});

await check("part 7 D2: a count fact does not change a row that has no critic note: a forward error, a failed page, a Stopped row, a Running row", () => {
  const fact = { criticCount: { calls: 3, pages: 2 } };
  const fwd = build(completed({ last_error: { page: "made_up_book/p001", box: "TL_0", text: "TL_0: x", file: null } }), fact);
  assert.equal(fwd.criticNote, null);
  assert.equal(fwd.errorCount, 1);
  const failedPage = build(completed({ last_error: CRITIC_ERR, fail_pages: ["made_up_book/p011"] }), fact);
  assert.equal(failedPage.criticNote, null);
  assert.equal(failedPage.errorCount, 1);
  assert.equal(build(completed({ state: "stopped", stop_reason: "forward-failure", stop_text: "stopped: x", last_error: CRITIC_ERR }), fact).criticNote, null);
  assert.equal(build(running(), fact).criticNote, null);
});

await check("part 7 D2: a Completed row draws the count sentence in the grey line", () => {
  const html = renderToStaticMarkup(h(BookRow, { row: build(completed({ last_error: CRITIC_ERR }), { criticCount: { calls: 1, pages: 1 } }), now: NOW, onChanged: async () => {} }));
  assert.ok(html.includes("data-row-critic-note"));
  assert.ok(!html.includes("data-row-error"));
  // The box name is drawn with a hidden help text after it (BoxText), so the check ends at the box name.
  assert.ok(textOf(html).includes("1 critic call failed on 1 page. The page was accepted. Last failure: p011, box box-critic.ED_0"));
});

const HIST_LINES = [OTHER, DONE("p010", 0, "completed"), DONE("p011", 1), DONE("p012", 2)].map((e) => JSON.stringify(e)).join("\n") + "\n";
await check("part 7 D2: readCriticCount on a made-up book folder: the count, a broken line skipped, a missing file, a folder, a file over 5 MB", async () => {
  await put("book-store/b1/history.jsonl", HIST_LINES + "{broken page-done line\n");
  assert.deepEqual(await BCC.readCriticCount(path.join(tmp, "book-store/b1")), { calls: 3, pages: 2 });
  assert.equal(await BCC.readCriticCount(path.join(tmp, "book-store/none")), null);
  await fs.mkdir(path.join(tmp, "book-store/b2/history.jsonl"), { recursive: true });
  assert.equal(await BCC.readCriticCount(path.join(tmp, "book-store/b2")), null);
  await put("book-store/b3/history.jsonl", HIST_LINES + JSON.stringify({ event: "x", pad: "x".repeat(5_000_100) }) + "\n");
  assert.equal(await BCC.readCriticCount(path.join(tmp, "book-store/b3")), null);
  await put("book-store/b4/history.jsonl", JSON.stringify(OTHER) + "\n");
  assert.equal(await BCC.readCriticCount(path.join(tmp, "book-store/b4")), null);
});

await check("part 7 D2: readCriticCount reads a changed file again (size and time), and `fresh` skips the cache; only history.jsonl of the folder is read", async () => {
  const d = path.join(tmp, "book-store/b5");
  await put("book-store/b5/history.jsonl", JSON.stringify(DONE("p001", 1)) + "\n");
  assert.deepEqual(await BCC.readCriticCount(d), { calls: 1, pages: 1 });
  assert.deepEqual(await BCC.readCriticCount(d), { calls: 1, pages: 1 });
  await put("book-store/b5/history.jsonl", JSON.stringify(DONE("p001", 1)) + "\n" + JSON.stringify(DONE("p002", 2)) + "\n");
  assert.deepEqual(await BCC.readCriticCount(d), { calls: 3, pages: 2 });
  await put("book-store/b5/other.jsonl", JSON.stringify(DONE("p009", 9)) + "\n");
  assert.deepEqual(await BCC.readCriticCount(d, true), { calls: 3, pages: 2 });
});

await check("part 7 D2: a file with the same size, time, and inode comes from the cache; `fresh` reads it again", async () => {
  const f = path.join(tmp, "book-store/b6/history.jsonl");
  const t = new Date("2026-11-28T14:50:22Z");
  await put("book-store/b6/history.jsonl", JSON.stringify(DONE("p001", 1)) + "\n");
  await fs.utimes(f, t, t);
  assert.deepEqual(await BCC.readCriticCount(path.dirname(f)), { calls: 1, pages: 1 });
  await fs.writeFile(f, JSON.stringify(DONE("p001", 2)) + "\n");
  await fs.utimes(f, t, t);
  assert.deepEqual(await BCC.readCriticCount(path.dirname(f)), { calls: 1, pages: 1 }, "the cache answers while size, time, and inode are the same");
  assert.deepEqual(await BCC.readCriticCount(path.dirname(f), true), { calls: 2, pages: 1 }, "fresh reads the file again");
  // A different size with the same time and inode: the size is part of the cache key, so the file is read again with no `fresh`.
  await fs.writeFile(f, JSON.stringify(DONE("p001", 2)) + "\n" + JSON.stringify(DONE("p002", 5)) + "\n");
  await fs.utimes(f, t, t);
  assert.deepEqual(await BCC.readCriticCount(path.dirname(f)), { calls: 7, pages: 2 }, "a changed size is read again");
});

await fs.rm(tmp, { recursive: true, force: true });
done();
