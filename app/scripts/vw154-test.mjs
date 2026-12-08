// VW154 (Details page /monitor/<book> speed): server-free tests. No network, no server, no real data.
// Owner pick: Q-A 3:30.3 "Accept D1 to D4".
//   part 1 (D1)  lib/book-detail-cache.ts: the cache of the loader for each book, 10 s, one load at a time for each book
//   part 2 (D2)  lib/book-detail.ts loadLists: only the list folders that hold a page of the book are read further
//   part 3 (D3)  lib/live-poll.ts and components/useLive.tsx: the next ask starts after the last answer, a hidden tab asks nothing
//   part 4 (D4)  lib/issues-load.ts: no "Could not read summary.json" line for a page that a book writes now or for an old plan folder
//   part 5       the sources: the 3 call sites, the imports, the constants
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw154-test.mjs
// The last line is "<n> passed, <m> failed". All data is made up.
import assert from "node:assert/strict";
import { promises as fsp, readFileSync } from "node:fs";
import path from "node:path";
import { checker, installAppHooks, jl, madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
if (!process.env.TMPDIR) throw new Error("Set TMPDIR to a folder of the unit.");
installAppHooks(app, "/monitor/vw154_book");
const { check, done } = checker();
const read = (rel) => readFileSync(path.join(app, rel), "utf8");
const unhandled = [];
process.on("unhandledRejection", (e) => unhandled.push(e));
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };

const CACHE = await import("../lib/book-detail-cache.ts");
const POLL = await import("../lib/live-poll.ts");
const { loadBookIssues } = await import("../lib/issues-load.ts");

// ---------- part 1 (D1): the cache of the loader ----------
const fakeClock = () => {
  const c = { now: 1_000_000, tick: (ms) => { c.now += ms; }, read: () => c.now };
  return c;
};
const counting = (clock, { duration = 0, fail = null } = {}) => {
  const log = { starts: [], finishes: 0 };
  const gates = [];
  const load = (slug) => {
    log.starts.push(slug);
    return new Promise((resolve, reject) => {
      gates.push(() => {
        clock.tick(duration);
        log.finishes++;
        if (fail && fail.includes(log.starts.length)) reject(new Error("made-up failure " + log.starts.length));
        else resolve({ slug, n: log.starts.length });
      });
    });
  };
  return { load, log, open: async () => { while (gates.length) gates.shift()(); await flush(); } };
};

await check("D1 the default window is 10 seconds", () => assert.equal(CACHE.DETAIL_CACHE_MS, 10_000));
await check("D1 two requests while a load runs share that one load", async () => {
  const clock = fakeClock();
  const t = counting(clock);
  const get = CACHE.makeCachedLoader(t.load, 10_000, clock.read);
  const a = get("book_a");
  clock.tick(60_000); // a running load never expires by the clock
  const b = get("book_a");
  assert.equal(t.log.starts.length, 1);
  await t.open();
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(ra, rb);
  assert.equal(t.log.starts.length, 1);
});
await check("D1 a result stays for 10 seconds after the load ended, and is loaded again at 10 seconds", async () => {
  const clock = fakeClock();
  const t = counting(clock);
  const get = CACHE.makeCachedLoader(t.load, 10_000, clock.read);
  const first = get("book_a");
  await t.open();
  const value = await first;
  clock.tick(9_999);
  const cached = get("book_a");
  assert.equal(t.log.starts.length, 1);
  assert.equal(await cached, value);
  clock.tick(1);
  const again = get("book_a");
  assert.equal(t.log.starts.length, 2);
  await t.open();
  assert.notEqual(await again, value);
});
await check("D1 the window starts when the load ends, not when it starts", async () => {
  const clock = fakeClock();
  const t = counting(clock, { duration: 8_000 });
  const get = CACHE.makeCachedLoader(t.load, 10_000, clock.read);
  const first = get("book_a");
  await t.open(); // the load took 8 s (fake clock)
  const value = await first;
  clock.tick(5_000); // 13 s after the start, 5 s after the end
  const again = get("book_a");
  assert.equal(t.log.starts.length, 1);
  assert.equal(await again, value);
});
await check("D1 a failed load is not kept: both waiters see the failure and the next request loads again", async () => {
  const clock = fakeClock();
  const t = counting(clock, { fail: [1] });
  const get = CACHE.makeCachedLoader(t.load, 10_000, clock.read);
  const a = get("book_a");
  const b = get("book_a");
  const seen = Promise.allSettled([a, b]);
  await t.open();
  const out = await seen;
  assert.deepEqual(out.map((o) => o.status), ["rejected", "rejected"]);
  const c = get("book_a");
  assert.equal(t.log.starts.length, 2);
  await t.open();
  assert.equal((await c).n, 2);
});
await check("D1 each book has its own entry", async () => {
  const clock = fakeClock();
  const t = counting(clock);
  const get = CACHE.makeCachedLoader(t.load, 10_000, clock.read);
  const a = get("book_a");
  const b = get("book_b");
  assert.deepEqual(t.log.starts, ["book_a", "book_b"]);
  await t.open();
  assert.equal((await a).slug, "book_a");
  assert.equal((await b).slug, "book_b");
});
await check("D1 a result of null (an unknown book) is kept too", async () => {
  const clock = fakeClock();
  let n = 0;
  const get = CACHE.makeCachedLoader(async () => { n++; return null; }, 10_000, clock.read);
  assert.equal(await get("none"), null);
  const second = get("none");
  assert.equal(n, 1);
  assert.equal(await second, null);
});
await check("D1 the cache holds at most the newest books: the oldest settled entry goes first", async () => {
  const clock = fakeClock();
  const t = counting(clock);
  const get = CACHE.makeCachedLoader(t.load, 10_000, clock.read, 2);
  for (const slug of ["b1", "b2", "b3"]) {
    const p = get(slug);
    await t.open();
    await p;
  }
  assert.deepEqual(t.log.starts, ["b1", "b2", "b3"]);
  get("b3"); get("b2"); // both stay
  assert.equal(t.log.starts.length, 3);
  const again = get("b1"); // b1 was the oldest and is gone
  assert.equal(t.log.starts.length, 4);
  await t.open();
  await again;
});

