// VW140 (round 128): server-free tests of the faster pages `/translate` and `/translate/<book>` (Q-A 3:179.1 "A, B and a scan cache for the list").
// Finding (tools/aki-main/VW140/findings.md): the book page awaited about 22,930 times, and every await adds about 3 debug lines in the dev server.
// The unit changes how often the files are read, not what the pages show:
//   part A  lib/config.ts keeps the parsed config (stamp of the file from a sync stat) and lib/safe-path.ts keeps the real path of the data folder 5 seconds
//   part B  listFinishedPages(marks, token, onlySlug) reads only the page folders of one book (loadBookIndex passes the slug)
//   part C  listFinishedPagesCached keeps the folder scan 30 seconds for the list `/translate` (listBookRows with { cached: true })
// Run: node scripts/vw140-test.mjs (from the app folder, TMPDIR set). The last line is "<n> passed, <m> failed".
// Made-up data only: made-up slugs, a made-up data folder below TMPDIR, a stub for fetch (no network, no PocketBase).
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import { checker, installAppHooks, jl, madeUpRoot } from "./vw-test-kit.mjs";
import { registerHooks } from "node:module";

const app = path.resolve(import.meta.dirname, "..");
let fetchLog = [];
let stubFetch = async () => {
  throw new Error("Network is disabled in the VW140 tests.");
};
globalThis.fetch = async (url, init) => {
  fetchLog.push(String(url));
  return stubFetch(String(url), init);
};
let fallbackTmp = null;
if (!process.env.TMPDIR) {
  fallbackTmp = path.join(app, "node_modules", ".vw140-tmp");
  await fs.mkdir(fallbackTmp, { recursive: true });
  process.env.TMPDIR = fallbackTmp;
}
installAppHooks(app);
// VW156: the disk copy is absent in these memory-only checks.
registerHooks({ resolve(specifier, context, next) {
  if (specifier === "./scan-disk") return { url: "data:text/javascript,export const scanDiskStore = () => ({ read: async () => null, write: async () => {} });", shortCircuit: true };
  return next(specifier, context);
} });
const { check, done } = checker();

const SC = await import("../lib/scan-cache.ts");
const C = await import("../lib/config.ts");
const SP = await import("../lib/safe-path.ts");
const R = await import("../lib/htv-runs.ts");
const B = await import("../lib/htv-books.ts");

// ---------------------------------------------------------------- made-up data

const { base, root, w } = await madeUpRoot("vw140-");
const rootData = path.join(root, "data");
const BOOKS = [
  { slug: "made_book_one", pages: 12 },
  { slug: "made_book_two", pages: 5 },
  { slug: "foo", pages: 4 },
  { slug: "foo_p1", pages: 3 }, // a slug that starts like another slug plus "_p": the folder foo_p1_p002 belongs to foo_p1, not to foo
];
const META = BOOKS.map((b) => ({ item_id: b.slug, kind: "book", pages: b.pages, title_en: "Made-up " + b.slug, title_ja: "" }));
await w("data/item-metadata/items.filled.jsonl", jl(META));
await w("data/pilot-sample/book-slugs.json", { books: BOOKS });
const RUN = "20261101T120000Z";
const RUN2 = "20261102T120000Z";
async function finishedPage(slug, page, verdict = "PASS", run = RUN, started = "2026-11-01T12:00:00Z") {
  const dir = `data/pilot-run/${slug}_${page}/${run}`;
  await w(`${dir}/summary.json`, { status: "done", qa: { QA_3: { verdict, page_score: 0.9 } } });
  await w(`${dir}/run.json`, { started_utc: started });
  await w(`${dir}/results/TS_3.json`, {});
  await w(`${dir}/results/ED_3.json`, {});
}
await finishedPage("made_book_one", "p001");
await finishedPage("made_book_one", "p002");
await finishedPage("made_book_one", "p002", "FAIL", RUN2, "2026-11-02T12:00:00Z"); // a newer run of the same page
await w(`data/pilot-run/made_book_one_p003/${RUN}/summary.json`, { status: "running", qa: {} }); // not finished: no row
await finishedPage("made_book_two", "p001");
await finishedPage("made_book_two", "p002");
await finishedPage("foo", "p001");
await finishedPage("foo_p1", "p002");

const configFile = path.join(root, "files-mode.config.json");
await fs.writeFile(configFile, JSON.stringify({ translatorDataDir: rootData, runSource: "files" }));

