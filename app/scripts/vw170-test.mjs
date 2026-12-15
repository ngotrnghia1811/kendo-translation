// VW170 (Q-A 5:7.3): check the Admin page and its route without a server.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, htmlText, installAppHooks } from "./vw-test-kit.mjs";
import { testS2 } from "./vw170-s2-test.mjs";

const app = fileURLToPath(new URL("../", import.meta.url));
assert.ok(process.env.TMPDIR, "Set TMPDIR to the unit folder");
process.env.VIEWER_CONFIG = path.join(process.env.TMPDIR, "vw170-no-config.json");
process.env.VIEWER_RUN_SOURCE = "pocketbase";
process.env.VIEWER_POCKETBASE_URL = "http://127.0.0.1:8092";
const monitor = (on) => { process.env.VIEWER_MONITOR = on ? "on" : "off"; };
installAppHooks(app, "/admin/books");

const groups = ["Needs attention", "Waiting for a run", "Running", "Stopped", "Completed", "Not started"];
const rows = groups.map((group, index) => ({
  slug: `book_${index}`, title: index === 0 ? "" : `Book title ${index}`, group, errorCount: 0,
  label: ["Failed", "Run mark", "Running", "Stopped", "Completed", "Not started"][index],
  symbol: "*", key: ["failure", "mark-waiting", "running", "stopped", "completed", "not-started"][index],
  pagesDone: index, pagesTotal: 9, minutes: 7,
}));
const lastError = { text: "A test error", epoch: null, file: null };
const calls = { cookies: 0, monitor: 0, opens: 0, detail: 0, filters: [] };
let role = null;
let view;
const liveCalls = [];
const liveFaults = new Map();
let liveEmpty = false;
const reset = () => Object.assign(calls, { cookies: 0, monitor: 0, opens: 0, detail: 0, filters: [] });
const name = Symbol.for("vw170.test");
const fixtureCookie = `x.${Buffer.from(JSON.stringify({ id: "fixture" })).toString("base64url")}.x`;
globalThis[name] = {
  cookies() {
    calls.cookies++;
    return { get: (key) => key === "htv_token" && role ? { value: fixtureCookie } : key === "htv_view_as" && view ? { value: view } : undefined };
  },
  loadMonitor() {
    calls.monitor++;
    return { ok: true, rows: [...rows].reverse() };
  },
  loadBookDetailCached(slug) {
    calls.detail++;
    const row = rows.find((item) => item.slug === slug);
    return row ? { row, lastError: slug === "book_1" ? lastError : null, runs: [], flags: ["Do not send"] } : null;
  },
};
const stubs = new Map([
  [pathToFileURL(path.join(app, "lib/book-status.ts")).href, "loadMonitor"],
  [pathToFileURL(path.join(app, "lib/book-detail-cache.ts")).href, "loadBookDetailCached"],
]);
const stub = (key) => ({ url: `data:text/javascript,export const ${key} = globalThis[Symbol.for('vw170.test')].${key}`, shortCircuit: true });
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/headers") return { url: "data:text/javascript,export const cookies = globalThis[Symbol.for('vw170.test')].cookies; export const headers = () => new Headers()", shortCircuit: true };
    if (stubs.has(specifier)) return stub(stubs.get(specifier));
    const result = next(specifier, context);
    return stubs.has(result.url) ? stub(stubs.get(result.url)) : result;
  },
});

globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  assert.equal(url.origin, "http://127.0.0.1:8092");
  if (url.pathname.endsWith("/users/records/fixture")) {
    assert.equal(init.method, "GET");
    return Response.json({ id: "fixture", role, approved: true });
  }
  if (process.env.VIEWER_MONITOR === "off") {
    const collection = url.pathname.split("/")[3];
    const fields = url.searchParams.get("fields");
    const page = Number(url.searchParams.get("page"));
    liveCalls.push([collection, fields, page]);
    assert.equal(init.method, "GET");
    assert.equal(init.headers.Authorization, fixtureCookie);
    if (liveFaults.get(collection) === "network") throw new Error("Fixture unavailable");
    if (liveFaults.get(collection) === "malformed") return Response.json({});
    if (liveFaults.has(collection)) return Response.json({}, { status: liveFaults.get(collection) });
    const liveRows = {
      users: [{ totalItems: 0 }],
      catalog_items: [[{ item_id: "fixture_book", kind: "book", title_en: "Fixture book", pages: 10 }, { item_id: "web_slug", kind: "web-article", pages: 8 }],
        [{ item_id: "zero_book", kind: "book", pages: 5 }]],
      reader_opens: [[{ book: "fixture_book", source: "book-store", run_id: "r1" }], [{ book: "fixture_book", source: "pilot-run", run_id: "r1" }]],
      reader_pages: [[{ page_id: "fixture_book/p001", item_id: "fixture_book", n: 1, run_id: "r1" },
        { page_id: "fixture_book/p003", item_id: "fixture_book", n: 3, run_id: "web-ja" }],
      [{ page_id: "fixture_book/p0001", item_id: "fixture_book", n: 1, run_id: "r2" },
        { page_id: "fixture_book/p002", item_id: "fixture_book", n: 2, run_id: "web-ja" }]],
      reader_versions: [[{ page_id: "fixture_book/p002" }, { page_id: "fixture_book/p099" }]],
    };
    assert.ok(Object.hasOwn(liveRows, collection));
    if (collection === "users") return Response.json(liveRows.users[0]);
    const pages = liveEmpty ? [] : liveRows[collection];
    return Response.json({ items: pages[page - 1] ?? [], totalPages: pages.length });
  }
  assert.equal(url.pathname, "/api/collections/reader_opens/records");
  assert.equal(init.method, "GET");
  const filter = url.searchParams.get("filter");
  calls.opens++;
  calls.filters.push(filter);
  const items = [
    { source: "book-store", book: "book_1", run_id: "r1" },
    { source: "book-store", book: "book_2", run_id: "r2" },
    { source: "book-store", book: "book_2", run_id: "r3" },
    { source: "pilot-run", book: "book_0", run_id: "r4" },
  ].filter((item) => filter?.includes(`source="${item.source}"`) && (!filter.includes("book=") || filter.includes(`book="${item.book}"`)));
  return Response.json({ items, totalPages: 1 });
};

const { default: Page } = await import("../app/admin/books/page.tsx");
const { default: AdminPage } = await import("../app/admin/page.tsx");
const { GET } = await import("../app/api/admin/books/[slug]/route.ts");
const { default: AdminHome } = await import("../components/AdminHome.tsx");
const { ADMIN_ITEMS, adminMenuGroups, monitorMenuGroups } = await import("../lib/band-rules.ts");
const { GROUPS, summarize } = await import("../lib/book-status-rules.ts");
const render = async () => renderToStaticMarkup(await Page());
const req = new Request("https://viewer.example/api/admin/books/book_1");
const get = (slug) => GET(req, { params: Promise.resolve({ slug }) });
const { check, done } = checker();

await check("The live page checks the Admin session before any book data", async () => {
  reset();
  monitor(false);
  liveCalls.length = 0;
  role = null;
  await assert.rejects(Page(), /redirect \/sign-in\?next=%2Fadmin%2Fbooks/);
  for (role of ["reader", "translator"]) await assert.rejects(Page(), /redirect \/read$/);
  role = "admin";
  view = "reader";
  try { await assert.rejects(Page(), /redirect \/read$/); } finally { view = undefined; }
  assert.equal(calls.monitor + calls.opens + liveCalls.length, 0);
});