// ---------- part 2 (D2): only the lists with a page of the book are read ----------
const SLUG = "vw154_book";
const STAMP_A = "20261201T000000Z";
const STAMP_B = "20261130T000000Z";
const STAMP_X = "20261129T000000Z"; // a list of another book
const STAMP_Y = "20261128T000000Z"; // a folder with no progress.json
const pageRow = (slug, n, state) => ({
  page_id: `${slug}/p00${n}`, kind: "book", state, status: state === "done" ? "completed" : null,
  folder: state === "waiting" ? null : `data/pilot-run/${slug}_p00${n}/run1`, calls_total: 32, calls_done: 0, calls_skipped: 0, calls_failed: 0,
  running: [], models_usd: 0, started_epoch: state === "waiting" ? null : 1795800000, ended_epoch: state === "done" ? 1795800600 : null,
});
const progressOf = (slug, stamp, state, pages) => ({
  list: stamp, kind: "book-run", book: slug, phase: "agent-phase-4", state, calls_total: 32 * pages.length, calls_done: 0, calls_skipped: 0, calls_failed: 0,
  calls_flagged: 0, pages_total: pages.length, pages_done: pages.filter((p) => p.state === "done").length, started_epoch: 1795800000, updated_epoch: 1795800700, pages,
});
const fx = await madeUpRoot("vw154-");
{
  const { root, w } = fx;
  const cfg = path.join(root, "viewer.config.json");
  await fsp.writeFile(cfg, JSON.stringify({ translatorDataDir: root, monitor: true }));
  process.env.VIEWER_CONFIG = cfg;
  delete process.env.VIEWER_RUN_SOURCE;
  await w(`book-store/${SLUG}/history.jsonl`, jl([{ event: "start", run_id: "run-154" }]));
  await w(`book-store/${SLUG}/status.json`, { schema: 1, book: SLUG, phase: "agent-phase-4", state: "running", list_stamp: STAMP_A });
  await w(`book-store/${SLUG}/request.done.json`, { book: SLUG });
  await w(`pilot-run/lists/${STAMP_A}/progress.json`, progressOf(SLUG, STAMP_A, "running", [pageRow(SLUG, 1, "done"), pageRow(SLUG, 2, "running")]));
  await w(`pilot-run/lists/${STAMP_A}/list.json`, { critic_mode: "full" });
  await w(`pilot-run/lists/${STAMP_B}/progress.json`, progressOf(SLUG, STAMP_B, "stopped", [pageRow(SLUG, 1, "done")]));
  await w(`pilot-run/lists/${STAMP_B}/list.json`, { critic_mode: "none" });
  await w(`pilot-run/lists/${STAMP_X}/progress.json`, progressOf("other_book", STAMP_X, "stopped", [pageRow("other_book", 1, "done")]));
  await w(`pilot-run/lists/${STAMP_X}/list.json`, { critic_mode: "full" });
  await w(`pilot-run/lists/${STAMP_X}/list-summary.json`, { pages: [] });
  await w(`pilot-run/lists/${STAMP_Y}/list.json`, { critic_mode: "full" });

  const BD = await import("../lib/book-detail.ts");
  const RUNS = await import("../lib/runs.ts");
  const reads = [];
  const original = fsp.readFile;
  fsp.readFile = async (...args) => { reads.push(String(args[0])); return original.apply(fsp, args); };
  let d;
  try { d = await BD.loadBookDetail(SLUG); } finally { fsp.readFile = original; }
  const under = (stamp) => reads.filter((f) => f.includes(`/lists/${stamp}/`)).map((f) => path.basename(f)).sort();

  await check("D2 the lists of the book come newest first, and a list of another book is not among them", () => {
    assert.ok(d, "the made-up book is in the book set");
    assert.deepEqual(d.lists.map((l) => l.stamp), [STAMP_A, STAMP_B]);
    assert.deepEqual(d.lists[0].pages.map((p) => p.page), ["p001", "p002"]);
  });
  // loadBookFresh (lib/book-status.ts loadLists) reads the 3 files of every list once. loadLists of the Details page adds one read of progress.json
  // for every list. Before unit VW154, listRuns() added 3 more reads for every list and a walk over the page rows.
  await check("D2 a list of another book is read by the status loader (3 files) and by loadLists (progress.json) and by nothing else", () => {
    assert.deepEqual(under(STAMP_X), ["list-summary.json", "list.json", "progress.json", "progress.json"]);
  });
  await check("D2 a folder with no progress.json is skipped after the failed read of progress.json", () => {
    assert.deepEqual(under(STAMP_Y).filter((n) => n === "progress.json").length, 1);
    assert.ok(!under(STAMP_Y).includes("list-summary.json") || under(STAMP_Y).length <= 3, under(STAMP_Y).join(","));
  });
  await check("D2 a list of the book reads its list files", () => {
    for (const stamp of [STAMP_A, STAMP_B]) {
      const names = under(stamp);
      assert.ok(names.includes("list.json") && names.includes("list-summary.json"), `${stamp}: ${names.join(",")}`);
    }
  });
  await check("D2 the fields of a list equal the fields of the Lists page (listRuns is the oracle)", async () => {
    const all = await RUNS.listRuns();
    for (const l of d.lists) {
      const s = all.find((r) => r.stamp === l.stamp);
      assert.ok(s, l.stamp);
      for (const key of ["listKind", "criticMode", "bookJobs", "state", "startedEpoch", "updatedEpoch"]) assert.equal(l[key], s[key], `${l.stamp} ${key}`);
      assert.equal(l.phase2List, s.phase2List === true);
      assert.equal(l.live, s.state === "running" || s.state === "paused");
    }
    assert.deepEqual(d.lists.map((l) => [l.criticMode, l.state, l.live]), [["full", "running", true], ["none", "stopped", false]]);
  });
}

