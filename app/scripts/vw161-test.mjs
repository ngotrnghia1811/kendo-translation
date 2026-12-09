// VW161: compare the Books scan with the prior Viewer source. Use fixture data only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { checker, installAppHooks, jl, madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app);
const booksUrl = new URL("../lib/books.ts", import.meta.url).href;
const oldUrl = `${booksUrl}?vw161-original`;
const baselinePath = process.argv.find((arg) => arg.startsWith("--baseline="))?.slice("--baseline=".length);
const oldSource = baselinePath
  ? await fs.readFile(baselinePath, "utf8")
  : execFileSync("git", ["--no-optional-locks", "show", "77760ed:app/lib/books.ts"], { cwd: app, encoding: "utf8" });
assert.equal(createHash("sha256").update(oldSource).digest("hex"), "1cf2147daa62b29e0a24eae75224f8299459688cacdcb3f74560e4b4a817489c");
registerHooks({ load(url, context, next) {
  if (url === oldUrl) return { format: "module-typescript", source: oldSource, shortCircuit: true };
  return next(url, context);
} });
const old = await import(oldUrl);
const mutate = process.argv.includes("--old");
const books = mutate ? old : await import(booksUrl);
const { cachedScanSwr, clearScanSwr, SCAN_SWR_TTL_MS } = await import("../lib/scan-swr.ts");
const { clearScanCache } = await import("../lib/scan-cache.ts");
const { check, done } = checker();
const older = "20261101T120000Z";
const newer = "20261102T120000Z";
const summary = `pilot-run/made_book_p001/${newer}/summary.json`;
const qa = (verdict, page_score = 0.8) => ({ qa: { QA_3: { verdict, page_score } } });
const firstVerdict = (rows) => rows.find((r) => r.id === "made_book").pagesWithRuns[0].verdict;

