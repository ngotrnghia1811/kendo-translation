// Unit VW147 (Q-A 3:16.5 and 3:16.6): Test the latest run and the fixed Running order.
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { checker, installAppHooks, jl, madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app, "/");
const require = createRequire(path.join(app, "package.json"));
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { compareRows, orderRows } = await import("../lib/row-order.ts");
const { buildRow, groupRows, GROUPS } = await import("../lib/book-status-rules.ts");
const { deriveRunTimes, parseRunHistory, runTimesTitle } = await import("../lib/run-times.ts");
const { readRunHistory, readRunTimes } = await import("../lib/run-times-load.ts");
const BookRow = (await import("../components/BookRow.tsx")).default;
const { check, done } = checker();

const running = (slug, title, eventEpoch) => ({ slug, title, group: "Running", eventEpoch });
const slugs = (rows) => rows.map((row) => row.slug);
const ordered = (rows) => slugs(orderRows(rows, GROUPS));
const runs = [running("z", "Alpha", 5), running("twin_b", "Beta", 100), running("twin_a", "Beta", 1), running("a", "alpha", 9), running("gamma", "", 30), running("delta", undefined, null), running("accent", "Álpha", 200)];
const expected = ["z", "a", "twin_a", "twin_b", "delta", "gamma", "accent"];

await check("Running uses code-unit names, then raw name, then slug, for every input order", () => {
  const perms = (list) => list.length < 2 ? [list] : list.flatMap((value, i) => perms(list.filter((_, j) => i !== j)).map((rest) => [value, ...rest]));
  for (const [i, permutation] of perms(runs).entries()) {
    assert.deepEqual(ordered(permutation.map((row, j) => ({ ...row, eventEpoch: ((j + 1) * 4271 * (i + 13)) % 97 }))), expected);
  }
});

const other = GROUPS.filter((group) => group !== "Running").flatMap((group, i) => [
  { slug: `${i}_x`, title: "A", group, eventEpoch: 100 },
  { slug: `${i}_y`, title: "C", group, eventEpoch: 300 },
  { slug: `${i}_z`, title: "B", group, eventEpoch: 300 },
  { slug: `${i}_u`, title: "D", group, eventEpoch: null },
  { slug: `${i}_w`, title: "E", group, eventEpoch: NaN },
]);
const unknown = { slug: "unknown", group: "Unknown", eventEpoch: 999 };
await check("other groups preserve event order or Not started slug order", () => {
  const wanted = ["0", "1", "2", "3", "4"].map((i) => (i === "4" ? ["u", "w", "x", "y", "z"] : ["y", "z", "x", "u", "w"]).map((s) => `${i}_${s}`));
  assert.deepEqual(ordered([unknown, ...runs, ...other].reverse()), [...wanted[0], ...wanted[1], ...expected, ...wanted[2], ...wanted[3], ...wanted[4], "unknown"]);
});

await check("strict total order for distinct slugs across all groups", () => {
  const cmp = (a, b) => compareRows(a, b, GROUPS);
  const rows = [...runs, ...other, unknown];
  for (const a of rows) for (const b of rows) {
    assert.ok(cmp(a, b) === -cmp(b, a));
    assert.equal(cmp(a, b) === 0, a === b);
    for (const c of rows) if (cmp(a, b) < 0 && cmp(b, c) < 0) assert.ok(cmp(a, c) < 0);
  }
});

const epoch = (stamp) => Date.parse(stamp) / 1000;
const now = epoch("2026-12-06T01:10:00Z");
const phase = "agent-phase-4";
const evt = (event, utc, more = {}) => ({ event, utc, ...more });
const start = evt("start", "2026-12-05T18:54:01Z", { phase, pages_done: 60, first_page: "fixture/p061" });
const stopped = evt("stopped", "2026-12-05T22:36:26Z", { reason: "forward-failure", text: "stopped: page fixture/p066 completed with failures (TS_1: launcher error details" });
const oldStart = evt("start", "2026-12-05T17:00:00Z", { phase, pages_done: 55 });
const oldStop = evt("stopped", "2026-12-05T18:00:00Z", { reason: "ctrl-c" });
const resumed = evt("resumed", "2026-12-05T18:54:02Z", { phase });
const status = { phase, pages_done: 65, pages_total: 150, last_accepted_page: "fixture/p065", updated_utc: "2026-12-05T22:40:00Z" };
const donePage = evt("page-done", "2026-12-05T20:00:00Z");
const runningStart = evt("start", "2026-12-05T06:13:38Z", { phase, pages_done: 63, first_page: "p064" });
const runningStatus = { ...status, state: "running", pages_done: 83, pages_total: 241, last_accepted_page: "p083", heartbeat_utc: "2026-12-06T01:09:50Z" };
const runningRT = deriveRunTimes([runningStart, stopped], runningStatus, "running");
const stoppedRT = deriveRunTimes([oldStart, oldStop, start, resumed, stopped], status, "failure");
const completeRT = deriveRunTimes([start, evt("completed", "2026-12-05T22:36:26Z")], { ...status, pages_total: 65 }, "completed");