// ---------- part 3 (D3): the poll chain ----------
const harness = ({ visible = true } = {}) => {
  const h = { now: 0, visible, calls: 0, pending: [], timers: [], cleared: 0 };
  h.env = {
    ms: 3000,
    visible: () => h.visible,
    refresh: () => new Promise((resolve, reject) => { h.calls++; h.pending.push({ resolve, reject }); }),
    setTimer: (run, ms) => { const t = { run, at: h.now + ms, ms, alive: true }; h.timers.push(t); return t; },
    clearTimer: (t) => { if (t) { if (t.alive) h.cleared++; t.alive = false; } },
  };
  h.alive = () => h.timers.filter((t) => t.alive);
  h.advance = async (ms) => {
    const end = h.now + ms;
    for (;;) {
      const due = h.alive().filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      h.now = due.at;
      due.alive = false;
      due.run();
      await flush();
    }
    h.now = end;
  };
  h.answer = async () => { h.pending.shift().resolve(); await flush(); };
  return h;
};
await check("D3 the first ask comes after the poll time, not at once", async () => {
  const h = harness();
  POLL.startPoll(h.env);
  assert.equal(h.calls, 0);
  assert.deepEqual(h.alive().map((t) => t.ms), [3000]);
  await h.advance(2999);
  assert.equal(h.calls, 0);
  await h.advance(1);
  assert.equal(h.calls, 1);
});
await check("D3 a slow answer: no second ask and no new timer while the first ask waits", async () => {
  const h = harness();
  POLL.startPoll(h.env);
  await h.advance(3000);
  await h.advance(120_000);
  assert.equal(h.calls, 1);
  assert.equal(h.alive().length, 0);
});
await check("D3 the next ask starts the poll time after the last answer came", async () => {
  const h = harness();
  POLL.startPoll(h.env);
  await h.advance(3000);
  await h.advance(40_000); // the answer takes 40 s
  await h.answer();
  const next = h.alive();
  assert.equal(next.length, 1);
  assert.equal(next[0].at, h.now + 3000);
  await h.advance(2999);
  assert.equal(h.calls, 1);
  await h.advance(1);
  assert.equal(h.calls, 2);
});
await check("D3 a failed ask does not end the chain", async () => {
  const h = harness();
  POLL.startPoll(h.env);
  await h.advance(3000);
  h.pending.shift().reject(new Error("made-up network failure"));
  await flush();
  assert.equal(unhandled.length, 0, "the failed ask leaves no unhandled rejection");
  assert.equal(h.alive().length, 1);
  await h.advance(3000);
  assert.equal(h.calls, 2);
});
await check("D3 a hidden tab: no timer after the answer, no ask for a long time", async () => {
  const h = harness();
  POLL.startPoll(h.env);
  await h.advance(3000);
  h.visible = false;
  await h.answer();
  assert.equal(h.alive().length, 0);
  await h.advance(600_000);
  assert.equal(h.calls, 1);
});
await check("D3 a timer that fires on a hidden tab asks nothing and starts no timer", async () => {
  const h = harness();
  POLL.startPoll(h.env);
  h.visible = false;
  await h.advance(3000);
  assert.equal(h.calls, 0);
  assert.equal(h.alive().length, 0);
});
await check("D3 the tab comes back: one ask at once, a second signal while it waits adds none", async () => {
  const h = harness({ visible: false });
  const poll = POLL.startPoll(h.env);
  assert.equal(h.alive().length, 0);
  h.visible = true;
  poll.onVisible();
  await flush();
  assert.equal(h.calls, 1);
  poll.onVisible();
  poll.onVisible();
  await flush();
  assert.equal(h.calls, 1);
  await h.answer();
  assert.equal(h.alive().length, 1);
});
await check("D3 the tab comes back while a timer waits: the old timer is cancelled and one ask runs", async () => {
  const h = harness();
  const poll = POLL.startPoll(h.env);
  const old = h.alive()[0];
  poll.onVisible();
  await flush();
  assert.equal(old.alive, false);
  assert.equal(h.calls, 1);
  await h.answer();
  assert.equal(h.alive().length, 1);
});
await check("D3 stop clears the timer, and an answer after stop starts no new ask", async () => {
  const h = harness();
  const poll = POLL.startPoll(h.env);
  poll.stop();
  assert.equal(h.alive().length, 0);
  await h.advance(60_000);
  assert.equal(h.calls, 0);
  const g = harness();
  const p2 = POLL.startPoll(g.env);
  await g.advance(3000);
  p2.stop();
  await g.answer();
  assert.equal(g.alive().length, 0);
  p2.onVisible();
  await flush();
  assert.equal(g.calls, 1);
});