function deadline(promise) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Result did not arrive before release")), 1_500); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function fixture(fn) {
  const { root, w } = await madeUpRoot("vw161-");
  const cwd = process.cwd();
  const env = process.env.VIEWER_CONFIG;
  const realNow = Date.now;
  const realFetch = globalThis.fetch;
  const data = path.join(root, "data");
  const fixtureApp = path.join(root, "app");
  const cacheDir = path.join(data, "scan-cache");
  const hash = createHash("sha1").update(data).digest("hex").slice(0, 16);
  const cacheFile = path.join(cacheDir, `books-scan-${hash}.json`);
  const key = `books-scan\u0000${data}`;
  const log = [];
  const writes = [];
  const methods = Object.fromEntries(["readdir", "readFile", "realpath", "writeFile", "rename"].map((name) => [name, fs[name]]));
  let now = Date.UTC(2026, 11, 8);
  let intercept = () => {};

  const page = async (folder, q = qa("PASS")) => {
    await w(`data/pilot-run/${folder}/${older}/summary.json`, qa("FAIL", 0.2));
    await w(`data/pilot-run/${folder}/${newer}/summary.json`, q);
  };
  const advance = (ms) => { now += ms; };
  const counts = (onlyPilot = true) => {
    const ops = onlyPilot ? log.filter((e) => /^pilot-run(?:\/|$)/.test(e.rel)) : log;
    return { directoryLists: ops.filter((e) => e.name === "readdir").length, fileReads: ops.filter((e) => e.name === "readFile").length };
  };
  const joinRefresh = () => cachedScanSwr(key, () => { throw new Error("No Books refresh to join"); }, { maxStaleMs: 0 });
  const saved = (count) => deadline((async () => {
    // The shared helper saves a scan after the return value settles.
    for (let i = 0; i < 100 && writes.filter((e) => e === "rename").length < count; i++) await delay(10);
    assert.equal(writes.filter((e) => e === "rename").length, count, "Completed disk cache writes");
    return methods.readFile(cacheFile, "utf8");
  })());

  try {
    await w("viewer.config.json", { translatorDataDir: data, runSource: "files" });
    await w("data/pilot-sample/book-slugs.json", { books: [
      { slug: "made_book", pages: 4 }, { slug: "made_magazine", magazine_year: 2026 }, { slug: "made_empty" },
    ] });
    await w("data/item-metadata/items.filled.jsonl", jl([
      { item_id: "made_book", kind: "book", title_en: "Made-up book", author_en: "Made-up author" },
      { item_id: "articlea-full", kind: "web-article", title_en: "Made-up article A", pages: 0 },
      { item_id: "articleb-full", kind: "web-article", title_en: "Made-up article B", pages: 0 },
    ]));
    await w("data/item-metadata/magazine-chapters.jsonl", "");
    await page("made_book_p002", { qa: { QA_2: { verdict: "FAIL" } } });
    await page("made_book_p001");
    await page("made_magazine_p001");
    await page("articlea_p001");
    await page("articleb_p001");
    await w("data/pilot-run/made_empty_p003/no-stamp/readme", "No stamped run");
    await w("data/pilot-run/._made_book_p001", "Side file");
    await w("data/pilot-run/._articlea_p001", "Side file");
    await w("data/pilot-run/.notes_p006", "Dot name");
    await w(`data/pilot-run/made_book_p001/._${newer}`, "Side file in page folder");
    await fs.mkdir(fixtureApp);
    process.chdir(fixtureApp);
    process.env.VIEWER_CONFIG = path.join(root, "viewer.config.json");
    Date.now = () => now;
    globalThis.fetch = () => { throw new Error("No network in this fixture"); };
    clearScanCache();
    clearScanSwr();
    for (const [name, method] of Object.entries(methods)) {
      fs[name] = async (file, ...args) => {
        const rel = typeof file === "string" ? path.relative(data, file) : "..";
        if (rel !== ".." && !rel.startsWith("../") && !rel.startsWith("scan-cache/")) {
          log.push({ name, rel });
          const pending = intercept(name, rel);
          if (pending) await pending;
        }
        if (name === "writeFile" && path.dirname(file) === cacheDir) writes.push(name);
        const result = await method(file, ...args);
        if (name === "rename" && args[0] === cacheFile) writes.push(name);
        return result;
      };
    }
    await fn({ w, page, advance, counts, log, writes, saved, joinRefresh, interceptWith: (fn) => { intercept = fn; } });
  } finally {
    Object.assign(fs, methods);
    globalThis.fetch = realFetch;
    Date.now = realNow;
    if (env === undefined) delete process.env.VIEWER_CONFIG;
    else process.env.VIEWER_CONFIG = env;
    process.chdir(cwd);
    await fs.rm(root, { recursive: true, force: true });
  }
}

await check("VW161 fresh BookRows equal the old BookRows", () => fixture(async ({ counts, log, saved }) => {
  const expected = await old.listBooks();
  const previous = counts();
  const previousFull = counts(false);
  log.length = 0;
  const actual = await books.listBooks();
  console.log(`      Pilot scan: old ${JSON.stringify(previous)}, ${mutate ? "mutation" : "new"} ${JSON.stringify(counts())}`);
  console.log(`      All Translator data: old ${JSON.stringify(previousFull)}, ${mutate ? "mutation" : "new"} ${JSON.stringify(counts(false))}`);
  if (!mutate) await saved(1);
  assert.deepEqual(actual, expected);
  assert.deepEqual(actual.map((r) => r.group), ["book", "magazine", "book", "article", "article"]);
  assert.equal(actual.find((r) => r.id === "articlea").titleEn, "Made-up article A");
  assert.deepEqual(actual[0].pagesWithRuns.map(({ pageName, runFolder, verdict, score }) => [pageName, runFolder, verdict, score]), [
    ["p001", newer, "PASS", 0.8], ["p002", newer, null, null],
  ]);
  assert.deepEqual(actual[2].pagesWithRuns, []);
}));

await check("VW161 no file operation targets a side file or dot name", () => fixture(async ({ log, saved }) => {
  await books.listBooks();
  if (!mutate) await saved(1);
  assert.deepEqual(log.filter((e) => /(?:^|\/)\.[^/]+/.test(e.rel)), []);
  assert.ok(!log.some((e) => e.name === "readFile" && e.rel.includes(older)));
}));

