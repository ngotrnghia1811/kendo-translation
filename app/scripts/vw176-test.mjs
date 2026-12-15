import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { rm, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup as markup } from "react-dom/server";
import { checker, htmlText, installAppHooks, madeUpRoot } from "./vw-test-kit.mjs";

const app = fileURLToPath(new URL("../", import.meta.url));
const base = path.resolve(app, "..");
const source = (rel) => readFileSync(path.join(base, rel), "utf8");
installAppHooks(app, "/admin/books");
const { check, done } = checker();
const rules = await import("../lib/book-status-rules.ts");
const { NO_ERROR_TEXT, NO_RUNS_TEXT } = await import("../lib/book-detail-rules.ts");
const at = "2026-12-14T03:15:00.000Z";
const now = Date.parse(at) / 1000;
const slug = "part1";
const stored = (book, group, extra = {}) => ({ book, group, snapshot_utc: at, label: group, symbol: "•", progress: "1 of 3 pages", pages_done: 1, pages_total: 3, page_time: "4 min", last_error: null, runs: [], ...extra });
const books = ["stopped", "running", "missing", "completed", "attention"].map((slug) => ({ slug, title: slug, opens: 0, pages: 1 }));
const rows = [stored("stopped", "Stopped"), stored("running", "Running"), stored("completed", "Completed"), stored("attention", "Needs attention")];
const live = async (status = rows) => {
  const { default: List } = await import("../components/LiveAdminBooks.tsx");
  return markup(h(List, { books, status }));
};
const cards = async (status, human, issues) => {
  const { default: Cards } = await import("../components/AdminBookCards.tsx");
  return markup(h(Cards, { status, opens: 0, pages: 4, human, issues }));
};
const migration = "data/scripts/pocketbase/pb_migrations/1793300024_v2_book_status.js";
const factsFile = "app/lib/book-facts.ts";
const snapshot = () => import("../lib/book-status-snapshot.ts");
const fixture = async (value) => {
  const { root, w } = await madeUpRoot("vw176-");
  if (value !== undefined) await w(`book-store/${slug}/status.json`, value);
  return { root, w };
};

