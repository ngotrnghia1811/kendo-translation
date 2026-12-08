// VW156 (Q-A 3:40.7, 3:41.1 rows D1 to D8): use made-up scan rows and files only.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { checker, installAppHooks, jl, madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app);
const diskUrl = new URL("../lib/scan-disk.ts", import.meta.url).href;
const { scanDiskPath, scanDiskStore, SCAN_DISK_MAX_BYTES } = await import(diskUrl);
const { cachedScanSwr, clearScanSwr } = await import("../lib/scan-swr.ts");
const { clearScanCache } = await import("../lib/scan-cache.ts");
const { check, done } = checker();
const tick = () => new Promise((resolve) => setImmediate(resolve));
const unexpected = () => { throw new Error("Unexpected scan"); };
const older = "20261101T120000Z";
const newer = "20261102T120000Z";
const now = Date.UTC(2026, 11, 8);
const oldAt = now - 30_000;
const sample = [{ slug: "made_book", page: "p001", runs: [{ runId: older, startedUtc: "2026-11-01T12:00:00Z", status: "done", verdict: "PASS", score: 0.9 }] }];
const changed = [{ ...sample[0], page: "p002", runs: [{ ...sample[0].runs[0], verdict: "FAIL", score: null }] }];
const big = (slug) => Array.from({ length: 5_000 }, (_, i) => ({ ...sample[0], slug, page: `p${i + 1}` }));
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

function deadline(promise) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Wait exceeded 2 s")), 2_000); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function tracked(store) {
  const writes = [];
  let reads = 0;
  const disk = {
    read: () => { reads++; return store.read(); },
    write: (...args) => {
      const write = store.write(...args);
      writes.push(write);
      return write;
    },
  };
  return { disk, writes, reads: () => reads, flush: () => Promise.allSettled(writes) };
}

function pendingScan() {
  const gate = Promise.withResolvers();
  const started = Promise.withResolvers();
  let calls = 0;
  return {
    gate, started: started.promise, calls: () => calls,
    load: () => { calls++; started.resolve(); return gate.promise; },
  };
}

async function expectPending(promise) {
  const sentinel = Symbol("pending");
  assert.equal(await Promise.race([promise, tick().then(() => sentinel)]), sentinel);
}

async function silent(fn) {
  const rejections = [];
  const onRejection = (err) => rejections.push(err);
  process.on("unhandledRejection", onRejection);
  try {
    await fn();
    await tick();
    assert.deepEqual(rejections, []);
  } finally {
    process.off("unhandledRejection", onRejection);
  }
}

async function fixture(fn) {
  const { base, root, w } = await madeUpRoot("vw156-");
  const dir = path.join(root, "cache");
  const data = path.join(root, "data");
  const file = scanDiskPath(data, dir);
  const clock = () => now;
  const store = scanDiskStore(data, { dir, clock });
  const track = tracked(store);
  const key = `finished-folders\u0000${data}`;
  const opts = { clock, disk: track.disk };
  clearScanSwr();
  try {
    await fn({ root, w, dir, data, file, clock, store, track, key, opts });
  } finally {
    clearScanSwr();
    await track.flush();
    await fs.rm(base, { recursive: true, force: true });
  }
}

async function childWriter() {
  const [dir, data, slug, ready] = process.argv.slice(3);
  const temp = await fs.realpath(process.env.TMPDIR);
  assert.ok(dir.startsWith(`${temp}${path.sep}`) && data.startsWith(`${temp}${path.sep}`) && ready.startsWith(`${temp}${path.sep}`));
  const store = scanDiskStore(data, { dir, clock: () => now });
  const rename = fs.rename;
  fs.rename = async (...args) => {
    await fs.writeFile(`${ready}-${slug}`, "ready");
    const until = performance.now() + 2_000;
    while (!(await fs.stat(`${ready}-${slug === "a" ? "b" : "a"}`).catch(() => null))) {
      if (performance.now() > until) throw new Error("The other writer did not reach rename");
    }
    return rename(...args);
  };
  await store.write(big(slug), now);
  assert.ok(await fs.stat(`${ready}-${slug}`), "the writer used rename");
}

if (process.argv[2] === "--child-writer") {
  await childWriter();
} else {
  await suite();
}

