import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, installAppHooks } from "./vw-test-kit.mjs";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("../", import.meta.url));
const { check, done } = checker();
const ids = ["alpha_book/p001", "alpha_book/p012", "beta_book/p012", "untitled_book/p099"];
const rows = ids.map((pageId) => ({ pageId, runId: "example-run" }));
const titles = { alpha_book: "Made-up Book One", beta_book: "Made-up Book Two" };
const marks = { chosen: new Map([[ids[0], {}], [ids[2], {}]]), checked: new Set([ids[1], ids[2]]) };
const source = (rel) => readFileSync(app + rel, "utf8");
const rules = () => import("../lib/version-list-rules.ts");
const page = () => import("../app/admin/versions/page.tsx");
const panel = () => import("../components/AdminVersionPanel.tsx");
const list = () => import("../components/AdminVersionList.tsx");
const focus = ["focus-visible:outline-2", "focus-visible:outline-offset-2", "focus-visible:outline-accent"];
const opening = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map(([tag]) => tag);
const attributes = (tag) => new Set((tag.match(/\bclass="([^"]*)"/)?.[1] ?? "").split(/\s+/));
const has = (tag, ...names) => {
  assert.ok(tag, `Missing element for ${names.join(", ")}`);
  for (const name of names) assert.ok(attributes(tag).has(name), `Missing ${name} on ${tag}`);
};
const testState = { rows, marks, titles, query: "", states: [], index: 0, down: "" };
globalThis.vw171Fixture = testState;
globalThis.fetch = () => assert.fail("Unexpected fixture fetch");
installAppHooks(app, "/admin/versions");

// Stub only the page data and the client states that static markup cannot reach.
const stubs = {
  "@/lib/htv-session": 'export const requireAdmin = (path) => { if (path !== "/admin/versions") throw new Error("Wrong Admin path"); const s = globalThis.vw171Fixture; return s.down ? { down: s.down } : { user: { name: "Example Admin", role: "admin", approved: true } }; };',
  "@/lib/pb": 'export const readerAllPages = () => globalThis.vw171Fixture.rows; export const adminMarks = () => globalThis.vw171Fixture.marks;',
  "@/lib/htv-book-titles": 'export const bookTitlesOf = (_, ids) => Object.fromEntries(Object.entries(globalThis.vw171Fixture.titles).filter(([id]) => ids.includes(id)));',
  "@/components/ReaderBar": "export default function ReaderBar() { return null; }",
};
registerHooks({
  resolve(specifier, context, next) {
    const data = (s) => ({ url: `data:text/javascript,${encodeURIComponent(s)}`, shortCircuit: true });
    if (Object.hasOwn(stubs, specifier)) return data(stubs[specifier]);
    if (specifier === "react" && context.parentURL?.endsWith("/AdminVersionList.tsx")) {
      return data("export const useState = () => [globalThis.vw171Fixture.query, () => {}];");
    }
    if (specifier === "react" && context.parentURL?.endsWith("/AdminVersionPanel.tsx")) {
      return data("export const useState = (initial) => { const s = globalThis.vw171Fixture; const i = s.index++; return [s.states[i] ?? initial, (value) => s.writes?.push([i, value])]; }; export const useEffect = () => {};");
    }
    if (specifier === "next/navigation" && context.parentURL?.endsWith("/AdminVersionPanel.tsx")) {
      return data("export const useRouter = () => ({ refresh: () => { globalThis.vw171Fixture.refreshes++; } });");
    }
    return next(specifier, context);
  },
});

const renderPage = async ({ pageId, pages = rows, down = "" } = {}) => {
  const { default: Page } = await page();
  Object.assign(testState, { rows: pages, down, query: "", states: [], index: 0 });
  return renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ page: pageId }) }));
};
const renderList = async (query) => {
  const { default: List } = await list();
  const { groupVersionPages } = await rules();
  testState.query = query;
  return renderToStaticMarkup(createElement(List, { groups: groupVersionPages(rows, titles, marks), selected: ids[1] }));
};
const versions = [
  { userId: "person-one", userName: "First Person", version: 2, created: "2026-12-12T12:00:00Z", rows: 3, written: 2, agreed: 1 },
  { userId: "person-two", userName: "Second Person", version: 1, created: "2026-12-12T12:30:00Z", rows: 1, written: 1, agreed: 0 },
];
const loaded = { versions, chosen: { userId: "person-one", version: 2 }, check: null };
const preview = { who: "First Person, version 2", rows: [{ key: "row-1", shortKey: "r1", ja: "原文", human: "Human text", agent: "Agent text", kind: "own", facts: [{ kind: "name", ja: "原文" }] }] };
const renderPanel = async (states = []) => {
  const { default: Panel } = await panel();
  Object.assign(testState, { states, index: 0 });
  return renderToStaticMarkup(createElement(Panel, { pageId: ids[1], bookTitle: titles.alpha_book }));
};