// ---------- part 4 (D4): the summary.json line ----------
const issueRoot = async (status) => {
  const { root, w } = await madeUpRoot("vw154-i-");
  const slug = "vw154_issues";
  await w(`book-store/${slug}/status.json`, status);
  await w(`book-store/${slug}/history.jsonl`, "");
  const run = (page, name) => `pilot-run/${slug}_${page}/${name}`;
  const calls = (page, name) => w(`${run(page, name)}/calls.jsonl`, "\n");
  await calls("p105", "20261206T000000Z-r41"); // an older run folder of the page that runs now: a real problem
  await calls("p105", "20261207T041713Z-r41"); // the newest run folder of that page: the book writes it now
  await calls("p105", "plan-20261026T070000Z"); // a plan folder of the same page sorts AFTER the newest run folder, but it is not the newest run
  await calls("p067", "plan-20261026T070415Z"); // an old plan folder
  await calls("p068", "plan-20261026T070416Z");
  await w(`${run("p068", "plan-20261026T070416Z")}/summary.json`, "{broken"); // present but broken: still a problem
  await calls("p003", "20261201T000000Z-r41"); // a finished page with no summary.json: a problem
  await calls("p004", "20261201T000000Z-r41");
  await w(`${run("p004", "20261201T000000Z-r41")}/summary.json`, ["not an object"]);
  return { root, slug };
};
const summaryProblems = async (status) => {
  const { root, slug } = await issueRoot(status);
  const data = await loadBookIssues(slug, root);
  return data.fileProblems.filter((p) => p.file === "summary.json").map((p) => p.count);
};
await check("D4 a running book: the page it writes now and the plan folder add no line, the other 4 files do", async () => {
  assert.deepEqual(await summaryProblems({ state: "running", running_page: "p105" }), [4]);
});
await check("D4 the running page may carry the book name in front", async () => {
  assert.deepEqual(await summaryProblems({ state: "running", running_page: "vw154_issues/p105" }), [4]);
});
await check("D4 a book that is not running: the newest folder of the last page counts too", async () => {
  assert.deepEqual(await summaryProblems({ state: "stopped", running_page: "p105" }), [5]);
});
await check("D4 a running book with no running page: nothing is excused except the plan folder", async () => {
  assert.deepEqual(await summaryProblems({ state: "running", running_page: null }), [5]);
});
await check("D4 a summary.json that is present but broken still counts, for the page that runs now and in a plan folder", async () => {
  const { root, w } = await madeUpRoot("vw154-j-");
  const slug = "vw154_issues";
  await w(`book-store/${slug}/status.json`, { state: "running", running_page: "p105" });
  await w(`book-store/${slug}/history.jsonl`, "");
  for (const dir of [`pilot-run/${slug}_p105/20261207T041713Z-r41`, `pilot-run/${slug}_p067/plan-20261026T070415Z`]) {
    await w(`${dir}/calls.jsonl`, "\n");
    await w(`${dir}/summary.json`, "{broken");
  }
  const data = await loadBookIssues(slug, root);
  assert.deepEqual(data.fileProblems, [{ file: "summary.json", count: 2 }]);
});

