// VW137 (card P54.14): server-free test of the tab title of the Monitor dashboard `/` on this Mac. It counts the real rows only, as the summary line does.
// Owner: Q-A 3:164.2 "Own closed fold" and the accepted default D5 of unit VW135 (Q-A 3:165.4): the summary line, the tab title and the token line leave pilot rows out.
// Fault found in the live check of 2026-11-30 18:54 PST: the summary line said "4 needs attention", the tab title said "(5) Monitor dashboard". The server title
// (app/app/page.tsx, generateMetadata) read `data.summary`, which counts the pilot row too. The unit VW135 test did not see it: it tested only the client part.
//   part 1  lib/monitor-summary.ts: realSummary and monitorTitle on made-up rows (a pilot row in Needs attention does not count)
//   part 2  the real page: generateMetadata of app/app/page.tsx on a made-up data folder gives the title from the same rule
//   part 3  the sources: the page and the dashboard use the one helper; no other place reads the count from data.summary for a title
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw137-test.mjs. The last line is "<n> passed, <m> failed". No network, no server, no real data.
import assert from "node:assert/strict";
import { readFileSync, promises as fs } from "node:fs";
import path from "node:path";
import { checker, installAppHooks, madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
if (!process.env.TMPDIR) throw new Error("Set TMPDIR to a folder of the unit.");
installAppHooks(app, "/");
globalThis.fetch = async () => {
  throw new Error("Network is disabled in VW137 tests.");
};
const read = (rel) => readFileSync(path.join(app, rel), "utf8");
const { check, done } = checker();

const RULES = await import("../lib/book-status-rules.ts");
const MS = await import("../lib/monitor-summary.ts");

const NOW = 1_800_000_000;
const iso = (sec) => new Date(sec * 1000).toISOString().replace(/\.\d+Z$/, "Z");
const facts = (o) => ({
  slug: "made_up_book", title: "Made up book", bookPages: 20, status: null, statusUnreadable: false, statusFile: "book-store/made_up_book/status.json",
  pauseExists: false, mark: null, markUnreadable: false, pidAlive: true, runNumber: 1, derived: null, phase2Ready: true, refusal: null, ...o,
});
// A stopped book with a forward failure: group "Needs attention". A running book: group "Running". Same shapes as the unit VW135 test.
const stopped = () => ({ state: "stopped", stop_reason: "forward-failure", stop_text: "stopped: x", phase: "agent-phase-4", pid: null, updated_utc: iso(NOW - 3600), pages_done: 3, pages_total: 20, book_pages: 20, fail_pages: [] });
const running = () => ({ state: "running", phase: "agent-phase-4", pid: 4242, heartbeat_utc: iso(NOW - 5), started_utc: iso(NOW - 600), updated_utc: iso(NOW - 5), running_page: "made_up_book/p003", running_boxes: ["QA_1"], pages_done: 2, pages_total: 20, book_pages: 20, run_id: "2026-11-28T00:58:55-08:00" });
const build = (status, slug, pilot = false) => ({ ...RULES.buildRow(facts({ status, slug }), NOW), slug, pilot });
const data = (rows) => ({ ok: true, error: null, generatedAt: NOW, rows, summary: RULES.summarize(rows), lastListEnd: null, noRun: false });

// ---------------------------------------------------------------- part 1: the helper

await check("part 1: the made-up rows are what the test says (a stopped row is Needs attention, a running row is Running)", () => {
  assert.equal(build(stopped(), "a").group, "Needs attention");
  assert.equal(build(running(), "b").group, "Running");
});

await check("part 1: realSummary leaves a pilot row out: the old summary says 2 needs attention, the real summary says 1", () => {
  const rows = [build(stopped(), "real_a"), build(stopped(), "pilot_a", true), build(running(), "real_b")];
  const d = data(rows);
  assert.equal(d.summary.counts["Needs attention"], 2, "the old summary counts the pilot row");
  const r = MS.realSummary(d);
  assert.equal(r.real.length, 2);
  assert.equal(r.pilots.length, 1);
  assert.equal(r.pilots[0].slug, "pilot_a");
  assert.equal(r.summary.counts["Needs attention"], 1);
  assert.equal(r.summary.counts["Running"], 1);
  assert.ok(r.summary.text.startsWith("1 needs attention"));
});

await check("part 1: realSummary with no pilot row gives the summary of the data itself (the same object)", () => {
  const d = data([build(stopped(), "real_a"), build(running(), "real_b")]);
  const r = MS.realSummary(d);
  assert.equal(r.summary, d.summary);
  assert.equal(r.pilots.length, 0);
  assert.equal(r.real.length, 2);
});

await check("part 1: monitorTitle: a pilot row in Needs attention gives no prefix; a real row gives (1); the old rule would give (2)", () => {
  const onlyPilot = data([build(stopped(), "pilot_a", true), build(running(), "real_b")]);
  assert.equal(RULES.tabTitle(onlyPilot.summary.counts["Needs attention"]), "(1) Monitor dashboard", "the old rule shows the fault");
  assert.equal(MS.monitorTitle(onlyPilot), "Monitor dashboard");
  const both = data([build(stopped(), "real_a"), build(stopped(), "pilot_a", true)]);
  assert.equal(RULES.tabTitle(both.summary.counts["Needs attention"]), "(2) Monitor dashboard");
  assert.equal(MS.monitorTitle(both), "(1) Monitor dashboard");
  assert.equal(MS.monitorTitle(data([])), "Monitor dashboard");
});

await check("part 1: the token line follows the same rule: the real summary sums the tokens of the real rows only", () => {
  const withTokens = (row, n) => ({ ...row, tokens: { input: n, output: n, cacheRead: 0, cacheWrite: 0 }, tokensMissing: 0 });
  const rows = [withTokens(build(running(), "real_b"), 10), withTokens(build(stopped(), "pilot_a", true), 1000)];
  const all = RULES.summarize(rows).tokens;
  const real = MS.realSummary(data(rows)).summary.tokens;
  assert.notDeepEqual(real, all);
  assert.deepEqual(real, RULES.summarize([rows[0]]).tokens);
});

// ---------------------------------------------------------------- part 2: the real page

const { root, w } = await madeUpRoot("vw137-");
await w("book-store/made_up_stopped/status.json", { ...stopped(), run_id: "2026-11-28T00:58:55-08:00" });
const cfg = path.join(root, "..", "vw137-viewer.config.json");
await fs.writeFile(cfg, JSON.stringify({ translatorDataDir: root, translatorConfigDir: path.join(root, "no-config"), monitor: true }));
process.env.VIEWER_CONFIG = cfg;
const Page = await import("../app/page.tsx");

await check("part 2: generateMetadata of the page gives the title of the helper on a made-up data folder with one stopped real book", async () => {
  const md = await Page.generateMetadata();
  const { loadMonitor } = await import("../lib/book-status.ts");
  const d = await loadMonitor(NOW * 1000);
  const real = d.rows.filter((r) => !r.pilot);
  assert.ok(real.length >= 1, `rows: ${d.rows.length}`);
  assert.equal(md.title, MS.monitorTitle(d));
  const needs = real.filter((r) => r.group === "Needs attention").length;
  assert.equal(md.title, needs > 0 ? `(${needs}) Monitor dashboard` : "Monitor dashboard");
});

// ---------------------------------------------------------------- part 3: the sources

await check("part 3: the page title comes from monitorTitle(await load()); the page does not read summary.counts itself", () => {
  const p = read("app/page.tsx");
  assert.ok(p.includes('import { monitorTitle } from "@/lib/monitor-summary"'));
  assert.ok(p.includes("title: monitorTitle(await load())"));
  assert.ok(!p.includes("summary.counts") && !/tabTitle\(/.test(p));
});

await check("part 3: the dashboard gets the real rows, the pilot rows and the summary from realSummary(data); no direct data.summary", () => {
  const d = read("components/MonitorDashboard.tsx");
  assert.ok(d.includes('import { monitorTitle, realSummary } from "@/lib/monitor-summary"'));
  assert.ok(d.includes("const { real, pilots, summary } = realSummary(data);"));
  assert.ok(!d.includes("data.summary") && !d.includes("summarize("));
  assert.ok(d.includes("const title = monitorTitle(data);") && d.includes("document.title = title;") && !d.includes("tabTitle("));
});

await check("part 3: lib/monitor-summary.ts imports only book-status-rules and pilot-split (no server file) and has no e-mail address", () => {
  const s = read("lib/monitor-summary.ts");
  const imports = [...s.matchAll(/^import .* from "([^"]+)";/gm)].map((m) => m[1]);
  assert.deepEqual(imports.sort(), ["./book-status-rules", "./pilot-split"]);
  assert.ok(!/[A-Za-z0-9._-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/.test(s));
});

done();