const findControl = (node, attribute) => {
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = findControl(child, attribute);
      if (match) return match;
    }
    return undefined;
  }
  if (!node?.props) return undefined;
  if (node.type === "button" && Object.hasOwn(node.props, attribute)) return node.props;
  return findControl(node.props.children, attribute);
};

const runControl = async (attribute, { ok = true, info = loaded, json = {} } = {}) => {
  const { default: Panel } = await panel();
  Object.assign(testState, { states: [info], index: 0, writes: [], refreshes: 0 });
  const requests = [];
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    requests.push([url, init?.method ?? "GET", init?.body ? JSON.parse(init.body) : undefined]);
    return { ok, json: async () => json };
  };
  try {
    const props = findControl(Panel({ pageId: ids[1], bookTitle: titles.alpha_book }), attribute);
    assert.equal(typeof props?.onClick, "function", attribute);
    props.onClick();
    await new Promise(setImmediate);
    return { requests, writes: testState.writes, refreshes: testState.refreshes };
  } finally {
    globalThis.fetch = oldFetch;
    delete testState.writes;
  }
};

const postControls = [
  ["data-choose", "versions", { action: "choose", pageId: ids[1], userId: "person-two", version: 1 }, loaded],
  ["data-clear", "versions", { action: "clear", pageId: ids[1] }, loaded],
  ["data-check-set", "checks", { action: "set", pageId: ids[1], note: "" }, loaded],
  ["data-check-clear", "checks", { action: "clear", pageId: ids[1] }, { ...loaded, check: { date: "2026-12-12", note: "" } }],
];