// ---------- part 5: the sources ----------
await check("sources: the cache file", () => {
  const src = read("lib/book-detail-cache.ts");
  assert.match(src, /export const DETAIL_CACHE_MS = 10_000;/);
  assert.match(src, /export const loadBookDetailCached = makeCachedLoader\(loadBookDetail\);/);
});
await check("sources: the 3 call sites use the cached loader and not the plain one", () => {
  for (const rel of ["app/monitor/[slug]/page.tsx", "app/monitor/[slug]/steps/page.tsx", "app/api/monitor/books/[slug]/route.ts"]) {
    const src = read(rel);
    assert.match(src, /import \{ loadBookDetailCached \} from "@\/lib\/book-detail-cache";/, rel);
    assert.doesNotMatch(src, /loadBookDetail\(/, rel);
    assert.match(src, /loadBookDetailCached\(slug\)/, rel);
  }
});
await check("sources: loadLists names the list folders and does not call listRuns", () => {
  const src = read("lib/book-detail.ts").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""); // code only, no comments
  assert.doesNotMatch(src, /listRuns/);
  assert.match(src, /\(await listDir\(LISTS\)\)\.filter\(isSafeSegment\)\.sort\(\)/);
});
await check("sources: useLive keeps POLL_MS 3000 and runs the chain of live-poll.ts, with no setInterval", () => {
  const src = read("components/useLive.tsx");
  assert.match(src, /export const POLL_MS = 3000;/);
  assert.match(src, /import \{ startPoll \} from "@\/lib\/live-poll";/);
  assert.match(src, /ms: POLL_MS,/);
  assert.match(src, /document\.addEventListener\("visibilitychange", poll\.onVisible\);/);
  assert.match(src, /poll\.stop\(\);/);
  assert.doesNotMatch(src, /setInterval/);
});
await check("sources: the issues loader excuses a missing summary.json only through the optional flag", () => {
  const src = read("lib/issues-load.ts");
  assert.match(src, /catch \(e\) \{ if \(!optional \|\| !missing\(e\)\) fileProblem\(file\); return null; \}/);
  assert.match(src, /startsWith\("plan-"\)/);
  assert.match(src, /status\?\.state === "running" \? pagePart\(status\.running_page\) : null/);
});

await fsp.rm(fx.base, { recursive: true, force: true });
process.exit(done() ? 1 : 0);