async function suite() {
  await check("R2: path uses SHA-1 and the default folder", () => {
    const data = "/made-up/a";
    const hash = createHash("sha1").update(data).digest("hex").slice(0, 16);
    const file = scanDiskPath(data);
    assert.equal(path.basename(file), `finished-folders-${hash}.json`);
    assert.notEqual(file, scanDiskPath("/made-up/b"));
    assert.equal(path.dirname(file), path.resolve(process.cwd(), "..", "data", "scan-cache"));
  });

  await check("R3: scan writes compact JSON at the end of the load", () => fixture(async ({ key, opts, track, data, file, dir }) => {
    const scan = pendingScan();
    let time = oldAt;
    const result = cachedScanSwr(key, scan.load, { ...opts, clock: () => time });
    try {
      await deadline(scan.started);
      time = now;
    } finally {
      scan.gate.resolve(sample);
    }
    assert.deepEqual(await result, sample);
    await track.flush();
    assert.equal(track.writes.length, 1);
    const raw = await fs.readFile(file, "utf8");
    assert.equal(raw, JSON.stringify({ version: 1, dataDir: data, savedAtMs: now, rows: sample }));
    assert.deepEqual(await fs.readdir(dir), [path.basename(file)]);
  }));

  await check("R3: a cold caller does not wait for the write", () => fixture(async ({ key, opts }) => {
    const write = Promise.withResolvers();
    const started = Promise.withResolvers();
    const disk = { read: async () => null, write: () => { started.resolve(); return write.promise; } };
    const first = cachedScanSwr(key, async () => sample, { ...opts, disk });
    try {
      await deadline(started.promise);
      assert.deepEqual(await deadline(first), sample);
    } finally {
      write.resolve();
      await Promise.allSettled([first]);
    }
  }));

  await check("R3: a write error cannot reject the page or the store", () => fixture(async ({ key, opts, data, root }) => {
    const plain = path.join(root, "plain");
    await fs.writeFile(plain, "a file");
    const store = scanDiskStore(data, { dir: path.join(plain, "no-dir") });
    const track = tracked(store);
    await silent(async () => {
      assert.deepEqual(await cachedScanSwr(key, async () => sample, { ...opts, disk: track.disk }), sample);
      assert.deepEqual((await track.flush()).map((item) => item.status), ["fulfilled"]);
      const disk = { ...track.disk, write: async () => { throw new Error("write denied"); } };
      assert.deepEqual(await cachedScanSwr("reject-write", async () => sample, { ...opts, disk }), sample);
    });
  }));

  await check("R3: an empty scan keeps the old file and updates memory", () => fixture(async ({ store, key, opts, track, file }) => {
    await store.write(sample, oldAt);
    const old = await fs.readFile(file, "utf8");
    assert.deepEqual(await cachedScanSwr(key, async () => [], { ...opts, maxStaleMs: 0 }), []);
    assert.deepEqual(await cachedScanSwr(key, unexpected, opts), []);
    await track.flush();
    assert.equal(await fs.readFile(file, "utf8"), old);
  }));

  await check("R4: an old file shows at once during one scan", () => fixture(async ({ store, track, key, opts }) => {
    await store.write(sample, oldAt);
    const scan = pendingScan();
    const first = cachedScanSwr(key, scan.load, opts);
    let joined;
    try {
      assert.deepEqual(await deadline(first), sample);
      await deadline(scan.started);
      assert.deepEqual(await deadline(cachedScanSwr(key, scan.load, opts)), sample);
      assert.equal(scan.calls(), 1);
      assert.equal(track.reads(), 1);
      joined = cachedScanSwr(key, scan.load, { ...opts, maxStaleMs: 0 });
    } finally {
      scan.gate.resolve(changed);
      await Promise.allSettled([first, joined]);
    }
    assert.deepEqual(await joined, changed);
    await track.flush();
    assert.deepEqual(await store.read(), { value: changed, savedAtMs: now });
    assert.deepEqual(await cachedScanSwr(key, unexpected, opts), changed);
  }));

  await check("R4: a fresh file starts no scan and reads once", () => fixture(async ({ store, track, key, opts }) => {
    await store.write(sample, oldAt + 1);
    const scan = pendingScan();
    try {
      assert.deepEqual(await deadline(cachedScanSwr(key, scan.load, opts)), sample);
      assert.deepEqual(await deadline(cachedScanSwr(key, scan.load, opts)), sample);
      assert.equal(scan.calls(), 0);
      assert.equal(track.reads(), 1);
    } finally {
      scan.gate.resolve(changed);
      await tick();
    }
  }));

  await check("R4: same key shares one read and other keys do not wait", () => fixture(async ({ store, key, data, dir, clock, opts, track }) => {
    await store.write(sample, oldAt);
    const scan = pendingScan();
    const read = Promise.withResolvers();
    let reads = 0;
    const disk = { ...track.disk, read: () => { reads++; return read.promise; } };
    const a = cachedScanSwr(key, scan.load, { ...opts, disk });
    const b = cachedScanSwr(key, scan.load, { ...opts, disk });
    const otherStore = scanDiskStore(`${data}-other`, { dir, clock });
    const other = tracked(otherStore);
    let joined;
    try {
      assert.deepEqual(await deadline(cachedScanSwr(`${key}-other`, async () => changed, { clock, disk: other.disk })), changed);
      await other.flush();
      assert.deepEqual(await otherStore.read(), { value: changed, savedAtMs: now });
      await expectPending(a);
      const saved = await store.read();
      assert.deepEqual(saved, { value: sample, savedAtMs: oldAt });
      read.resolve(saved);
      assert.deepEqual(await deadline(Promise.all([a, b])), [sample, sample]);
      await deadline(scan.started);
      assert.equal(reads, 1);
      assert.equal(scan.calls(), 1);
      joined = cachedScanSwr(key, scan.load, { ...opts, maxStaleMs: 0 });
    } finally {
      read.resolve(null);
      scan.gate.resolve(sample);
      await Promise.allSettled([a, b, joined]);
    }
  }));

  const badFiles = {
    missing: async () => {},
    empty: (file) => fs.writeFile(file, ""),
    directory: (file) => fs.mkdir(file),
    "invalid JSON": (file) => fs.writeFile(file, "{"),
    version: (file, payload) => fs.writeFile(file, JSON.stringify({ ...payload, version: 2 })),
    dataDir: (file, payload) => fs.writeFile(file, JSON.stringify({ ...payload, dataDir: "/made-up/other" })),
    future: (file, payload) => fs.writeFile(file, JSON.stringify({ ...payload, savedAtMs: now + 60_001 })),
    "nonnumeric time": (file, payload) => fs.writeFile(file, JSON.stringify({ ...payload, savedAtMs: String(now) })),
    "nonfinite time": (file, payload) => fs.writeFile(file, JSON.stringify(payload).replace(`"savedAtMs":${now}`, '"savedAtMs":1e999')),
    verdict: (file, payload) => fs.writeFile(file, JSON.stringify(payload).replace('"PASS"', '"NO"')),
    score: (file, payload) => fs.writeFile(file, JSON.stringify(payload).replace('"score":0.9', '"score":1e999')),
    runs: (file, payload) => fs.writeFile(file, JSON.stringify({ ...payload, rows: [{ slug: "x", page: "p001" }] })),
    marks: (file, payload) => fs.writeFile(file, JSON.stringify({ ...payload, rows: [{ ...sample[0], marked: true }] })),
    oversized: async (file, payload) => {
      const raw = JSON.stringify(payload);
      await fs.writeFile(file, raw.padEnd(SCAN_DISK_MAX_BYTES + 1));
    },
  };
  for (const [name, setup] of Object.entries(badFiles)) {
    await check(`R4/R5: no usable file (${name})`, () => fixture(async ({ data, dir, file, key, opts, track }) => {
      await fs.mkdir(dir, { recursive: true });
      await setup(file, { version: 1, dataDir: data, savedAtMs: now, rows: sample });
      const scan = pendingScan();
      const calls = [cachedScanSwr(key, scan.load, opts), cachedScanSwr(key, scan.load, opts)];
      const settled = Promise.allSettled(calls);
      const err = new Error("scan failed");
      try {
        await deadline(Promise.race([scan.started, settled]));
        await expectPending(calls[0]);
        assert.equal(scan.calls(), 1);
      } finally {
        scan.gate.reject(err);
        // Invalid mutations can skip the scan and leave its gate without a caller.
        await Promise.allSettled([scan.gate.promise, settled]);
      }
      assert.deepEqual(await settled, calls.map(() => ({ status: "rejected", reason: err })));
      assert.equal(track.writes.length, 0);
      assert.deepEqual(await cachedScanSwr(key, async () => changed, opts), changed);
      assert.equal(track.reads(), 2);
    }));
  }

  await check("R4/R5: filesystem and adapter read errors fall back to scan", () => fixture(async ({ store, key, opts, file }) => {
    await store.write(sample, now);
    const readFile = fs.readFile;
    let denied = 0;
    fs.readFile = (...args) => {
      if (args[0] !== file) return readFile(...args);
      denied++;
      return Promise.reject(Object.assign(new Error("permission denied"), { code: "EACCES" }));
    };
    try {
      assert.deepEqual(await cachedScanSwr(key, async () => changed, opts), changed);
      assert.equal(denied, 1);
    } finally {
      fs.readFile = readFile;
    }
    const disk = { read: () => { throw new Error("read denied"); }, write: async () => {} };
    assert.deepEqual(await cachedScanSwr("reject-read", async () => changed, { ...opts, disk }), changed);
  }));

  await check("R5: default accepts a 10-day file but a finite age refuses it", () => fixture(async ({ store, key, opts }) => {
    await store.write(sample, now - 10 * 86_400_000);
    const defaultScan = pendingScan();
    const fromDefault = cachedScanSwr(key, defaultScan.load, opts);
    try {
      assert.deepEqual(await deadline(fromDefault), sample);
      await deadline(defaultScan.started);
    } finally {
      // Leave the old disk copy in place for the finite-age call.
      defaultScan.gate.reject(new Error("scan failed"));
      await Promise.allSettled([defaultScan.gate.promise, fromDefault]);
      await tick();
      clearScanSwr();
    }
    const scan = pendingScan();
    const first = cachedScanSwr(key, scan.load, { ...opts, maxStaleMs: 60_000 });
    let joined;
    try {
      await deadline(Promise.race([scan.started, first]));
      await expectPending(first);
      joined = cachedScanSwr(key, scan.load, { ...opts, maxStaleMs: 60_000 });
      await expectPending(joined);
    } finally {
      scan.gate.resolve(changed);
      await Promise.allSettled([first, joined]);
    }
    assert.deepEqual(await Promise.all([first, joined]), [changed, changed]);
  }));

  await check("R5: an oversized file is rejected before the read", () => fixture(async ({ data, dir, file, store }) => {
    await fs.mkdir(dir, { recursive: true });
    await badFiles.oversized(file, { version: 1, dataDir: data, savedAtMs: now, rows: sample });
    const readFile = fs.readFile;
    let reads = 0;
    fs.readFile = (...args) => {
      if (args[0] === file) reads++;
      return readFile(...args);
    };
    try {
      assert.equal(await store.read(), null);
      assert.equal(reads, 0);
    } finally {
      fs.readFile = readFile;
    }
  }));

  await check("R4/R9: a failed background scan keeps the saved file and retries", () => fixture(async ({ store, key, opts, track, file }) => {
    await store.write(sample, now - 10 * 86_400_000);
    const before = await fs.readFile(file, "utf8");
    let scans = 0;
    await silent(async () => {
      assert.deepEqual(await cachedScanSwr(key, async () => { scans++; throw new Error("scan failed"); }, opts), sample);
      await tick();
      assert.equal(scans, 1);
      assert.equal(track.writes.length, 0);
      assert.equal(await fs.readFile(file, "utf8"), before);
      assert.deepEqual(await cachedScanSwr(key, async () => { scans++; return changed; }, opts), sample);
      assert.equal(scans, 2);
      assert.equal(track.reads(), 1);
      await tick();
      await track.flush();
      assert.deepEqual(await store.read(), { value: changed, savedAtMs: now });
    });
  }));

  await check("R1/R6: a saved list applies new marks and titles before the scan ends", () => fixture(async ({ key, root, data, dir, w, store, track, file }) => {
    const shim = `import { scanDiskStore as store } from ${JSON.stringify(diskUrl)};
      export const scanDiskStore = (dataDir) => globalThis.vw156DiskForTest(dataDir, store);`;
    const hook = registerHooks({ resolve(specifier, context, next) {
      if (specifier === "./scan-disk" && context.parentURL?.endsWith("/lib/htv-runs.ts")) {
        return { url: `data:text/javascript,${encodeURIComponent(shim)}`, shortCircuit: true };
      }
      return next(specifier, context);
    } });
    globalThis.vw156DiskForTest = (dataDir, actual) => {
      assert.equal(dataDir, data);
      const testStore = actual(dataDir, { dir });
      return { read: testStore.read, write: track.disk.write };
    };
    const pilot = path.join(data, "pilot-run");
    const oldNow = Date.now;
    const oldRead = fs.readdir;
    const oldFetch = globalThis.fetch;
    const vars = { VIEWER_CONFIG: path.join(root, "files.config.json"), VIEWER_RUN_SOURCE: "files", VIEWER_POCKETBASE_URL: "" };
    const oldVars = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
    const start = Promise.withResolvers();
    const gate = Promise.withResolvers();
    const title = async (name) => w("data/item-metadata/items.filled.jsonl", jl([{ item_id: "made_book", kind: "book", pages: 3, title_en: name }]));
    const finishedPage = async (page, run, day) => {
      const item = `data/pilot-run/made_book_${page}/${run}`;
      await w(`${item}/summary.json`, { status: "done", qa: { QA_3: { verdict: "PASS", page_score: 0.9 } } });
      await w(`${item}/run.json`, { started_utc: `2026-11-0${day}T12:00:00Z` });
      await w(`${item}/results/TS_3.json`, {});
      await w(`${item}/results/ED_3.json`, {});
    };
    let drained;
    let started = false;
    try {
      const { listFinishedPagesCached } = await import("../lib/htv-runs.ts");
      await w("files.config.json", { translatorDataDir: data, runSource: "files" });
      await title("Made-up book");
      await w("data/pilot-sample/book-slugs.json", { books: [{ slug: "made_book", pages: 3 }] });
      await finishedPage("p001", older, 1);
      await finishedPage("p001", newer, 2);
      Object.assign(process.env, vars);
      globalThis.fetch = unexpected;
      Date.now = () => oldAt;
      const first = await listFinishedPagesCached(new Map(), "made-up-token");
      assert.deepEqual(first.map((row) => row.shownRunId), [newer]);
      assert.equal(first[0].bookTitle, "Made-up book");
      await track.flush();
      const copy = JSON.parse(await fs.readFile(file, "utf8"));
      assert.deepEqual(Object.keys(copy).sort(), ["dataDir", "rows", "savedAtMs", "version"]);
      assert.deepEqual(Object.keys(copy.rows[0]).sort(), ["page", "runs", "slug"]);
      assert.ok((await store.read())?.value.length === 1);
      clearScanSwr();
      await finishedPage("p002", newer, 2);
      await title("New title for made-up book");
      Date.now = () => now;
      fs.readdir = async (...args) => {
        if (args[0] === pilot) {
          started = true;
          start.resolve();
          await gate.promise;
        }
        return oldRead(...args);
      };
      const marks = new Map([["made_book/p001", older]]);
      const shown = listFinishedPagesCached(marks, "made-up-token");
      void shown.catch(() => {});
      assert.deepEqual(await deadline(shown), [{ ...first[0], bookTitle: "New title for made-up book", shownRunId: older, marked: true }]);
      await deadline(start.promise);
      drained = cachedScanSwr(key, unexpected, { maxStaleMs: 0 });
      gate.resolve();
      await deadline(drained);
      await track.flush();
      const next = await deadline(listFinishedPagesCached(marks, "made-up-token"));
      assert.deepEqual(next.map((row) => row.pageId), ["made_book/p001", "made_book/p002"]);
      assert.equal((await store.read()).value.length, 2);
    } finally {
      if (started && !drained) drained = cachedScanSwr(key, async () => [], { maxStaleMs: 0 });
      gate.resolve();
      await Promise.allSettled([drained]);
      fs.readdir = oldRead;
      Date.now = oldNow;
      globalThis.fetch = oldFetch;
      for (const [k, v] of Object.entries(oldVars)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      delete globalThis.vw156DiskForTest;
      hook.deregister();
    }
  }));

  await check("R9: both clear helpers drop memory and keep the file", () => fixture(async ({ store, file, key, opts, track }) => {
    await store.write(sample, now);
    const before = await fs.readFile(file, "utf8");
    assert.deepEqual(await cachedScanSwr(key, unexpected, opts), sample);
    for (const [index, clear] of [clearScanSwr, clearScanCache].entries()) {
      clear();
      assert.deepEqual(await cachedScanSwr(key, unexpected, opts), sample);
      assert.equal(track.reads(), index + 2);
      assert.equal(await fs.readFile(file, "utf8"), before);
    }
  }));

  await check("R3: atomic rename preserves the last whole file and cleans temp files", () => fixture(async ({ data, store, file, dir }) => {
    const a = big("a");
    const b = big("b");
    await store.write(a, oldAt);
    const rename = fs.rename;
    let tries = 0;
    let paths;
    fs.rename = async (...args) => {
      tries++;
      paths = args;
      throw new Error("rename failed");
    };
    try {
      await store.write(b, now);
    } finally {
      fs.rename = rename;
    }
    assert.equal(tries, 1);
    assert.equal(paths[1], file);
    assert.match(paths[0].slice(file.length), new RegExp(`^\\.${process.pid}\\.[^./]+\\.tmp$`));
    assert.deepEqual(await fs.readdir(dir), [path.basename(file)]);
    assert.equal(digest(await store.read()), digest({ value: a, savedAtMs: oldAt }));
    await Promise.all([store.write(a, oldAt + 1), store.write(b, now)]);
    const raw = JSON.parse(await fs.readFile(file, "utf8"));
    assert.equal(digest(raw), digest({ version: 1, dataDir: data, savedAtMs: now, rows: b }));
    assert.deepEqual(await fs.readdir(dir), [path.basename(file)]);
  }));

  await check("R3: two processes write complete versions to one file", () => fixture(async ({ root, data, store, dir, file }) => {
    const clean = "/Users/nghiango-mbp/projects/opencode-v2-custom/scripts/dev/cleanenv.sh";
    const ready = path.join(root, "writer");
    const run = promisify(execFile);
    const writers = await Promise.allSettled(["a", "b"].map((slug) => run(clean, ["env", `TMPDIR=${process.env.TMPDIR}`, "node", fileURLToPath(import.meta.url), "--child-writer", dir, data, slug, ready], { cwd: app, timeout: 5_000 })));
    for (const writer of writers) if (writer.status === "rejected") throw writer.reason;
    const saved = await store.read();
    assert.ok(["a", "b"].includes(saved?.value[0]?.slug));
    assert.equal(digest(saved), digest({ value: big(saved.value[0].slug), savedAtMs: now }));
    assert.deepEqual(await fs.readdir(dir), [path.basename(file)]);
  }));

  await check("R5: read and validate 5000 made-up rows", () => fixture(async ({ store, file }) => {
    const rows = big("made_book");
    await store.write(rows, now);
    const size = (await fs.stat(file)).size / (1024 * 1024);
    const start = performance.now();
    const saved = await store.read();
    const ms = performance.now() - start;
    assert.equal(digest(saved), digest({ value: rows, savedAtMs: now }));
    console.log(`      Read and validation: ${ms.toFixed(2)} ms, ${size.toFixed(2)} MB, ${rows.length} rows`);
  }));

  await check("R6/R8: server-only, no cache imports or autonomous work", async () => {
    const read = (rel) => fs.readFile(path.join(app, "lib", rel), "utf8");
    const [disk, swr, runs] = await Promise.all([read("scan-disk.ts"), read("scan-swr.ts"), read("htv-runs.ts")]);
    assert.match(disk, /^import ["']server-only["'];/m);
    assert.doesNotMatch(swr, /["'][^"']*\b(?:htv-runs|scan-disk|scan-cache)(?:\.ts)?["']/);
    for (const code of [disk, swr]) assert.doesNotMatch(code, /\b(?:setInterval|setTimeout|watch)\s*\(/);
    assert.match(runs, /function listFinishedPagesCached\([\s\S]+?disk: scanDiskStore\(dataDir\)/);
  });

  const ignore = await fs.readFile(path.resolve(app, "..", ".gitignore"), "utf8").catch((err) => {
    if (err.code !== "ENOENT") throw err;
    return null;
  });
  if (ignore === null) console.log("Not run: data/* in .gitignore (no repo above the app copy)");
  else await check("R2: .gitignore covers the saved file", () => assert.match(ignore, /^data\/\*$/m));
  done();
}