await check("Groups show book names and page counts in page ID order", async () => {
  const { groupVersionPages } = await rules();
  const groups = groupVersionPages(rows, titles, marks);
  assert.deepEqual(groups.map((g) => [g.bookId, g.title, g.pages.map((p) => p.pageId)]), [
    ["alpha_book", "Made-up Book One", ids.slice(0, 2)],
    ["beta_book", "Made-up Book Two", [ids[2]]],
    ["untitled_book", "untitled_book", [ids[3]]],
  ]);
  const html = await renderPage();
  assert.deepEqual([...html.matchAll(/<h2\b[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]), ["Made-up Book One (2 pages)", "Made-up Book Two (1 page)", "untitled_book (1 page)"]);
  assert.doesNotMatch(html, /<details\b/);
});

await check("Rows show the three exact status labels", async () => {
  const html = await renderPage();
  const labels = [...html.matchAll(/<a\b[^>]*href="\/admin\/versions\?page=[^"]*"[^>]*>[\s\S]*?<\/a>/g)]
    .map(([link]) => [...link.matchAll(/>(Human shown|Checked|Agent text only)</g)].map((m) => m[1]));
  assert.deepEqual(labels, [["Human shown"], ["Checked"], ["Human shown", "Checked"], ["Agent text only"]]);
});

await check("Page intro and summary use the list data", async () => {
  const html = await renderPage();
  assert.match(html, /<h1\b[^>]*>Human versions and page checks<\/h1>/);
  assert.match(html, /Choose a page to read its saved human versions, show one to readers, or mark the page as checked by a person\./);
  assert.match(html, /4 pages in 3 books\. 2 with a human version shown\. 2 checked by a person\./);
  assert.match(await renderPage({ pages: rows.slice(0, 1) }), /1 page in 1 book\. 1 with a human version shown\. 0 checked by a person\./);
});

await check("Search matches a book title or ID without case", async () => {
  const html = await renderList("bOoK oNe");
  assert.match(html, /<label\b[^>]*>Find a book or a page number<\/label>/);
  assert.match(html, /Made-up Book One/);
  assert.doesNotMatch(html, /Made-up Book Two|untitled_book/);
  assert.match(await renderList("UNTITLED_BOOK"), /untitled_book%2Fp099/);
});

await check("Search accepts 12 and p012", async () => {
  for (const query of ["12", "p012"]) {
    const html = await renderList(query);
    assert.match(html, /alpha_book%2Fp012/);
    assert.match(html, /beta_book%2Fp012/);
    assert.doesNotMatch(html, /alpha_book%2Fp001|untitled_book%2Fp099/);
  }
});

await check("Search hides groups without a match", async () => {
  const oneGroup = await renderList("99");
  assert.match(oneGroup, /untitled_book \(1 page\)/);
  assert.doesNotMatch(oneGroup, /Made-up Book One|Made-up Book Two/);
  const none = await renderList("not a match");
  assert.match(none, /No page matches\./);
  assert.equal(opening(none, "h2").length, 0);
});

await check("First markup keeps all page links and the selected link", async () => {
  const html = await renderPage({ pageId: ids[1] });
  const links = opening(html, "a").filter((tag) => tag.includes('href="/admin/versions?page='));
  assert.equal(links.length, ids.length);
  for (const [i, id] of ids.entries()) {
    assert.ok(links[i].includes(`href="/admin/versions?page=${encodeURIComponent(id)}"`));
    assert.equal(links[i].includes('aria-current="page"'), i === 1);
    assert.match(html, new RegExp(`title="Page ID ${id}"[^>]*data-version-page-name`));
  }
  assert.match(html, /<nav\b[^>]*data-version-pages/);
  assert.match(html, /data-version-page-name[^>]*>Page 12<\/span>/);
});

await check("Empty state names S2 and has no search or groups", async () => {
  const html = await renderPage({ pages: [] });
  assert.match(html, /No page has reader text yet\. A page appears here after S2 copies an open run\./);
  assert.doesNotMatch(html, /<input\b|<h2\b|Choose a page in the list\./);
});

await check("Panel keeps all three numbered sections in order", async () => {
  const html = await renderPanel();
  assert.deepEqual([...html.matchAll(/<section\b[^>]*>\s*<h3\b[^>]*>([^<]*)<\/h3>/g)].map((m) => m[1]), ["1. Page check", "2. Saved human versions", "3. Preview"]);
  assert.match(html, /Press Preview on a version to read it here\./);
  assert.match(html, /<h2 class="section-band mb-2 text-lg font-semibold" title="Page ID alpha_book\/p012" data-version-heading[^>]*>Made-up Book One · page 12<\/h2>/);
  assert.match(html, /Loading…/);
});

await check("Panel keeps check, version and preview attributes", async () => {
  const set = await renderPanel([loaded, "", false, preview]);
  const clear = await renderPanel([{ ...loaded, check: { date: "2026-12-12", note: "Read." } }, "Example error."]);
  const empty = await renderPanel([{ versions: [], chosen: null, check: null }]);
  for (const key of ["version-panel", "version-heading", "check-box", "check-state", "check-set", "version", "chosen-tag", "preview", "choose", "clear", "preview-box", "preview-row", "preview-fact"]) {
    assert.match(set, new RegExp(`data-${key}(?:=|>)`));
  }
  assert.match(set, /<h4\b[^>]*>Preview: First Person, version 2<\/h4>/);
  assert.match(clear, /data-check-clear(?:=|>)/);
  assert.match(clear, /role="alert"[^>]*>Example error\.<\/p>/);
  assert.match(empty, /data-no-versions(?:=|>)/);
});

await check("Each successful POST refreshes once and reloads the panel", async () => {
  for (const [attribute, route, body, info] of postControls) {
    const { requests, writes, refreshes } = await runControl(attribute, { info });
    assert.deepEqual(requests, [[`/api/admin/${route}`, "POST", body]], attribute);
    assert.equal(refreshes, 1, attribute);
    const ticks = writes.filter(([index]) => index === 5);
    assert.equal(ticks.length, 1, attribute);
    assert.equal(ticks[0][1](0), 1, attribute);
  }
  assert.match(source("components/AdminVersionPanel.tsx"), /\}, \[pageId, tick\]\);/);
});