const liveRow = (html, slug) => htmlText([...html.matchAll(/<details\b[^>]*\bdata-admin-book="([^"]+)"[^>]*>\s*<summary\b[^>]*>([\s\S]*?)<\/summary>/g)].find(([, book]) => book === slug)?.[2] ?? "").trim();
const liveWithStatusUnavailable = async () => {
  liveFaults.set("book_status", 503);
  try { return await render(); } finally { liveFaults.delete("book_status"); }
};
await check("Live books use paginated Admin reads and count present opens and distinct visible translated pages", async () => {
  role = "admin";
  monitor(false);
  reset();
  liveCalls.length = 0;
  const html = await liveWithStatusUnavailable();
  assert.equal(liveRow(html, "fixture_book"), "Fixture book Not available Open runs: 2 Pages readers see: 2");
  assert.equal(liveRow(html, "zero_book"), "zero_book Not available Open runs: 0 Pages readers see: 0");
  assert.deepEqual([...html.matchAll(/<details\b[^>]*\bdata-admin-book="([^"]+)"/g)].map(([, book]) => book).sort(), ["fixture_book", "zero_book"]);
  assert.match(htmlText(html), /Open and Close stay on this Mac/);
  assert.match(htmlText(html), /S2 does not copy open records from this Mac/);
  assert.match(htmlText(html), /The Open runs column counts only records on the live site/);
  assert.doesNotMatch(html, /<(?:button|form)\b|--apply|web_slug|Upload to the live site/);
  assert.equal(calls.monitor + calls.detail + calls.opens, 0);
  assert.deepEqual(liveCalls.sort(), [
    ...[1, 2].map((p) => ["catalog_items", "item_id,kind,title_en,title_ja", p]),
    ...[1, 2].map((p) => ["reader_opens", "book", p]),
    ...[1, 2].map((p) => ["reader_pages", "item_id,page_id,n,run_id", p]),
    ["reader_versions", "page_id", 1],
    ["book_status", "book,snapshot_utc,group,label,symbol,progress,pages_done,pages_total,page_time,last_error,runs", 1],
  ].sort());
});

await check("Live books distinguish zero, missing catalog, denied opens, and unavailable pages", async () => {
  role = "admin";
  monitor(false);
  liveEmpty = true;
  try { assert.match(htmlText(await liveWithStatusUnavailable()), /No books on the live site/); } finally { liveEmpty = false; }
  liveFaults.set("reader_opens", 403);
  try { assert.equal(liveRow(await liveWithStatusUnavailable(), "fixture_book"), "Fixture book Not available Open runs: Not available Pages readers see: 2"); } finally { liveFaults.clear(); }
  liveFaults.set("reader_pages", "network");
  try { assert.equal(liveRow(await liveWithStatusUnavailable(), "fixture_book"), "Fixture book Not available Open runs: 2 Pages readers see: Not available"); } finally { liveFaults.clear(); }
  liveFaults.set("reader_versions", "malformed");
  try { assert.equal(liveRow(await liveWithStatusUnavailable(), "fixture_book"), "Fixture book Not available Open runs: 2 Pages readers see: Not available"); } finally { liveFaults.clear(); }
  liveFaults.set("catalog_items", 503);
  try {
    liveCalls.length = 0;
    const html = await liveWithStatusUnavailable();
    assert.match(htmlText(html), /Could not read the live books/);
    assert.doesNotMatch(html, /Fixture book|zero_book|No books on the live site/);
    assert.deepEqual(liveCalls.map(([c]) => c), ["catalog_items"]);
  } finally { liveFaults.clear(); }
});

await check("The Monitor book detail has two exact commands and the Mac Admin list does not", async () => {
  const { default: Commands } = await import("../components/BookUploadCommands.tsx");
  const slug = "kodass200_full";
  const html = renderToStaticMarkup(h(Commands, { slug }));
  const command = `node scripts/sync-runs.mjs --url https://pb-v2.kendotranslation.com --opens-from http://127.0.0.1:8090 --superuser EMAIL --opens-superuser EMAIL2 --book ${slug}`;
  const commands = [...html.matchAll(/<pre[^>]*><code>(.*?)<\/code><\/pre>/g)].map((m) => m[1]);
  assert.deepEqual(commands, [command, `${command} --apply`]);
  assert.match(htmlText(html), /Upload to the live site/);
  assert.match(htmlText(html), /Read the dry run first.*writes to the live site/);
  assert.ok(html.includes("/Users/nghiango-mbp/git_repo/git_upload/reimplementation-folder/kendo-translation-viewer/app"));
  assert.doesNotMatch(html, /<(?:button|form|input|a)\b/);
  for (const bad of ["", "plain..book", "../other", "bad;other", "$(other)", "bad name"]) assert.equal(renderToStaticMarkup(h(Commands, { slug: bad })), "");
  const src = (file) => readFileSync(path.join(app, file), "utf8");
  assert.match(src("components/BookDetailView.tsx"), /<BookUploadCommands slug=\{slug\} \/>/);
  assert.match(src("app/monitor/[slug]/page.tsx"), /await requireMonitor\(\)/);
  assert.doesNotMatch(src("components/BookRunsTable.tsx"), /BookUploadCommands|Upload to the live site/);
  role = "admin";
  monitor(true);
  assert.doesNotMatch(await render(), /Upload to the live site/);
});

await check("The page sends visitors to sign in and other roles to Reader", async () => {
  reset();
  monitor(true);
  role = null;
  await assert.rejects(Page(), /redirect \/sign-in\?next=%2Fadmin%2Fbooks/);
  for (role of ["reader", "translator"]) await assert.rejects(Page(), /redirect \/read$/);
  role = "admin";
  view = "reader";
  await assert.rejects(Page(), /redirect \/read$/);
  view = undefined;
  assert.equal(calls.monitor + calls.opens, 0);
});

await check("The page shows the Monitor groups and each book once", async () => {
  monitor(true);
  role = "admin";
  const html = await render();
  const text = htmlText(html);
  assert.match(text, /Books for readers/);
  assert.ok(text.includes(summarize(rows).text));
  assert.deepEqual([...html.matchAll(/data-admin-books-group="([^"]+)"/g)].map(([, group]) => group), GROUPS);
  assert.deepEqual([...html.matchAll(/data-admin-book="([^"]+)"/g)].map(([, slug]) => slug), rows.map(({ slug }) => slug));
  assert.match(text, /book_0/);
  assert.match(text, /Book title 2/);
  for (const row of rows) {
    assert.ok(text.includes(row.label));
    assert.ok(text.includes(`${row.pagesDone} of ${row.pagesTotal} pages translated`));
  }
});

await check("The page keeps the empty groups of the Monitor", async () => {
  monitor(true);
  role = "admin";
  const saved = rows.splice(0);
  try {
    const html = await render();
    assert.deepEqual([...html.matchAll(/data-admin-books-group="([^"]+)"/g)].map(([, group]) => group), ["Needs attention", "Running", "Not started"]);
  } finally {
    rows.push(...saved);
  }
});

await check("The book counts use one list of book-store opens", async () => {
  reset();
  const html = await render();
  assert.deepEqual(calls.filters, ['source="book-store"']);
  assert.equal(calls.opens, 1);
  const counts = [...html.matchAll(/data-admin-book="([^"]+)".*?data-admin-book-opens="true"[^>]*>([^<]+)/g)];
  assert.deepEqual(counts.slice(0, 3).map(([, slug, label]) => [slug, label]), [["book_0", "None open"], ["book_1", "1 run open"], ["book_2", "2 runs open"]]);
});

await check("The details load only after the row opens", async () => {
  reset();
  const html = await render();
  assert.equal(calls.detail, 0);
  assert.doesNotMatch(html, /<details[^>]*\bopen=""|data-book-runs|Open the full Details page/);
  const source = readFileSync(path.join(app, "components/AdminBooksRow.tsx"), "utf8");
  assert.match(source, /if \(!event\.currentTarget\.open \|\| requested\.current\) return;/);
  assert.match(source, /<details[^>]*onToggle=\{load\}/);
  assert.match(source, /fetch\(`\/api\/admin\/books\//);
  assert.match(source, /<BookRunsTable slug=\{slug\} runs=\{detail\.runs\} title=\{title\}/);
  assert.match(source, /NO_RUNS_TEXT/);
});

await check("The summary has the phone height and focus ring", async () => {
  const html = await render();
  const tags = html.match(/<summary[^>]+>/g);
  assert.equal(tags?.length, rows.length);
  for (const tag of tags) assert.match(tag, /min-h-11 .*focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent/);
});

await check("The route checks the Monitor before the account and details", async () => {
  reset();
  monitor(false);
  role = "admin";
  assert.equal((await get("book_1")).status, 404);
  assert.equal(calls.cookies + calls.detail, 0);
});

await check("The route refuses visitors and other roles", async () => {
  reset();
  monitor(true);
  role = null;
  assert.equal((await get("book_1")).status, 401);
  for (role of ["reader", "translator"]) assert.equal((await get("book_1")).status, 403);
  role = "admin";
  view = "reader";
  assert.equal((await get("book_1")).status, 403);
  view = undefined;
  assert.equal(calls.detail, 0);
});

await check("The route rejects a bad name and returns not found for an unknown book", async () => {
  reset();
  assert.equal((await get("../bad")).status, 400);
  assert.equal(calls.detail, 0);
  assert.equal((await get("unknown_book")).status, 404);
  assert.equal(calls.detail, 1);
});

await check("The route returns only the facts and runs in the unfold", async () => {
  reset();
  const response = await get("book_1");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), { pagesDone: "1 of 9 pages", pageTime: "7 min", lastError, runs: [] });
  assert.equal(calls.detail, 1);
});

await check("The Admin page shows one Books card in each mode and keeps the old Admin cards", async () => {
  const off = renderToStaticMarkup(h(AdminHome, { monitor: false }));
  const on = renderToStaticMarkup(h(AdminHome, { monitor: true }));
  assert.doesNotMatch(off, /href="\/admin\/books"/);
  assert.match(on, /<a\b(?=[^>]*href="\/admin\/books")(?=[^>]*data-admin-card="true")[^>]*>.*?Books for readers.*?Open a translated book to readers, or close it\./);
  role = "admin";
  for (const local of [false, true]) {
    monitor(local);
    const page = renderToStaticMarkup(await AdminPage());
    assert.equal([...page.matchAll(/href="\/admin\/books"/g)].length, 1);
    if (!local) assert.match(htmlText(page), /See which pages readers can see on the live site/);
  }
  assert.deepEqual(ADMIN_ITEMS.map(({ href, label }) => [href, label]), [
    ["/admin/readers", "Readers"], ["/admin/versions", "Human versions"], ["/admin/issues", "Visual issues"], ["/admin/links", "Links"],
  ]);
});

await check("The Admin menu has one Books item in each mode and the Monitor menu has none", () => {
  const booksItems = (groups) => groups.flatMap(({ items }) => items).filter(({ href }) => href === "/admin/books");
  assert.deepEqual(booksItems(adminMenuGroups(false)), [{ href: "/admin/books", label: "Books for readers" }]);
  assert.deepEqual(booksItems(adminMenuGroups(true)), [{ href: "/admin/books", label: "Books for readers" }]);
  assert.deepEqual(booksItems(monitorMenuGroups()), []);
});

await check("The page shows the two S2 commands with placeholders", async () => {
  monitor(true);
  role = "admin";
  const html = await render();
  assert.match(html, /<h2[^>]*>Show on a site<\/h2>/);
  assert.ok(html.includes("<code>node scripts/sync-runs.mjs --superuser EMAIL</code>"));
  assert.ok(html.includes("<code>node scripts/sync-runs.mjs --url https://pb-v2.kendotranslation.com --opens-from http://127.0.0.1:8090 --superuser EMAIL --opens-superuser EMAIL2</code>"));
  assert.ok(html.includes("Run S2 in the app folder. Make a dry run first, then add --apply."));
});

await testS2(check);
done();
