// Unit VW155 (Q-A 3:37.3 rows S1 and S2): test the Human translation view `/translate` scan cache without a server.
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import { checker, installAppHooks, jl, madeUpRoot } from "./vw-test-kit.mjs";
import { registerHooks } from "node:module";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app);
// VW156: the disk copy is absent in these memory-only checks.
registerHooks({ resolve(specifier, context, next) {
  if (specifier === "./scan-disk") return { url: "data:text/javascript,export const scanDiskStore = () => ({ read: async () => null, write: async () => {} });", shortCircuit: true };
  return next(specifier, context);
} });
const { check, done } = checker();
const SC = await import("../lib/scan-cache.ts");
const { cachedScanSwr, clearScanSwr, SCAN_SWR_TTL_MS } = await import("../lib/scan-swr.ts");
const R = await import("../lib/htv-runs.ts");
const tick = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => Promise.withResolvers();
const unexpected = async () => { throw new Error("Unexpected scan"); };

function fake() {
  clearScanSwr();
  let now = 100_000;
  return { opts: { clock: () => now }, advance: (ms) => { now += ms; } };
}

// Return the status at the next turn without release of the load.
async function beforeRelease(promise) {
  return Promise.race([promise.then((value) => ({ value })), tick().then(() => ({ pending: true }))]);
}

await check("R1: 74 s load is fresh at 1 s and 29.999 s after the end, unlike the old cache", async () => {
  const { opts, advance } = fake();
  SC.clearScanCache();
  const gate = deferred();
  let calls = 0;
  let oldCalls = 0;
  const load = () => { calls++; return gate.promise; };
  const oldLoad = () => { oldCalls++; return gate.promise; };
  const first = cachedScanSwr("slow", load, opts);
  const oldFirst = SC.cachedScan("slow", oldLoad, opts.clock());
  await tick();
  advance(74_000);
  gate.resolve("first");
  await Promise.all([first, oldFirst]);
  advance(1_000);
  assert.equal(await cachedScanSwr("slow", load, opts), "first");
  assert.equal(calls, 1);
  await SC.cachedScan("slow", oldLoad, opts.clock());
  assert.equal(oldCalls, 2);
  advance(28_999);
  assert.equal(await cachedScanSwr("slow", load, opts), "first");
  assert.equal(calls, 1);
});

await check("R2: fresh value resolves at once and no second load starts", async () => {
  const { opts } = fake();
  const gate = deferred();
  let calls = 0;
  assert.equal(await cachedScanSwr("fresh", async () => 1, opts), 1);
  const again = cachedScanSwr("fresh", () => { calls++; return gate.promise; }, opts);
  try {
    assert.deepEqual(await beforeRelease(again), { value: 1 });
    assert.equal(calls, 0);
  } finally {
    gate.resolve(2);
  }
});

await check("R3: at 30.000 s the old value resolves before one background load ends", async () => {
  const { opts, advance } = fake();
  await cachedScanSwr("stale", async () => 1, opts);
  advance(30_000);
  const gate = deferred();
  let calls = 0;
  try {
    assert.deepEqual(await beforeRelease(cachedScanSwr("stale", () => { calls++; return gate.promise; }, opts)), { value: 1 });
    assert.equal(calls, 1);
  } finally {
    gate.resolve(2);
    await tick();
  }
});

await check("R3: three calls during a background load return the old value and start no load", async () => {
  const { opts, advance } = fake();
  await cachedScanSwr("shared", async () => 1, opts);
  advance(30_000);
  const gate = deferred();
  let calls = 0;
  const load = () => { calls++; return gate.promise; };
  try {
    const first = cachedScanSwr("shared", load, opts);
    await tick();
    const more = Array.from({ length: 3 }, () => cachedScanSwr("shared", load, opts));
    assert.deepEqual(await beforeRelease(Promise.all([first, ...more])), { value: [1, 1, 1, 1] });
    assert.equal(calls, 1);
  } finally {
    gate.resolve(2);
    await tick();
  }
});