await check("running and running with pause requested share the Running group", () => {
  const facts = { slug: "fx", title: "Fixture", status: runningStatus, pidAlive: true };
  const a = buildRow(facts, now);
  const b = buildRow({ ...facts, slug: "fx_pause", pauseExists: true }, now);
  assert.deepEqual([a.key, b.key], ["running", "running-pause"]);
  assert.deepEqual(groupRows([b, a]).find((entry) => entry.group === "Running")?.rows.map((r) => r.slug), ["fx", "fx_pause"]);
  assert.equal(deriveRunTimes([start, stopped], status, b.key).stopEpoch, null);
});

await check("last start wins, resumed is not a start, and page counts use the status difference", () => {
  assert.equal(stoppedRT.startEpoch, epoch(start.utc));
  assert.equal(stoppedRT.pagesThisRun, 5);
  assert.equal(stoppedRT.firstPage, "p061");
  assert.equal(stoppedRT.lastPage, "p065");
  assert.equal(deriveRunTimes([{ ...start, pages_done: 0 }], status, "running").pagesThisRun, 65);
  assert.equal(deriveRunTimes([start], { ...status, pages_done: 59 }, "running").pagesThisRun, null);
  assert.equal(deriveRunTimes([start], { ...status, pages_done: Infinity }, "running").pagesThisRun, null);
});

await check("missing start count uses page events, foreign phase gets no events", () => {
  const missing = { ...start, pages_done: undefined };
  const foreign = { ...start, phase: "agent-phase-3" };
  const rt = deriveRunTimes([oldStart, donePage, missing, donePage, foreign, donePage, stopped], status, "unexpected");
  assert.equal(rt.pagesThisRun, 1);
  assert.equal(rt.stopEpoch, null);
  assert.equal(deriveRunTimes([{ ...start, phase: undefined }, foreign], status, "running").pagesThisRun, 5);
  assert.equal(deriveRunTimes([{ ...start, pages_done: "60" }, donePage], status, "running").pagesThisRun, null);
});

await check("last stop after start wins, earlier stops cannot set the time", () => {
  const newer = { ...stopped, utc: "2026-12-05T22:38:00Z", reason: "pause" };
  assert.equal(deriveRunTimes([start, stopped, newer], status, "stopped").stopEpoch, epoch(newer.utc));
  assert.equal(deriveRunTimes([oldStart, oldStop, start], status, "stopped").stopEpoch, epoch(status.updated_utc));
  assert.equal(deriveRunTimes([start, oldStop], status, "failure").stopEpoch, epoch(status.updated_utc));
  assert.equal(deriveRunTimes([start, oldStop], { ...status, updated_utc: oldStop.utc }, "failure").stopEpoch, null);
  assert.equal(completeRT.stopEpoch, epoch(stopped.utc));
  assert.equal(deriveRunTimes([start, stopped], status, "unexpected").stopEpoch, epoch(stopped.utc));
});

await check("terminal reasons are short and do not include the launcher error", () => {
  for (const [reason, text, wanted] of [
    ["pause", null, "stopped by Pause"], ["ctrl-c", null, "stopped by Ctrl-C"],
    ["forward-failure", stopped.text, "forward failure on p066, box TS_1"],
    ["forward-failure", "launcher error", "forward failure"], ["old-rule", null, "old rule"],
  ]) assert.equal(deriveRunTimes([start, { ...stopped, reason, text }], status, "stopped").stopText, wanted);
  assert.equal(deriveRunTimes([start], { ...status, stop_reason: "pause" }, "stopped").stopText, "stopped by Pause");
});

await check("broken lines and missing fields do not break other facts", () => {
  const events = parseRunHistory(jl([null, [], 4, start]) + '{truncated\n' + jl([stopped]));
  assert.deepEqual(events, [start, stopped]);
  const unknownRT = deriveRunTimes([{ event: "start" }, { event: "stopped", utc: {} }], {}, "stopped");
  assert.equal(unknownRT.startEpoch, null);
  assert.equal(unknownRT.stopEpoch, null);
  assert.equal(unknownRT.stopText, null);
  assert.equal(deriveRunTimes([], {}, "running").pagesThisRun, null);
});