async function realBooks() {
  const root = "/Users/nghiango-mbp/git_repo/git_upload/reimplementation-folder/kendo-translation-translator/data";
  const archive = pathToFileURL(path.join(base, "archive/app/lib/")).href;
  const readText = async (rel) => {
    const limit = `${root}/book-store/`;
    const absolute = path.resolve(root, rel);
    if (!absolute.startsWith(limit)) return null;
    try {
      const resolved = await realpath(absolute);
      return resolved.startsWith(limit) ? readFileSync(resolved, "utf8") : null;
    } catch { return null; }
  };
  const readJson = async (rel) => JSON.parse(await readText(rel) ?? "null");
  globalThis.vw176BookStore = { readJson, readText };
  const hooks = registerHooks({
    resolve(spec, ctx, next) {
      if (!ctx.parentURL?.startsWith(archive) || !spec.startsWith("./")) return next(spec, ctx);
      if (spec === "./book-status") return next(`${archive}book-status.ts`, ctx);
      if (spec === "./json") return { url: "data:text/javascript,export const {readJson,readText}=globalThis.vw176BookStore; export const listDir=async()=>[]; export const readJsonl=listDir;", shortCircuit: true };
      return next(pathToFileURL(path.join(app, "lib", `${spec.slice(2)}.ts`)).href, ctx);
    },
    load(url, ctx, next) {
      if (!url.startsWith(archive)) return next(url, ctx);
      const old = readFileSync(fileURLToPath(url), "utf8");
      const tail = url.endsWith("book-status.ts") ? "export { readFacts };" : "export { loadRuns };";
      return { format: "module-typescript", source: `${old}\n${tail}\n`, shortCircuit: true };
    },
  });
  try {
    const oldFacts = (await import(`${archive}book-status.ts`)).readFacts;
    const oldRuns = (await import(`${archive}book-detail.ts`)).loadRuns;
    const { readFacts } = await import("../lib/book-facts.ts");
    const { loadRunRows } = await import("../lib/book-status-details.ts");
    const { readBookRuns } = await import("../lib/book-runs.ts");
    const { parseUtcIso } = await import("../lib/pst.ts");
    const { buildBookStatusRow } = await snapshot();
    for (const [book, expectedGroup] of [["kodass200_full", "Completed"], ["hayashi_full", "Stopped"], ["100_practice_full", "Needs attention"]]) {
      const args = [root, book, null, new Map(), [], false, true];
      const old = await oldFacts(...args);
      const fresh = await readFacts(...args);
      const { criticCount, ...oldSharedFacts } = old.facts;
      assert.deepEqual(fresh, { facts: oldSharedFacts, hasStatusFile: old.hasStatusFile });
      const { runs } = await readBookRuns(root, book);
      const actual = buildBookStatusRow(fresh.facts, await loadRunRows(runs, readJson, readText), now);
      const expected = rules.buildRow(old.facts, now);
      assert.equal(actual.group, expectedGroup);
      assert.deepEqual(actual, {
        group: expected.group, label: expected.label, symbol: expected.symbol, progress: rules.progressText(expected),
        pagesDone: expected.pagesDone, pagesTotal: expected.pagesTotal, pageTime: expected.minutes === null ? "–" : `${expected.minutes} min`,
        lastError: expected.error ? { text: expected.error, file: expected.errorFile, epoch: parseUtcIso(old.facts.status?.last_error?.utc) } : null,
        runs: await oldRuns(root, book),
      });
      console.log(`      ${root}/book-store/${book}/status.json | ${old.facts.status?.state} | ${actual.group} | ${actual.runs.length} run rows | Mac-only critic count ${criticCount ?? "none"}`);
    }
  } finally {
    hooks.deregister();
    delete globalThis.vw176BookStore;
  }
}