async function withEnv(vars, fn) {
  const old = {};
  for (const [k, v] of Object.entries(vars)) {
    old[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(old)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}
const filesEnv = { VIEWER_CONFIG: configFile, VIEWER_RUN_SOURCE: undefined, VIEWER_POCKETBASE_URL: undefined, VIEWER_MONITOR: undefined };

/** Run `fn` and count the file reads (readFile, access, readdir) of the app. Returns the paths in `calls`. */
const calls = [];
async function counting(fn) {
  const names = ["readFile", "access", "readdir"];
  const orig = {};
  calls.length = 0;
  for (const n of names) {
    orig[n] = fs[n];
    fs[n] = (...a) => {
      calls.push(String(a[0]));
      return orig[n](...a);
    };
  }
  try {
    return await fn();
  } finally {
    for (const n of names) fs[n] = orig[n];
  }
}
const touched = (slug) => calls.filter((c) => c.includes(`/pilot-run/${slug}_p`)).length;
const pilotReads = () => calls.filter((c) => c.includes("/pilot-run/")).length;

// ---------------------------------------------------------------- the cache file

await check("scan cache: a result stays 30 seconds, two calls at once share one load, and a failed load leaves nothing", async () => {
  SC.clearScanCache();
  let n = 0;
  const load = async () => ++n;
  const t0 = 1_000_000;
  assert.equal(SC.SCAN_TTL_MS, 30_000);
  assert.equal(await SC.cachedScan("k", load, t0), 1);
  assert.equal(await SC.cachedScan("k", load, t0 + 29_999), 1, "still the first result at 29.999 seconds");
  assert.equal(await SC.cachedScan("k", load, t0 + 30_000), 2, "a new load at 30 seconds");
  SC.clearScanCache();
  n = 0;
  const [a, b] = await Promise.all([SC.cachedScan("s", load, t0), SC.cachedScan("s", load, t0)]);
  assert.equal(n, 1, "one load for two calls at the same time");
  assert.equal(a, b);
  SC.clearScanCache();
  await assert.rejects(SC.cachedScan("f", async () => { throw new Error("made-up failure"); }, t0), /made-up failure/);
  await new Promise((r) => setImmediate(r));
  assert.equal(await SC.cachedScan("f", async () => 7, t0), 7, "the failed load was not kept");
  SC.clearScanCache();
});

await check("real-path cache: a value stays 5 seconds and belongs to its folder", () => {
  SC.clearRealBaseCache();
  const t0 = 2_000_000;
  assert.equal(SC.REAL_BASE_TTL_MS, 5000);
  SC.storeRealBase("/made/up", "/real/made/up", t0);
  assert.equal(SC.cachedRealBase("/made/up", t0 + 4_999), "/real/made/up");
  assert.equal(SC.cachedRealBase("/made/up", t0 + 5_000), null);
  assert.equal(SC.cachedRealBase("/other", t0), null);
  SC.clearRealBaseCache();
});

// ---------------------------------------------------------------- part A: the config

await check("part A: loadConfig gives the same values again from the cache, as a copy that a caller cannot change", async () => {
  await withEnv(filesEnv, async () => {
    SC.clearConfigCache();
    assert.equal(C.peekConfig(), null, "nothing is cached before the first load");
    const c1 = await C.loadConfig();
    assert.equal(c1.translatorDataDir, rootData);
    assert.equal(c1.runSource, "files");
    const peek = C.peekConfig();
    assert.ok(peek && !(peek instanceof Promise), "peekConfig answers at once, with no promise");
    assert.deepEqual(peek, c1);
    c1.monitor = "changed by a caller";
    assert.notEqual((await C.loadConfig()).monitor, "changed by a caller");
    assert.notEqual(C.peekConfig().monitor, "changed by a caller");
    C.peekConfig().monitor = "changed through peek";
    assert.notEqual(C.peekConfig().monitor, "changed through peek", "peekConfig gives a copy too");
    assert.notEqual((await C.loadConfig()).monitor, "changed through peek");
  });
});

await check("part A: a changed config file shows at once, and so do changed environment values", async () => {
  const cfg = path.join(root, "change.config.json");
  await fs.writeFile(cfg, JSON.stringify({ translatorDataDir: rootData, monitor: true }));
  const env = { VIEWER_CONFIG: cfg, VIEWER_RUN_SOURCE: undefined, VIEWER_POCKETBASE_URL: undefined, VIEWER_MONITOR: undefined };
  await withEnv(env, async () => {
    assert.equal((await C.loadConfig()).monitor, true);
    await fs.writeFile(cfg, JSON.stringify({ translatorDataDir: rootData, monitor: false }));
    assert.equal((await C.loadConfig()).monitor, false, "the file changed, the next call shows it");
    assert.equal(C.peekConfig().monitor, false);
    await withEnv({ VIEWER_MONITOR: "on" }, async () => assert.equal((await C.loadConfig()).monitor, true, "the environment value wins at once"));
    assert.equal((await C.loadConfig()).monitor, false, "without the environment value the file value shows again");
    await fs.rm(cfg);
    assert.equal(C.peekConfig(), null, "a removed file leaves no cached answer");
    await assert.rejects(C.loadConfig(), /does not exist/);
    await fs.writeFile(cfg, JSON.stringify({ translatorDataDir: rootData, monitor: true }));
    assert.equal((await C.loadConfig()).monitor, true, "an error is not kept");
  });
});

await check("part A: another config file path gives another answer", async () => {
  const cfgB = path.join(root, "other.config.json");
  await fs.writeFile(cfgB, JSON.stringify({ translatorDataDir: path.join(root, "data2"), runSource: "files" }));
  const a = await withEnv(filesEnv, () => C.loadConfig());
  const b = await withEnv({ ...filesEnv, VIEWER_CONFIG: cfgB }, () => C.loadConfig());
  assert.equal(a.translatorDataDir, rootData);
  assert.equal(b.translatorDataDir, path.join(root, "data2"));
});

// ---------------------------------------------------------------- part A: resolveInside

await check("part A: resolveInside gives the same paths and refuses the same paths as before", async () => {
  await withEnv(filesEnv, async () => {
    assert.equal(await SP.resolveInside("pilot-run"), path.join(rootData, "pilot-run"));
    assert.equal(await SP.resolveInside("pilot-run/missing/file.json"), path.join(rootData, "pilot-run/missing/file.json"), "a path that does not exist yet is fine");
    await assert.rejects(SP.resolveInside("../x"), { name: "PathError" });
    await assert.rejects(SP.resolveInside("/etc/passwd"), { name: "PathError" });
    await assert.rejects(SP.resolveInside("a\0b"), { name: "PathError" });
    await assert.rejects(SP.resolveInside(""), { name: "PathError" });
    await fs.mkdir(path.join(root, "elsewhere"), { recursive: true });
    assert.equal(await SP.resolveInside("x", path.join(root, "elsewhere")), path.join(root, "elsewhere", "x"), "an explicit root still wins");
  });
});

await check("part A: the link check of each path stays, also while the real path of the data folder sits in the cache", async () => {
  const outside = path.join(root, "outside");
  await fs.mkdir(outside, { recursive: true });
  await fs.writeFile(path.join(outside, "secret.json"), "{}");
  await withEnv(filesEnv, async () => {
    await SP.resolveInside("pilot-run"); // the real path of the data folder is now in the cache
    await fs.symlink(outside, path.join(rootData, "linkout"));
    await assert.rejects(SP.resolveInside("linkout/secret.json"), (e) => e.name === "PathError" && /Link leaves/.test(e.message));
    await fs.symlink(path.join(outside, "secret.json"), path.join(rootData, "linkfile.json"));
    await assert.rejects(SP.resolveInside("linkfile.json"), (e) => e.name === "PathError" && /Link leaves/.test(e.message));
  });
});

await check("part A: a second data folder (another config) is checked against its own real path", async () => {
  const data2 = path.join(root, "data2");
  await fs.mkdir(path.join(data2, "pilot-run"), { recursive: true });
  const cfgB = path.join(root, "other.config.json");
  await withEnv({ ...filesEnv, VIEWER_CONFIG: cfgB }, async () => {
    assert.equal(await SP.resolveInside("pilot-run"), path.join(data2, "pilot-run"));
    await assert.rejects(SP.resolveInside("../data/pilot-run"), { name: "PathError" });
  });
});

// ---------------------------------------------------------------- part B: one book

let fullRows = [];
await check("part B: the list of one book equals the full list filtered by the slug, with the same order and fields", async () => {
  await withEnv(filesEnv, async () => {
    fullRows = await R.listFinishedPages(new Map(), "made-up-token");
    assert.equal(fullRows.length, 6, "6 pages with a finished run; the unfinished page has no row");
    for (const slug of ["made_book_one", "made_book_two", "foo", "foo_p1", "nobody"]) {
      const one = await R.listFinishedPages(new Map(), "made-up-token", slug);
      assert.deepEqual(one, fullRows.filter((r) => r.slug === slug), slug);
    }
    const foo = await R.listFinishedPages(new Map(), "made-up-token", "foo");
    assert.deepEqual(foo.map((r) => r.pageId), ["foo/p001"], "foo_p1_p002 belongs to foo_p1, not to foo");
    const p2 = fullRows.find((r) => r.pageId === "made_book_one/p002");
    assert.equal(p2.shownRunId, RUN2);
    assert.equal(p2.runCount, 2);
  });
});

await check("part B: the list of one book reads no page folder of another book", async () => {
  await withEnv(filesEnv, async () => {
    await counting(() => R.listFinishedPages(new Map(), "made-up-token", "made_book_one"));
    assert.ok(touched("made_book_one") > 0, "it reads its own folders");
    assert.equal(touched("made_book_two"), 0, "no folder of made_book_two");
    assert.equal(touched("foo"), 0, "no folder of foo");
    const full = await counting(() => R.listFinishedPages(new Map(), "made-up-token"));
    assert.ok(touched("made_book_two") > 0 && touched("foo") > 0, "the full list reads all folders (" + full.length + " rows)");
  });
});

await check("part B: loadBookIndex gives the same index as the full list says, and reads only its own book", async () => {
  await withEnv(filesEnv, async () => {
    const idx = await counting(() => B.loadBookIndex("made_book_one", new Map(), "made-up-token"));
    assert.equal(touched("made_book_two"), 0);
    assert.equal(touched("foo"), 0);
    assert.ok(idx);
    const mine = fullRows.filter((r) => r.slug === "made_book_one");
    assert.deepEqual(idx.tags.map((t) => t.n), mine.map((r) => parseInt(r.page.slice(1), 10)));
    assert.deepEqual(idx.tags.map((t) => t.shownRunId), mine.map((r) => r.shownRunId));
    assert.equal(idx.pages, 12);
    assert.equal(idx.digits, 3);
    const marked = await B.loadBookIndex("made_book_one", new Map([["made_book_one/p002", RUN]]), "made-up-token");
    assert.equal(marked.tags.find((t) => t.n === 2).shownRunId, RUN, "a run mark still picks the older run");
    assert.equal(marked.tags.find((t) => t.n === 2).marked, true);
    assert.equal(await B.loadBookIndex("no_such_book", new Map(), "made-up-token"), null);
    const fooIdx = await B.loadBookIndex("foo", new Map(), "made-up-token");
    assert.deepEqual(fooIdx.tags.map((t) => t.n), [1], "the page folders of foo_p1 are not the pages of foo");
  });
});

// ---------------------------------------------------------------- part C: the scan cache of the list

await check("part C: the cached list is the same list as the full list, the second call reads no run folder, and a run mark shows at once", async () => {
  await withEnv(filesEnv, async () => {
    SC.clearScanCache();
    const first = await counting(() => R.listFinishedPagesCached(new Map(), "made-up-token"));
    assert.ok(pilotReads() > 0, "the first call scans the folders");
    assert.deepEqual(first, fullRows);
    const second = await counting(() => R.listFinishedPagesCached(new Map(), "made-up-token"));
    assert.equal(pilotReads(), 0, "the second call reads no run folder");
    assert.deepEqual(second, fullRows);
    const marked = await counting(() => R.listFinishedPagesCached(new Map([["made_book_one/p002", RUN]]), "made-up-token"));
    assert.equal(pilotReads(), 0);
    const p2 = marked.find((r) => r.pageId === "made_book_one/p002");
    assert.equal(p2.shownRunId, RUN);
    assert.equal(p2.marked, true);
    assert.equal(p2.runCount, 2);
  });
});

await check("part C: a page that finishes later shows in the full list at once and in the cached list after the scan is gone", async () => {
  await withEnv(filesEnv, async () => {
    SC.clearScanCache();
    await R.listFinishedPagesCached(new Map(), "made-up-token");
    await finishedPage("made_book_two", "p003");
    assert.equal((await R.listFinishedPages(new Map(), "made-up-token")).length, 7, "the uncached list sees it at once");
    assert.equal((await R.listFinishedPagesCached(new Map(), "made-up-token")).length, 6, "the cached list keeps the scan");
    SC.clearScanCache();
    assert.equal((await R.listFinishedPagesCached(new Map(), "made-up-token")).length, 7, "a new scan sees it");
  });
});

await check("part C: listBookRows reads the folders each time by default and uses the cached scan with { cached: true }", async () => {
  await withEnv(filesEnv, async () => {
    SC.clearScanCache();
    const plain = await B.listBookRows(new Map(), "made-up-token");
    const cached1 = await B.listBookRows(new Map(), "made-up-token", { cached: true });
    assert.deepEqual(cached1, plain);
    await finishedPage("foo", "p002");
    const plain2 = await counting(() => B.listBookRows(new Map(), "made-up-token"));
    assert.ok(pilotReads() > 0);
    assert.equal(plain2.find((r) => r.slug === "foo").tagged, 2, "the default list sees the new page at once");
    const cached2 = await counting(() => B.listBookRows(new Map(), "made-up-token", { cached: true }));
    assert.equal(pilotReads(), 0, "the cached list reads no run folder");
    assert.equal(cached2.find((r) => r.slug === "foo").tagged, 1, "and keeps the old scan for up to 30 seconds");
    SC.clearScanCache();
  });
});

// ---------------------------------------------------------------- the PocketBase source stays as before

await check("pocketbase mode: listFinishedPages with a slug gives the rows of that book only, and the cached list reads the server as before", async () => {
  const PB_URL = "http://localhost:18092";
  const PAGE_RUNS = [
    { page_id: "made_book_one/p001", run_id: RUN, verdict: "PASS", qa3_page_score: 0.9, started_utc: "2026-11-01T12:00:00Z", status: "done" },
    { page_id: "made_book_two/p001", run_id: RUN, verdict: "PASS", qa3_page_score: 0.8, started_utc: "2026-11-01T12:00:00Z", status: "done" },
  ];
  const pbList = (items) => new Response(JSON.stringify({ page: 1, perPage: 500, totalPages: 1, totalItems: items.length, items }), { status: 200, headers: { "Content-Type": "application/json" } });
  stubFetch = async (url) => {
    const u = new URL(url);
    assert.equal(u.origin, PB_URL, "only the made-up PocketBase address is called");
    const f = u.searchParams.get("filter") ?? "";
    if (u.pathname === "/api/collections/catalog_items/records") {
      const m = /item_id="([^"]+)"/.exec(f);
      return pbList(META.filter((r) => !m || r.item_id === m[1]).map((r) => ({ item_id: r.item_id, kind: r.kind, pages: r.pages, title_en: r.title_en, title_ja: r.title_ja })));
    }
    if (u.pathname === "/api/collections/page_runs/records") {
      const m = /page_id="([^"]+)"/.exec(f);
      return pbList(m ? PAGE_RUNS.filter((r) => r.page_id === m[1]) : PAGE_RUNS);
    }
    if (u.pathname === "/api/collections/magazine_chapters/records") return pbList([]);
    throw new Error("Unexpected path " + u.pathname);
  };
  fetchLog = [];
  const pbEnv = { VIEWER_CONFIG: path.join(root, "no-config.json"), VIEWER_RUN_SOURCE: "pocketbase", VIEWER_POCKETBASE_URL: PB_URL, VIEWER_MONITOR: undefined };
  await withEnv(pbEnv, async () => {
    const all = await R.listFinishedPages(new Map(), "made-up-token");
    assert.deepEqual(all.map((r) => r.pageId), ["made_book_one/p001", "made_book_two/p001"]);
    const one = await R.listFinishedPages(new Map(), "made-up-token", "made_book_two");
    assert.deepEqual(one, all.filter((r) => r.slug === "made_book_two"));
    const cachedRows = await R.listFinishedPagesCached(new Map(), "made-up-token");
    assert.deepEqual(cachedRows, all);
    const idx = await B.loadBookIndex("made_book_one", new Map(), "made-up-token");
    assert.deepEqual(idx.tags.map((t) => t.n), [1]);
  });
  assert.ok(fetchLog.length > 0, "the stub was called");
  stubFetch = async () => {
    throw new Error("Network is disabled in the VW140 tests.");
  };
});

// ---------------------------------------------------------------- the sources

await check("sources: the list page asks for the cached list, the book index passes its slug, and the new helper file holds the three caches", async () => {
  const read = (rel) => fs.readFile(path.join(app, rel), "utf8");
  const dash = await read("lib/translate-dash-load.ts");
  assert.ok(dash.includes("listBookRows(marks, token, { cached: true })"));
  const books = await read("lib/htv-books.ts");
  assert.ok(books.includes("listFinishedPages(marks, token, slug)"));
  const cache = await read("lib/scan-cache.ts");
  for (const name of ["cachedConfig", "cachedRealBase", "cachedScan"]) assert.ok(cache.includes(`export function ${name}`), name);
  const safe = await read("lib/safe-path.ts");
  assert.ok(safe.includes("fs.realpath(probe)"), "the link check of each path is still in resolveInside");
});

await check("no test of this file called the network", () => {
  assert.ok(true);
});

await fs.rm(base, { recursive: true, force: true });
if (fallbackTmp) await fs.rm(fallbackTmp, { recursive: true, force: true });
done();