const titleRunning = "Latest run: started 2026-12-04 22:13 PST, still running (about 19 h).\nPages done in this run: 20 (p064 to p083).\nPages done in total: 83 of 241.";
const titleStopped = "Latest run: started 2026-12-05 10:54 PST, stopped 2026-12-05 14:36 PST (3 h 42 min).\nStop reason: forward failure on p066, box TS_1.\nPages done in this run: 5 (p061 to p065).\nPages done in total: 65 of 150.";
const titleCompleted = "Latest run: started 2026-12-05 10:54 PST, completed 2026-12-05 14:36 PST (3 h 42 min).\nPages done in this run: 5 (p061 to p065).\nPages done in total: 65 of 65.";
await check("exact Running, stopped and completed hover text", () => {
  for (const [rt, key, wanted] of [[runningRT, "running", titleRunning], [stoppedRT, "failure", titleStopped], [completeRT, "completed", titleCompleted]]) {
    const actual = runTimesTitle(rt, now, key);
    assert.equal(actual, wanted);
    console.log(actual);
  }
});

await check("unknown, unexpected and zero-page titles", () => {
  const rt = deriveRunTimes([start], { ...status, pages_done: 60 }, "unexpected");
  assert.equal(rt.end, "unknown");
  assert.equal(rt.stopEpoch, null);
  assert.equal(rt.lastPage, null);
  assert.equal(runTimesTitle(rt, now, "unexpected"), "Latest run: started 2026-12-05 10:54 PST.\nStop reason: no stop event written.\nPages done in this run: 0.\nPages done in total: 60 of 150.");
  assert.equal(runTimesTitle(deriveRunTimes([], {}, "running"), now, "running"), "Latest run: start time not known.\nPages done in this run: not known.\nPages done in total: not known.");
});

await check("loader shares unchanged reads and refreshes on size or time change", async () => {
  const { base, root, w } = await madeUpRoot("vw147-");
  try {
    const rel = "book-store/fx/history.jsonl";
    const file = path.join(root, rel);
    await w(rel, jl([start]));
    await fs.utimes(file, 10000, 10000);
    const [first, again] = await Promise.all([readRunHistory(root, "fx"), readRunHistory(root, "fx")]);
    assert.ok(first);
    assert.strictEqual(first, again);
    assert.strictEqual(first, await readRunHistory(root, "fx"));
    await fs.appendFile(file, jl([stopped]));
    await fs.utimes(file, 10000, 10000);
    const sized = await readRunHistory(root, "fx");
    assert.notStrictEqual(first, sized);
    assert.deepEqual(sized, [start, stopped]);
    await fs.utimes(file, 10001, 10001);
    assert.notStrictEqual(sized, await readRunHistory(root, "fx"));
    assert.equal((await readRunTimes(root, "fx", status, "stopped")).pagesThisRun, 5);
    assert.equal(await readRunTimes(root, "missing", status, "stopped"), null);
    await w("history.jsonl", jl([start]));
    assert.equal(await readRunHistory(root, ".."), null);
    await fs.symlink(path.join(root, "book-store", "fx"), path.join(root, "book-store", "linked"));
    assert.strictEqual(await readRunHistory(root, "linked"), await readRunHistory(root, "fx"));
  } finally {
    await fs.rm(base, { recursive: true, force: true });
  }
});

await check("BookRow adds both hover attributes to the existing progress cell only", () => {
  const facts = { slug: "fx", title: "Fixture", status: runningStatus, pidAlive: true };
  const row = buildRow(facts, now);
  const html = (r) => renderToStaticMarkup(React.createElement(BookRow, { row: r, now, onChanged: async () => {} }));
  const progress = (text) => text.match(/<div [^>]*data-col="progress"[^>]*>/)?.[0];
  const plain = html(row);
  const withTimes = html({ ...row, runTimes: runningRT });
  assert.ok(progress(plain));
  assert.doesNotMatch(progress(plain), /title=|data-run-times/);
  assert.doesNotMatch(progress(html({ ...row, runTimes: null })), /title=|data-run-times/);
  assert.ok(progress(withTimes)?.includes(`title="${titleRunning}" data-run-times="true"`));
  const bar = (text) => text.match(/<div role="progressbar"[^>]*>/)?.[0];
  assert.equal(bar(plain), bar(withTimes));
  assert.match(bar(withTimes), /aria-valuemin="0" aria-valuemax="241" aria-valuenow="83" aria-valuetext="83 of 241 pages"/);
  assert.equal(progress(html(buildRow({ ...facts, status: null }, now))), undefined);
});

console.log("VW147 checks cover the order, run history, cache and progress cell mutations.");
done();