async function testS2(check) {
  const { root, w } = await madeUpRoot("vw176-s2-");
  const a = "fixture_a", b = "fixture_b", orphan = "fixture_saved_only";
  const status = "book_status";
  const state = new Map([[status, [{ id: "retained", book: orphan }]]]);
  const writes = [];
  let missing = false, id = 0;
  const fields = { page_runs: ["started_utc", "status", "snapshot", "finished"], catalog_items: ["translated", "placement"], reader_pages: ["search_ja", "search_en"], own_translations: ["facts"] };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const [col, action, key] = url.pathname.split("/").slice(3);
    const reply = (code, body) => res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    if (action === "auth-with-password") return reply(200, { token: "fixture" });
    if (col === status && missing) return reply(404, {});
    if (action !== "records") return reply(200, { fields: (fields[col] ?? []).map((name) => ({ name })) });
    if (!state.has(col)) state.set(col, []);
    const rows = state.get(col);
    if (req.method === "GET") {
      const filter = url.searchParams.get("filter");
      const items = col === status && filter?.startsWith("book=") ? rows.filter((row) => row.book === JSON.parse(filter.slice(5))) : rows;
      return reply(200, { items, totalPages: 1 });
    }
    let content = "";
    for await (const chunk of req) content += chunk;
    const body = content ? JSON.parse(content) : {};
    writes.push({ col, method: req.method, body });
    if (req.method === "POST") { const row = { ...body, id: `${++id}` }; rows.push(row); return reply(200, row); }
    const index = rows.findIndex((row) => row.id === key);
    if (index < 0) return reply(404, {});
    if (req.method === "PATCH") return reply(200, Object.assign(rows[index], body));
    if (req.method === "DELETE") { rows.splice(index, 1); return reply(200, {}); }
    return reply(405, {});
  });
  const run = (...options) => new Promise((resolve, reject) => {
    writes.length = 0;
    const args = [path.join(app, "scripts/sync-runs.mjs"), "--url", "http://127.0.0.1:8092", "--superuser", ["fixture", "example.invalid"].join("@"), "--data", root, "--v1-dir", path.join(root, "v1"), ...options];
    const child = spawn(process.execPath, args, { cwd: app, timeout: 15000 });
    let out = "", err = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, out, err }));
    child.stdin.on("error", (e) => { if (e.code !== "EPIPE") reject(e); });
    child.stdin.end("fixture\n");
  });
  const ok = ({ code, err }) => assert.equal(code, 0, err);
  const change = (slug, pages) => w(`book-store/${slug}/status.json`, { state: "completed", pages_done: pages, pages_total: 3 });
  const saved = (slug) => state.get(status).find((row) => row.book === slug)?.snapshot_utc;
  const statusWrites = () => writes.filter((call) => call.col === status);
  try {
    await w("pilot-sample/book-slugs.json", { books: [a, b].map((slug) => ({ slug, pages: 3 })) });
    await w(`pilot-run/${a}_p001/fixture`, "");
    await change(a, 1);
    await change(b, 1);
    await new Promise((resolve, reject) => { server.once("error", reject); server.listen(8092, "127.0.0.1", resolve); });
    const dry = await run();
    await check("S2 dry run reports status without writes", () => {
      ok(dry);
      assert.match(dry.out, /book_status\n  to create: 2\n  to update: 0\n  same: 0\n  skipped: 0/);
      assert.deepEqual(writes, []);
    });
    const first = await run("--apply");
    await check("S2 creates one snapshot per book", () => {
      ok(first);
      assert.deepEqual(statusWrites().filter((r) => r.method === "POST").map((r) => r.body.book), [a, b]);
      assert.match(first.out, /book_status\n  created: 2/);
    });
    await check("S2 never deletes an old snapshot", () => {
      assert.ok(state.get(status).some((r) => r.book === orphan));
      assert.ok(!statusWrites().some((r) => r.method === "DELETE"));
    });
    const firstTime = saved(a);
    const repeat = await run("--apply");
    await check("S2 keeps the time of unchanged rows", () => {
      ok(repeat);
      assert.match(repeat.out, /book_status\n  created: 0\n  updated: 0\n  same: 2/);
      assert.deepEqual(statusWrites(), []);
      assert.equal(saved(a), firstTime);
    });
    await change(a, 2);
    const changed = await run("--apply");
    await check("S2 puts a new time on a changed row", () => {
      ok(changed);
      assert.match(changed.out, /book_status\n  created: 0\n  updated: 1\n  same: 1/);
      assert.deepEqual(statusWrites().map(({ method, body }) => [method, body.book, body.pages_done]), [["PATCH", a, 2]]);
      assert.ok(Date.parse(saved(a)) > Date.parse(firstTime));
    });
    const timeB = saved(b);
    await change(a, 3);
    await change(b, 2);
    const scoped = await run("--apply", "--book", a);
    await check("S2 book scope leaves the neighbor unchanged", () => {
      ok(scoped);
      assert.deepEqual(statusWrites().map(({ method, body }) => [method, body.book]), [["PATCH", a]]);
      assert.equal(saved(b), timeB);
    });
    missing = true;
    state.delete("catalog_items");
    const skipped = await run("--apply", "--book", a);
    await check("S2 missing status collection warns and continues", () => {
      ok(skipped);
      assert.match(skipped.err, /Warning: Could not read book_status\. Check migration 1793300024\. This sync skips those records\./);
      assert.match(skipped.out, /book_status\n  created: 0\n  updated: 0\n  same: 0\n  skipped: 1/);
      assert.deepEqual(statusWrites(), []);
      assert.ok(writes.some((call) => call.col === "catalog_items" && call.method === "POST"));
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
}

const checks = {
  "Real book rows match the archived Mac readers": realBooks,
  "Shared reads run in Node": () => assert.doesNotMatch(source(factsFile), /server-only|loadConfig/),
  "Missing and broken files use Mac labels": async () => {
    const { readFacts } = await import("../lib/book-facts.ts");
    const { buildBookStatusRow } = await snapshot();
    for (const [value, key] of [[undefined, "not-started"], ["{", "unreadable"]]) {
      const { root } = await fixture(value);
      const { facts } = await readFacts(root, slug, null, new Map(), [], false, true);
      const row = buildBookStatusRow(facts, [], now);
      assert.equal(row.label, rules.LABELS[key].text);
      assert.equal(row.group, rules.LABELS[key].group);
    }
  },
  "Snapshot uses the supplied time": async () => {
    const { readFacts } = await import("../lib/book-facts.ts");
    const { buildBookStatusRow } = await snapshot();
    const { root } = await fixture({ state: "running", heartbeat_utc: at.replace(".000", ""), pid: process.pid });
    const { facts } = await readFacts(root, slug, null, new Map(), [], false, true);
    facts.pidAlive = true;
    const actual = [now, now + 100000].map((clock) => buildBookStatusRow(facts, [], clock).label);
    const expected = [now, now + 100000].map((clock) => rules.buildRow(facts, clock).label);
    assert.notEqual(expected[0], expected[1]);
    assert.deepEqual(actual, expected);
  },
  "Live groups follow Mac order": async () => {
    const html = await live();
    const groups = [...html.matchAll(/data-admin-books-group="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(groups, rules.GROUPS.filter((name) => name !== "Waiting for a run"));
  },
  "Live list hides empty groups": async () => assert.doesNotMatch(await live([]), /data-admin-books-group="(Running|Needs attention)"/),
  "Live list shows the Mac count text": async () => assert.match(htmlText(await live()), /1 needs attention · 0 waiting for a run · 1 running · 1 stopped · 1 completed · 1 not started/),
  "Live list keeps a book without a snapshot": async () => assert.match(await live(), /href="\/admin\/books\/missing"/),
  "No snapshot belongs to Not started": async () => assert.match(await live(), /data-admin-books-group="Not started"[^]*href="\/admin\/books\/missing"[^]*Status not uploaded yet/),
  "Status failure keeps books and Reader counts": async () => {
    const html = await live(null);
    assert.match(html, /href="\/admin\/books\/running"/);
    assert.match(htmlText(html), /Not available[^]*Open runs: 0[^]*Pages readers see: 1/);
  },
  "Live snapshot time uses PST at the day edge": async () => assert.match(htmlText(await live()), /Status of 2026-12-13 19:15 PST/),
  "Live row shows its snapshot time": async () => assert.match(htmlText(await live()), /Status of \d{4}-\d\d-\d\d /),
  "Last error path has no link": async () => {
    const file = "pilot-run/example/error.json";
    const html = await live([stored("running", "Running", { last_error: { text: "Example error", file, epoch: now } })]);
    assert.match(htmlText(html), /Example error[^]*2026-12-13 19:15 PST[^]*pilot-run\/example\/error.json/);
    assert.doesNotMatch(html, /<a[^>]*>[^<]*error\.json/);
  },
  "Live details show the empty texts": async () => {
    const text = htmlText(await live());
    assert.ok(text.includes(NO_ERROR_TEXT));
    assert.ok(text.includes(NO_RUNS_TEXT));
  },
  "Book cards keep their order and links": async () => {
    const html = await cards(stored(slug, "Completed"), { total: 4, human: 2, checked: 2, agentOnly: 1 }, { open: 1, resolved: 2, newest: [], limit: false });
    assert.match(htmlText(html), /Book data status[^]*Open runs: 0[^]*Pages readers see: 4[^]*Human-translation data[^]*Pages readers see: 4[^]*Issues of this book[^]*Open: 1[^]*Resolved: 2/);
    assert.match(html, /href="\/admin\/versions"[^]*href="\/admin\/issues"/);
    assert.doesNotMatch(html, /<details/);
  },
  "Each card can show a failed read": async () => assert.equal((htmlText(await cards(null, null, null)).match(/Not available/g) ?? []).length, 3),
  "Book status card can show no snapshot": async () => assert.match(htmlText(await cards(undefined, null, null)), /Status not uploaded yet/),
  "Human counts match the Admin versions page": async () => {
    const { humanCountsOf } = await import("../lib/admin-book-card-rules.ts");
    const ids = [1, 2, 3, 4].map((n) => `${slug}/p00${n}`);
    assert.deepEqual(humanCountsOf(slug, 4, ids.map((pageId) => ({ pageId })), new Set([ids[1], ids[3]]), new Set([ids[2], ids[3]])), { total: 4, human: 2, checked: 2, agentOnly: 1 });
  },
  "Issues match exact book addresses and show the newest five open": async () => {
    const { issuesOfBook } = await import("../lib/admin-book-card-rules.ts");
    const issue = (pageUrl, day, state = "open") => ({ pageUrl, state, id: `issue-${day}`, created: `2026-12-0${day} 03:15:00.000Z`, comment: "a".repeat(128), userName: "Example sender" });
    const list = [issue("/read/part1", 1), issue("/translate/part1?x=1", 2), issue("/page/part1/p001", 3), issue("/read/part10", 9), issue("/admin/books/part1", 9), issue("/read/part1", 4, "resolved"), ...[5, 6, 7].map((d) => issue("/read/part1", d))];
    const result = issuesOfBook(slug, list, list.length);
    assert.deepEqual([result.open, result.resolved, result.newest.map((i) => i.id)], [6, 1, ["issue-7", "issue-6", "issue-5", "issue-3", "issue-2"]]);
    const text = htmlText(await cards(undefined, null, result));
    assert.ok(text.includes("a".repeat(120)) && !text.includes("a".repeat(121)));
    assert.match(text, /Example sender[^]*2026-12-06 19:15:00 PST/);
  },
  "Issue limit notice starts at 1000": async () => {
    const { issuesOfBook } = await import("../lib/admin-book-card-rules.ts");
    const note = /Counts use the first 1000 issues: open ones first, then the newest resolved\./;
    assert.match(htmlText(await cards(undefined, null, issuesOfBook(slug, [], 1000))), note);
    assert.doesNotMatch(htmlText(await cards(undefined, null, issuesOfBook(slug, [], 999))), note);
  },
  "Migration has the required fields and limits": () => {
    const js = source(migration);
    for (const name of ["book", "snapshot_utc", "group", "label", "symbol", "progress", "pages_done", "pages_total", "page_time", "last_error", "runs", "created", "updated"]) assert.ok(js.includes(`"${name}"`), name);
    assert.equal((js.match(/maxSize: 1048576/g) ?? []).length, 2);
    assert.match(js, /countRecords\([^)]*\) === 0/);
  },
  "Migration list and view are Admin only": () => assert.match(source(migration), /ADMIN_ONLY = '@request\.auth\.role = "admin"'[^]*listRule: ADMIN_ONLY,\s*viewRule: ADMIN_ONLY/),
  "Migration locks all write rules": () => assert.match(source(migration), /createRule: null,\s*updateRule: null,\s*deleteRule: null/),
  "API files did not change": () => {
    const hashes = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((x) => x.isFile()).map((x) => {
      const full = path.join(x.parentPath, x.name);
      return [path.relative(dir, full), createHash("sha256").update(readFileSync(full)).digest("hex")];
    }).sort();
    assert.deepEqual(hashes(path.join(app, "app/api")), hashes(path.join(base, "archive/app/api")).map(([file, hash]) => [file, file === "read/image-en/[slug]/[page]/route.ts" ? "58ece472d0fda9d9f607df8923f1a55d1e179f84b52605ff5d597691c2f80a0a" : hash]));
  },
};
const only = process.env.VW176_CHECK;
for (const [name, fn] of Object.entries(checks)) if (!only || only === name) await check(name, fn);
if (!only || only.startsWith("S2 ")) await testS2((name, fn) => !only || only === name ? check(name, fn) : undefined);
assert.ok(!only || Object.hasOwn(checks, only) || only.startsWith("S2 "));
done();