await check("A failed POST does not refresh", async () => {
  for (const [attribute, route, body, info] of postControls) {
    const { requests, writes, refreshes } = await runControl(attribute, { info, ok: false, json: { error: "Example error." } });
    assert.deepEqual(requests, [[`/api/admin/${route}`, "POST", body]], attribute);
    assert.equal(refreshes, 0, attribute);
    assert.ok(writes.some(([index, value]) => index === 1 && value === "Example error."), attribute);
    assert.ok(writes.every(([index]) => index !== 5), attribute);
  }
});

await check("Preview does not refresh", async () => {
  const { requests, writes, refreshes } = await runControl("data-preview", { json: { rows: preview.rows } });
  assert.deepEqual(requests, [[`/api/admin/versions?pageId=${encodeURIComponent(ids[1])}&userId=person-one&version=2`, "GET", undefined]]);
  assert.equal(refreshes, 0);
  assert.deepEqual(writes, [[3, preview]]);
});

await check("Every new control has a focus ring and the buttons have two styles", async () => {
  const pageHtml = await renderPage({ pageId: ids[0] });
  const panelHtml = await renderPanel([loaded]);
  const checkedHtml = await renderPanel([{ ...loaded, check: { date: "2026-12-12", note: "" } }]);
  const controls = opening(pageHtml + panelHtml + checkedHtml, "(?:a|input|button)");
  assert.equal(controls.length, 17);
  for (const tag of controls) {
    has(tag, ...focus);
    if (tag.startsWith("<button")) {
      has(tag, "max-md:min-h-11");
      if (/data-(check-set|choose)=/.test(tag)) has(tag, "bg-accent", "font-semibold", "text-white");
      else {
        has(tag, "border", "border-line");
        assert.equal(attributes(tag).has("bg-accent"), false);
      }
    } else if (tag.startsWith("<a")) has(tag, "max-md:min-h-11");
  }
  for (const tag of opening(panelHtml, "li").filter((tag) => tag.includes("data-version="))) has(tag, "flex-col");
});

await check("Phone shows the selected panel first and links back to the list", async () => {
  const html = await renderPage({ pageId: ids[0] });
  assert.match(html, /<div\b[^>]*class="[^"]*\bmax-md:order-first\b[^"]*"[^>]*>\s*<a\b/);
  has(opening(html, "a").find((tag) => tag.includes('href="#version-pages"')), "md:hidden");
  assert.match(html, />Choose another page<\/a>/);
  has(opening(html, "nav").find((tag) => tag.includes('id="version-pages"')), "md:w-80");
  has(opening(html, "h2").find((tag) => tag.includes("wrap-anywhere")), "wrap-anywhere");
});

await check("Admin down state and unknown page stay safe", async () => {
  assert.match(await renderPage({ down: "Example data unavailable." }), /role="alert"[^>]*>Example data unavailable\./);
  const html = await renderPage({ pageId: "missing_book/p999" });
  assert.match(html, /Choose a page in the list\./);
  assert.doesNotMatch(html, /data-version-panel=|aria-current="page"/);
});

await check("Admin API route hashes match the baseline", () => {
  const baseline = {
    versions: "fb1b777b87d1f71311349c6f13555098395c10556c2a408fe570494aae11b4d2",
    checks: "b666e67d2d77ed0546ca078eb2b0a4265452ef5afa8f8045595d4e2f3fa98878",
  };
  for (const [route, sha] of Object.entries(baseline)) {
    assert.equal(createHash("sha256").update(readFileSync(`${app}app/api/admin/${route}/route.ts`)).digest("hex"), sha, route);
  }
});

await check("Unit paths have no email or credential literals", () => {
  for (const file of ["app/admin/versions/page.tsx", "components/AdminVersionPanel.tsx", "components/AdminVersionList.tsx", "lib/version-list-rules.ts", "scripts/vw111-test.mjs", "scripts/vw171-test.mjs", "scripts/vw171-mutants.mjs"]) {
    if (!existsSync(app + file)) continue;
    const text = source(file);
    const email = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi;
    const addresses = text.match(email) ?? [];
    assert.ok(addresses.every((address) => address.endsWith(".test")), `Unexpected account in ${file}`);
    assert.ok(!/-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-ant-|sk-proj-|ghp_|github_pat_)[\w-]{12,}|\beyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}/.test(text), `Credential pattern in ${file}`);
  }
});

done();
