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
const { GET } = await import("../app/api/admin/books/[slug]/route.ts");
const { default: AdminHome } = await import("../components/AdminHome.tsx");
const { ADMIN_ITEMS, adminMenuGroups, monitorMenuGroups } = await import("../lib/band-rules.ts");
const { GROUPS, summarize } = await import("../lib/book-status-rules.ts");
const render = async () => renderToStaticMarkup(await Page());
const req = new Request("https://viewer.example/api/admin/books/book_1");
const get = (slug) => GET(req, { params: Promise.resolve({ slug }) });
const { check, done } = checker();

await check("The page checks the Monitor before the account and data", async () => {
  reset();
  monitor(false);
  role = "admin";
  await assert.rejects(Page(), /^Error: notFound$/);
  assert.equal(calls.cookies + calls.monitor + calls.opens, 0);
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

await check("The Admin card is local and the old Admin cards stay", () => {
  const off = renderToStaticMarkup(h(AdminHome, { monitor: false }));
  const on = renderToStaticMarkup(h(AdminHome, { monitor: true }));
  assert.doesNotMatch(off, /href="\/admin\/books"/);
  assert.match(on, /<a\b(?=[^>]*href="\/admin\/books")(?=[^>]*data-admin-card="true")[^>]*>.*?Books for readers.*?Open a translated book to readers, or close it\./);
  assert.deepEqual(ADMIN_ITEMS.map(({ href, label }) => [href, label]), [
    ["/admin/readers", "Readers"], ["/admin/versions", "Human versions"], ["/admin/issues", "Visual issues"], ["/admin/links", "Links"],
  ]);
});

await check("The Admin menu item is local and not in the Monitor menu", () => {
  const booksItems = (groups) => groups.flatMap(({ items }) => items).filter(({ href }) => href === "/admin/books");
  assert.deepEqual(booksItems(adminMenuGroups(false)), []);
  assert.deepEqual(booksItems(adminMenuGroups(true)), [{ href: "/admin/books", label: "Books for readers" }]);
  assert.deepEqual(booksItems(monitorMenuGroups()), []);
});

await check("The page shows the two S2 commands with placeholders", async () => {
  const html = await render();
  assert.match(html, /<h2[^>]*>Show on a site<\/h2>/);
  assert.ok(html.includes("<code>node scripts/sync-runs.mjs --superuser EMAIL</code>"));
  assert.ok(html.includes("<code>node scripts/sync-runs.mjs --url https://pb-v2.kendotranslation.com --opens-from http://127.0.0.1:8090 --superuser EMAIL --opens-superuser EMAIL2</code>"));
  assert.ok(html.includes("Run S2 in the app folder. Make a dry run first, then add --apply."));
});

await testS2(check);
done();