await check("R4: a successful background load replaces the value and starts a new fresh window", async () => {
  const { opts, advance } = fake();
  await cachedScanSwr("reload", async () => 1, opts);
  advance(30_000);
  const gate = deferred();
  const stale = cachedScanSwr("reload", () => gate.promise, opts);
  await tick();
  advance(74_000);
  gate.resolve(2);
  await stale;
  await tick();
  advance(29_999);
  let calls = 0;
  const next = async () => ++calls + 2;
  assert.equal(await cachedScanSwr("reload", next, opts), 2);
  assert.equal(calls, 0);
  advance(1);
  assert.equal(await cachedScanSwr("reload", next, opts), 2);
  assert.equal(calls, 1);
  await tick();
  assert.equal(await cachedScanSwr("reload", next, opts), 3);
});

await check("R4: a failed background load keeps the old value and age, allows retry, and does not escape", async () => {
  const { opts, advance } = fake();
  const unhandled = [];
  const onUnhandled = (error) => unhandled.push(error);
  process.on("unhandledRejection", onUnhandled);
  try {
    await cachedScanSwr("retry", async () => 1, opts);
    advance(30_000);
    const gate = deferred();
    const stale = cachedScanSwr("retry", () => gate.promise, opts);
    const early = await beforeRelease(stale);
    advance(10_000);
    const failure = new Error("Background scan failed");
    stale.catch(() => {});
    gate.reject(failure);
    await tick();
    assert.deepEqual(early, { value: 1 });
    assert.deepEqual(unhandled, []);
    let retries = 0;
    assert.equal(await cachedScanSwr("retry", async () => { retries++; return 2; }, opts), 1);
    assert.equal(retries, 1);
    await tick();
    assert.equal(await cachedScanSwr("retry", unexpected, opts), 2);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

await check("R5: two cold calls share one load and the same error, then a new load can succeed", async () => {
  const { opts } = fake();
  const gate = deferred();
  let calls = 0;
  const load = () => { calls++; return gate.promise; };
  const first = cachedScanSwr("cold", load, opts);
  const second = cachedScanSwr("cold", load, opts);
  const outcomes = Promise.allSettled([first, second]);
  const failure = new Error("First scan failed");
  await tick();
  gate.reject(failure);
  const results = await outcomes;
  assert.equal(calls, 1);
  for (const result of results) {
    assert.equal(result.status, "rejected");
    assert.equal(result.reason, failure);
  }
  assert.equal(await cachedScanSwr("cold", async () => { calls++; return 2; }, opts), 2);
  assert.equal(calls, 2);
});

await check("R6: a finite limit serves stale below the limit and joins the load at the limit", async () => {
  const { opts, advance } = fake();
  const finite = { ...opts, maxStaleMs: 40_000 };
  await cachedScanSwr("finite", async () => 1, finite);
  advance(39_999);
  const gate = deferred();
  let calls = 0;
  const load = () => { calls++; return gate.promise; };
  try {
    assert.deepEqual(await beforeRelease(cachedScanSwr("finite", load, finite)), { value: 1 });
    advance(1);
    const joined = cachedScanSwr("finite", load, finite);
    assert.deepEqual(await beforeRelease(joined), { pending: true });
    assert.equal(calls, 1);
    gate.resolve(2);
    assert.equal(await joined, 2);
  } finally {
    gate.resolve(2);
    await tick();
  }
});

await check("R6: the default limit serves the old value after 10 days", async () => {
  const { opts, advance } = fake();
  await cachedScanSwr("default", async () => 1, opts);
  advance(10 * 24 * 60 * 60 * 1_000);
  const gate = deferred();
  try {
    assert.deepEqual(await beforeRelease(cachedScanSwr("default", () => gate.promise, opts)), { value: 1 });
  } finally {
    gate.resolve(2);
    await tick();
  }
});

await check("R6: an expired idle value starts a load and waits for it", async () => {
  const { opts, advance } = fake();
  const finite = { ...opts, maxStaleMs: 40_000 };
  await cachedScanSwr("expired", async () => 1, finite);
  advance(40_000);
  const gate = deferred();
  let calls = 0;
  const next = cachedScanSwr("expired", () => { calls++; return gate.promise; }, finite);
  try {
    assert.deepEqual(await beforeRelease(next), { pending: true });
    assert.equal(calls, 1);
  } finally {
    gate.resolve(2);
    await tick();
  }
  assert.equal(await next, 2);
});

await check("Keys: two data folders keep separate values", async () => {
  const { opts } = fake();
  const a = "finished-folders\u0000/made-up/a";
  const b = "finished-folders\u0000/made-up/b";
  assert.equal(await cachedScanSwr(a, async () => 1, opts), 1);
  assert.equal(await cachedScanSwr(b, async () => 2, opts), 2);
  assert.equal(await cachedScanSwr(a, unexpected, opts), 1);
  assert.equal(await cachedScanSwr(b, unexpected, opts), 2);
});

await check("Keys: the cache evicts an idle key but not a load in flight", async () => {
  const { opts } = fake();
  const gate = deferred();
  const first = cachedScanSwr("in-flight", () => gate.promise, opts);
  try {
    for (let i = 0; i < 21; i++) await cachedScanSwr(`idle-${i}`, async () => i, opts);
    assert.equal(await cachedScanSwr("idle-0", async () => "new", opts), "new");
    const joined = cachedScanSwr("in-flight", async () => "duplicate", opts);
    assert.deepEqual(await beforeRelease(joined), { pending: true });
    gate.resolve("first");
    assert.deepEqual(await Promise.all([first, joined]), ["first", "first"]);
  } finally {
    gate.resolve("first");
    await tick();
  }
});

const older = "20261101T120000Z";
const newer = "20261102T120000Z";
const plain = new Map();
const token = "made-up-token";

async function withPilot(fn) {
  const { base, root, w } = await madeUpRoot("vw155-");
  const data = path.join(root, "data");
  const pilot = path.join(data, "pilot-run");
  const old = { now: Date.now, fetch: globalThis.fetch };
  const vars = {
    VIEWER_CONFIG: path.join(root, "files.config.json"),
    VIEWER_RUN_SOURCE: "files",
    VIEWER_POCKETBASE_URL: "",
  };
  const saved = Object.fromEntries(Object.keys(vars).map((key) => [key, process.env[key]]));
  const methods = Object.fromEntries(["readdir", "readFile", "access", "realpath"].map((name) => [name, fs[name]]));
  const reads = [];
  let now = 100_000;
  let blockRoot;
  const finishedPage = async (page, run, day) => {
    const dir = `data/pilot-run/made_book_${page}/${run}`;
    await w(`${dir}/summary.json`, { status: "done", qa: { QA_3: { verdict: "PASS", page_score: 0.9 } } });
    await w(`${dir}/run.json`, { started_utc: `2026-11-0${day}T12:00:00Z` });
    await w(`${dir}/results/TS_3.json`, {});
    await w(`${dir}/results/ED_3.json`, {});
  };
  try {
    await w("files.config.json", { translatorDataDir: data, runSource: "files" });
    await w("data/item-metadata/items.filled.jsonl", jl([{ item_id: "made_book", kind: "book", pages: 3, title_en: "Made-up book" }]));
    await w("data/pilot-sample/book-slugs.json", { books: [{ slug: "made_book", pages: 3 }] });
    await finishedPage("p001", older, 1);
    await finishedPage("p001", newer, 2);
    Object.assign(process.env, vars);
    Date.now = () => now;
    globalThis.fetch = unexpected;
    for (const [name, orig] of Object.entries(methods)) {
      fs[name] = async (...args) => {
        const file = String(args[0]);
        if (file === pilot || file.startsWith(`${pilot}/`)) reads.push([name, file]);
        if (name === "readdir" && file === pilot && blockRoot) await blockRoot();
        return orig(...args);
      };
    }
    SC.clearScanCache();
    await fn({ data, pilot, reads, finishedPage, advance: (ms) => { now += ms; }, block: (fn) => { blockRoot = fn; } });
  } finally {
    Object.assign(fs, methods);
    Date.now = old.now;
    globalThis.fetch = old.fetch;
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    SC.clearScanCache();
    await fs.rm(base, { recursive: true, force: true });
  }
}

function withDeadline(promise) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Scan wait exceeded 2 s")), 2_000); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

await check("R7: files list serves the last scan and new marks while the background scan is blocked", async () => {
  await withPilot(async ({ data, pilot, reads, finishedPage, advance, block }) => {
    const first = await R.listFinishedPagesCached(plain, token);
    assert.deepEqual(first.map((row) => row.shownRunId), [newer]);
    assert.ok(reads.some(([name, file]) => name === "readdir" && file === pilot));
    reads.length = 0;
    assert.deepEqual(await R.listFinishedPagesCached(plain, token), first);
    assert.deepEqual(reads, []);
    await finishedPage("p002", older, 1);
    const full = await R.listFinishedPages(plain, token);
    assert.deepEqual(full.map((row) => row.pageId), ["made_book/p001", "made_book/p002"]);

    advance(30_000);
    const gate = deferred();
    const started = deferred();
    let starts = 0;
    block(() => { starts++; started.resolve(); return gate.promise; });
    const stale = R.listFinishedPagesCached(plain, token);
    let marked;
    let drained;
    try {
      assert.deepEqual(await withDeadline(stale), first);
      await withDeadline(started.promise);
      const marks = new Map([["made_book/p001", older]]);
      marked = R.listFinishedPagesCached(marks, token);
      assert.deepEqual(await withDeadline(marked), [{ ...first[0], shownRunId: older, marked: true }]);
      assert.equal(starts, 1);
      drained = cachedScanSwr(`finished-folders\u0000${data}`, unexpected, { maxStaleMs: 0 });
      gate.resolve();
      await withDeadline(drained);
      assert.deepEqual(await R.listFinishedPagesCached(plain, token), full);
    } finally {
      gate.resolve();
      await Promise.allSettled([stale, marked]);
      // Drain the test scan before the fixture goes away, even if an assertion failed.
      if (starts && !drained) await cachedScanSwr(`finished-folders\u0000${data}`, async () => [], { maxStaleMs: 0 });
      if (drained) await Promise.allSettled([drained]);
    }
  });
});

await check("R8: clearScanCache clears the new cache so the next files list scans again", async () => {
  await withPilot(async ({ reads, finishedPage }) => {
    assert.equal((await R.listFinishedPagesCached(plain, token)).length, 1);
    await finishedPage("p002", older, 1);
    SC.clearScanCache();
    reads.length = 0;
    assert.equal((await R.listFinishedPagesCached(plain, token)).length, 2);
    assert.ok(reads.some(([name]) => name === "readdir"));
  });
});

await check("Sources: cached list uses the new helper, old exports stay, and the new file has no cycle or timer", async () => {
  const read = (file) => fs.readFile(path.join(app, "lib", file), "utf8");
  const [runs, old, swr] = await Promise.all([read("htv-runs.ts"), read("scan-cache.ts"), read("scan-swr.ts")]);
  assert.match(runs, /function listFinishedPagesCached\([^\n]+\n[^}]+cachedScanSwr\(`finished-folders\\u0000\$\{dataDir\}`, \(\) => scanFinishedFolders\(\), \{/);
  assert.match(old, /export function cachedScan\b/);
  assert.match(old, /export const SCAN_TTL_MS\b/);
  assert.equal(SC.SCAN_TTL_MS, 30_000);
  assert.equal(SCAN_SWR_TTL_MS, SC.SCAN_TTL_MS);
  assert.match(swr, /^import ["']server-only["'];/m);
  assert.doesNotMatch(swr, /["']\.\/scan-cache(?:\.ts)?["']|\b(?:setInterval|setTimeout|watch)\s*\(/);
});

done();