await check("VW161 one pilot scan on cold call and no pilot I/O inside TTL", () => fixture(async ({ advance, counts, saved }) => {
  const first = await books.listBooks();
  assert.equal(counts().fileReads, 5);
  advance(SCAN_SWR_TTL_MS - 1);
  const cold = counts();
  assert.deepEqual(await books.listBooks(), first);
  if (!mutate) await saved(1);
  assert.deepEqual(counts(), cold);
  assert.equal(cold.directoryLists, 7);
}));

await check("VW161 TTL serves stale rows before one refresh and then shows the new verdict", () => fixture(async ({ w, advance, saved, interceptWith, joinRefresh }) => {
  assert.equal(firstVerdict(await books.listBooks()), "PASS");
  await w(`data/${summary}`, qa("FAIL"));
  advance(SCAN_SWR_TTL_MS);
  const gate = Promise.withResolvers();
  const started = Promise.withResolvers();
  let scans = 0;
  interceptWith((name, rel) => {
    if (name === "readdir" && rel === "pilot-run") {
      scans++;
      started.resolve();
      return gate.promise;
    }
  });
  const pending = [books.listBooks(), books.listBooks()];
  let refresh;
  try {
    await deadline(started.promise);
    const stale = await deadline(Promise.all(pending));
    assert.deepEqual(stale.map(firstVerdict), ["PASS", "PASS"]);
    assert.equal(scans, 1);
    refresh = joinRefresh();
    gate.resolve();
    await refresh;
    assert.equal(firstVerdict(await books.listBooks()), "FAIL");
    assert.equal(scans, 1);
  } finally {
    gate.resolve();
    await Promise.allSettled([...pending, refresh]);
    if (!mutate) await saved(2);
  }
}));

await check("VW161 fresh disk cache serves rows after memory clears without a pilot scan", () => fixture(async ({ w, log, counts, saved }) => {
  const first = await books.listBooks();
  if (!mutate) await saved(1);
  await w(`data/${summary}`, qa("FAIL"));
  clearScanSwr();
  log.length = 0;
  const fromDisk = await books.listBooks();
  assert.deepEqual(counts(), { directoryLists: 0, fileReads: 0 });
  assert.deepEqual(fromDisk, first);
}));

await check("VW161 failed refresh keeps last good rows and does not write to disk", () => fixture(async ({ advance, writes, saved, interceptWith, joinRefresh }) => {
  const first = await books.listBooks();
  const before = !mutate && await saved(1);
  advance(SCAN_SWR_TTL_MS);
  const gate = Promise.withResolvers();
  const started = Promise.withResolvers();
  interceptWith((name, rel) => {
    if (name === "readFile" && rel === summary) {
      started.resolve();
      return gate.promise.then(() => { throw Object.assign(new Error("Fixture disk error"), { code: "EIO" }); });
    }
  });
  const pending = books.listBooks();
  let refresh;
  try {
    await deadline(started.promise);
    assert.deepEqual(await deadline(pending), first);
    refresh = assert.rejects(joinRefresh(), { code: "EIO" });
    gate.resolve();
    await refresh;
    assert.deepEqual(writes, ["writeFile", "rename"]);
    assert.equal(await saved(1), before);
  } finally {
    gate.resolve();
    await Promise.allSettled([pending, refresh]);
  }
}));

await check("VW161 article detail stays live and rejects a dot ID as before", () => fixture(async ({ page, saved }) => {
  await books.listBooks();
  if (!mutate) await saved(1);
  assert.equal((await books.getBookDetail("articlea")).group, "article");
  await page("articlec_p001");
  assert.equal((await books.getBookDetail("articlec")).group, "article");
  const badName = { name: "PathError", message: "Bad book name." };
  await assert.rejects(old.getBookDetail("._articlea"), badName);
  await assert.rejects(books.getBookDetail("._articlea"), badName);
}));

done();
