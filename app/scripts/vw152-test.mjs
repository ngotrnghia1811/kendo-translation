import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, htmlText, installAppHooks, madeUpRoot } from "./vw-test-kit.mjs";

const file = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
installAppHooks(fileURLToPath(new URL("../", import.meta.url)), "/read");
const headerStub = `export const cookies = async () => ({ get: name => globalThis.vw152Cookies[name] ? { value: globalThis.vw152Cookies[name] } : undefined }); export const headers = async () => new Headers();`;
registerHooks({ resolve(specifier, context, next) {
  if (specifier === "next/headers") return { url: `data:text/javascript,${encodeURIComponent(headerStub)}`, shortCircuit: true };
  return next(specifier, context);
} });
const { check, done } = checker();
const { BOOK_SORT, isBookSort, canUseBookPreferences, changeBookPreferences, orderBooks } = await import("../lib/reader-pins.ts");
const { buildFolds, lazyMonths } = await import("../lib/reader-folds.ts");
const { default: ReaderList } = await import("../components/ReaderList.tsx");
const { loadBookPreferences } = await import("../lib/reader-pins-pb.ts");
const { PUT } = await import("../app/api/read/book-preferences/route.ts");

const rows = [
  { id: "map", title: "Sail Map", author: "Ada", translated: 1 },
  { id: "lamp", title: "Amber Lamp", author: "Zoe", translated: null },
  { id: "kite", title: "Kite", author: "Nia", translated: 0 },
  { id: "boat", title: "Écho Boat", author: "Ada", translated: 4 },
  { id: "sign", title: "Sign", author: "Nia", translated: 4 },
  { id: "drum", title: "Drum", author: "Zoe", translated: 3 },
];
const ids = (entries) => entries.map(({ id }) => id).join(" ");
const order = (sort, pins = ["sign", "map", "boat", "missing"]) => {
  const { pinned, other } = orderBooks(rows, { pins, sort });
  return [ids(pinned), ids(other)];
};
await check("sort labels and values", () => {
  assert.deepEqual(BOOK_SORT, { default: "Default order", title: "Title A to Z", author: "Author A to Z", translated: "Most translated first" });
  assert.ok(Object.keys(BOOK_SORT).every(isBookSort));
  assert.equal(isBookSort("toString"), false);
  assert.equal(isBookSort(""), false);
});
await check("default order for both groups", () => assert.deepEqual(order("default"), ["map boat sign", "lamp kite drum"]));
await check("title A to Z for both groups", () => assert.deepEqual(order("title"), ["boat map sign", "lamp drum kite"]));
await check("author A to Z for both groups and stable ties", () => assert.deepEqual(order("author"), ["map boat sign", "kite lamp drum"]));
await check("translated count descending with stable ties and unknown last", () => assert.deepEqual(order("translated"), ["boat sign map", "drum kite lamp"]));
await check("no pins and no change to input", () => {
  assert.deepEqual(order("default", []), ["", "map lamp kite boat sign drum"]);
  assert.equal(ids(rows), "map lamp kite boat sign drum");
});
await check("title does not use the Japanese title", () => {
  const labels = rows.map((row) => ({ ...row, titleJa: row.id === "map" ? "A" : "Z" }));
  assert.equal(ids(orderBooks(labels, { sort: "title", pins: [] }).other), "lamp drum boat kite map sign");
});
await check("optimistic changes are independent and idempotent", () => {
  const base = { sort: "author", pins: ["map"] };
  assert.deepEqual(changeBookPreferences(base, { itemId: "map", pinned: true }), base);
  assert.deepEqual(changeBookPreferences(base, { itemId: "map", pinned: false }), { sort: "author", pins: [] });
  assert.deepEqual(changeBookPreferences(base, { sort: "title" }), { sort: "title", pins: ["map"] });
  assert.deepEqual(base, { sort: "author", pins: ["map"] });
});

const actor = { user: { id: "accounta", role: "reader", approved: true }, view: null };
await check("gate excludes visits without the real account", () => {
  assert.ok(canUseBookPreferences(actor));
  assert.ok(canUseBookPreferences({ ...actor, user: { id: "staff", role: "translator", approved: false } }));
  assert.ok(canUseBookPreferences({ ...actor, user: { id: "admin", role: "admin", approved: false } }));
  assert.equal(canUseBookPreferences(null), false);
  assert.equal(canUseBookPreferences({ ...actor, link: true }), false);
  assert.equal(canUseBookPreferences({ ...actor, view: "reader" }), false);
  assert.equal(canUseBookPreferences({ ...actor, user: { ...actor.user, id: "" } }), false);
  assert.equal(canUseBookPreferences({ ...actor, user: { ...actor.user, approved: false } }), false);
});

const works = rows.map(({ id, title, author, translated }) => ({
  slug: id, kind: "book", titleEn: title, titleJa: "", author, publisher: "Made Press", year: "2001", pages: 10,
  translated: Array.from({ length: translated ?? 0 }, (_, i) => i + 1), known: translated !== null, resumeAt: null,
  synopsis: "", partOf: "", isbn: "", webDate: "", staff: { opens: true, showFile: false, monitor: null },
}));
works[4] = { ...works[4], titleEn: "Studio", partTitleEn: "Sign" };
works[5] = { ...works[5], titleEn: "Studio", partTitleEn: "Drum" };
const dash = buildFolds(works, [], undefined, new Map([["map", { chapters: 1, rows: 1 }], ["sign", { chapters: 2, rows: 3 }]]));
const draw = (to, preferences) => renderToStaticMarkup(h(ReaderList, { to, dash: { ...dash, folds: lazyMonths(dash.folds, "") }, approved: true, openId: "", preferences }));
const shownIds = (html) => [...html.matchAll(/data-book-pin="([^"]+)"/g)].map((m) => m[1]).join(" ");
const tagOf = (html, attr) => [...html.matchAll(/<button\b[^>]*>/g)].find(([tag]) => tag.includes(attr))?.[0] ?? "";
for (const to of ["read", "translate"]) {
  const markup = draw(to, { sort: "translated", pins: ["map", "lamp", "gone"] });
  await check(`${to}: pinned count and groups precede the other books`, () => {
    assert.match(htmlText(markup), /Pinned \(2\).*Other books/);
    assert.equal(shownIds(markup), "map lamp boat sign drum kite");
    assert.ok(markup.indexOf("data-pinned-heading") < markup.indexOf('data-book-pin="map"'));
    assert.ok(markup.indexOf("data-other-heading") < markup.indexOf('data-book-pin="boat"'));
  });
  await check(`${to}: default series and no empty group heads`, () => {
    const empty = draw(to, { sort: "default", pins: [] });
    assert.match(empty, /<details[^>]+data-book-series/);
    assert.doesNotMatch(empty, /data-pinned-heading|data-other-heading/);
    const lifted = draw(to, { sort: "default", pins: ["sign"] });
    assert.ok(lifted.indexOf('data-book-pin="sign"') < lifted.indexOf("data-other-heading"));
    assert.ok(lifted.indexOf('data-book-pin="drum"') > lifted.indexOf("data-book-series"));
    assert.doesNotMatch(draw(to, { sort: "default", pins: rows.map((r) => r.id) }), /data-other-heading/);
  });
  await check(`${to}: names, fill, focus and 40 px targets`, () => {
    const pinned = tagOf(markup, 'data-book-pin="map"');
    const unpinned = tagOf(markup, 'data-book-pin="boat"');
    assert.match(pinned, /type="button".*aria-label="Unpin Sail Map"/);
    assert.match(unpinned, /type="button".*aria-label="Pin Écho Boat"/);
    assert.match(markup.slice(markup.indexOf(pinned), markup.indexOf("</button>", markup.indexOf(pinned))), /fill="currentColor"/);
    assert.match(markup.slice(markup.indexOf(unpinned), markup.indexOf("</button>", markup.indexOf(unpinned))), /fill="none"/);
    for (const tag of [pinned, unpinned, tagOf(markup, 'aria-haspopup="menu"')]) {
      assert.ok(tag.includes("min-h-[40px]"));
      assert.match(tag, /bg-background/);
      assert.match(tag, /text-foreground/);
      assert.match(tag, /focus-visible:outline-foreground/);
    }
    assert.match(pinned, /rounded-full/);
  });
  await check(`${to}: controls are outside links and summaries`, () => {
    for (const [part] of markup.matchAll(/<(?:summary|a)\b[^>]*>[\s\S]*?<\/(?:summary|a)>/g)) assert.doesNotMatch(part, /data-book-pin=|data-book-sort/);
    assert.match(markup, /<\/details><div[^>]+data-book-sort/);
    assert.match(markup, /<\/details><span[^>]+><button[^>]+data-book-pin="map"/);
    assert.match(htmlText(markup), /Sort/);
  });
  await check(`${to}: missing preferences keep the original list`, () => {
    const noPrefs = draw(to, null);
    assert.doesNotMatch(noPrefs, /data-book-pin|data-book-sort|data-book-groups|role="alert"/);
    assert.match(noPrefs, /data-fold="books"/);
    assert.match(noPrefs, /data-fold="toc-map"/);
  });
  await check(`${to}: preferences load on the server list`, () => {
    const page = file(`app/${to}/page.tsx`);
    assert.doesNotMatch(page, /"use client"/);
    assert.match(page, /const [^\n]+ = [^\n]*await [^\n]*loadBookPreferences\(/);
    assert.match(page, /<ReaderList [^>]+preferences=\{preferences\}/);
  });
}

const list = file("components/BookListPreferences.tsx");
const menu = file("components/BookSortMenu.tsx");
await check("pin click cannot toggle a fold and preserves its open state", () => {
  assert.match(list, /event\.preventDefault\(\);\s*event\.stopPropagation\(\);/);
  assert.match(list, /fold\.open = old/);
});
await check("optimistic save reorders first and rolls back on failure", () => {
  assert.match(list, /setPreferences\(changeBookPreferences\(before, change\)\)[\s\S]*?await fetch\("\/api\/read\/book-preferences"/);
  assert.match(list, /setPreferences\(before\);\s*setError\(SAVE_FAILED\)/);
  assert.match(list, /role="alert"/);
});
await check("sort menu closes on escape and outside and returns focus", () => {
  assert.match(menu, /event\.key === "Escape"[\s\S]*?close\(true\)/);
  assert.match(menu, /button\.current\?\.focus\(\)/);
  assert.match(menu, /!root\.current\?\.contains\(event\.target as Node\)[\s\S]*?close\(!control\)/);
  assert.match(menu, /addEventListener\("pointerdown", outside\)/);
  assert.match(menu, /role="menuitemradio" aria-checked=/);
  assert.match(menu, /"ArrowDown", "ArrowUp", "Home", "End"/);
});
await check("sort menu stays next to Sort within a narrow viewport", () => {
  assert.match(menu, /absolute inset-e-0 top-full/);
  assert.ok(menu.includes("max-w-[calc(100vw-2rem)]"));
});

const css = file("app/globals.css");
function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255)
    .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
for (const theme of [":root", ...["dark", "sepia", "solarized-light", "solarized-dark"].map((name) => `[data-theme="${name}"]`)]) {
  await check(`contrast ${theme}`, () => {
    const vars = css.split(`${theme} {`)[1].split("}")[0];
    const ink = luminance(/--foreground:\s*(#[0-9a-f]{6});/i.exec(vars)[1]);
    const ratios = ["background", "open", "open-deep"].map((surface) => {
      const bg = luminance(new RegExp(`--${surface}:\\s*(#[0-9a-f]{6});`, "i").exec(vars)[1]);
      return (Math.max(ink, bg) + 0.05) / (Math.min(ink, bg) + 0.05);
    });
    assert.ok(Math.min(...ratios) >= 4.5);
    console.log(`      minimum ${Math.min(...ratios).toFixed(2)}:1`);
  });
}

const fixture = await madeUpRoot("vw152-route-");
process.env.VIEWER_CONFIG = path.join(fixture.root, "missing.json");
process.env.VIEWER_RUN_SOURCE = "pocketbase";
process.env.VIEWER_POCKETBASE_URL = "https://pb.example.test";
const host = "viewer.example.test";
const origin = `https://${host}`;
const user = { ...actor.user };
const token = `fixture.${Buffer.from(JSON.stringify({ id: user.id })).toString("base64url")}.fixture`;
const auth = { htv_token: token };
const session = { ...actor, token, realRole: "reader" };
const pins = new Map();
const settings = { id: "settinga", theme: "dark", panes: { pane: true }, book_sort: "" };
const requests = [];
let pbState = "up";
let pagination = false;
const reset = () => { requests.length = 0; };
const writes = () => requests.filter(({ method }) => method !== "GET");
const noWrites = () => assert.equal(writes().length, 0);
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = new URL(url);
  assert.equal(u.origin, "https://pb.example.test");
  const [, collection, id] = /^\/api\/collections\/([^/]+)\/records(?:\/([^/]+))?$/.exec(u.pathname) ?? [];
  const { method, headers, body: raw, cache } = opts;
  const body = raw ? JSON.parse(raw) : null;
  const filter = u.searchParams.get("filter");
  requests.push({ collection, id, method, body, filter, cache });
  assert.equal(new Headers(headers).get("authorization"), token);
  if (collection === "users" && id === user.id) return Response.json(user);
  if (pbState === "down") throw new Error("offline fixture");
  if (pbState === "no-migration") return new Response(null, { status: 404 });
  if (collection === "reader_pins") {
    if (method === "GET") {
      assert.match(filter, /^user="accounta"(?: && item_id="[a-z-]+")?$/);
      if (pagination) return Response.json({ items: [{ item_id: u.searchParams.get("page") === "1" ? "map" : "sign" }], totalPages: 2 });
      const item = /item_id="([^"]+)"/.exec(filter)?.[1];
      return Response.json({ items: [...pins.values()].filter((row) => !item || row.item_id === item), totalPages: 1 });
    }
    if (method === "POST") {
      if (pins.has(body.item_id)) return new Response(null, { status: 400 });
      pins.set(body.item_id, { id: `record-${body.item_id}`, ...body });
      return Response.json(pins.get(body.item_id));
    }
    if (method === "DELETE") {
      for (const [item, row] of pins) if (row.id === id) pins.delete(item);
      return new Response(null, { status: 204 });
    }
  }
  if (collection === "user_settings") {
    if (method === "GET") {
      assert.equal(filter, 'user="accounta"');
      return Response.json({ items: [settings], totalPages: 1 });
    }
    if (method === "PATCH" && id === settings.id) return Response.json(Object.assign(settings, body));
  }
  throw new Error("Unexpected fixture request");
};

async function send(body, cookies = auth, originValue = origin, extra = {}) {
  globalThis.vw152Cookies = cookies;
  const headers = { host, "content-type": "application/json", ...extra };
  if (originValue !== null) headers.origin = originValue;
  return PUT(new Request(`${origin}/api/read/book-preferences`, { method: "PUT", headers, body: JSON.stringify(body) }));
}
const change = { itemId: "map", pinned: true };
try {
  await check("route refuses absent, foreign and wrong-scheme Origin", async () => {
    reset();
    for (const bad of [null, "https://foreign.example.test", `http://${host}`, "null"]) assert.equal((await send(change, auth, bad)).status, 403);
    assert.equal(requests.length, 0);
  });
  await check("route requires JSON", async () => {
    reset();
    assert.equal((await send(change, auth, origin, { "content-type": "text/plain" })).status, 415);
    assert.equal(requests.length, 0);
  });
  await check("route returns 401 to a signed-out person or link visitor", async () => {
    reset();
    assert.equal((await send(change, {})).status, 401);
    assert.equal((await send({ sort: "title" }, { htv_link: "fixture-only" })).status, 401);
    assert.equal(requests.length, 0);
  });
  await check("route returns 403 for View as and pending approval", async () => {
    reset();
    try {
      user.role = "admin";
      for (const view of ["reader", "translator"]) assert.equal((await send(change, { ...auth, htv_view_as: view })).status, 403);
      user.role = "reader";
      user.approved = false;
      assert.equal((await send(change)).status, 403);
      noWrites();
    } finally {
      user.role = "reader";
      user.approved = true;
    }
  });
  await check("route rejects bad IDs, values and another user", async () => {
    reset();
    for (const body of [{ ...change, itemId: "../map" }, { ...change, itemId: "" }, { ...change, itemId: "a".repeat(201) }, { ...change, pinned: "true" }, { ...change, userId: "accountb" }, { sort: "title", user: "accountb" }, { sort: "other" }]) {
      assert.equal((await send(body)).status, 400);
    }
    noWrites();
  });
  await check("route pins only for its session account and duplicate pin is a no-op", async () => {
    reset();
    pins.clear();
    assert.equal((await send(change)).status, 200);
    assert.equal((await send(change)).status, 200);
    assert.deepEqual(writes().map(({ method, body }) => [method, body]), [["POST", { user: "accounta", item_id: "map" }]]);
    assert.ok(requests.filter((r) => r.collection === "reader_pins").every((r) => r.cache === "no-store"));
  });
  await check("route unpins only the matching record and repeats safely", async () => {
    reset();
    const unpin = { ...change, pinned: false };
    assert.equal((await send(unpin)).status, 200);
    assert.equal((await send(unpin)).status, 200);
    assert.deepEqual(writes().map(({ method, id }) => [method, id]), [["DELETE", "record-map"]]);
  });
  await check("route saves the sort without changing other account settings", async () => {
    reset();
    assert.equal((await send({ sort: "title" })).status, 200);
    assert.deepEqual(writes().map(({ method, id, body }) => [method, id, body]), [["PATCH", "settinga", { book_sort: "title" }]]);
    assert.equal(settings.theme, "dark");
    assert.deepEqual(settings.panes, { pane: true });
  });
  await check("server reads all pages and reuses the saved sort", async () => {
    reset();
    pagination = true;
    try {
      settings.book_sort = "author";
      assert.deepEqual(await loadBookPreferences(session), { pins: ["map", "sign"], sort: "author" });
      settings.book_sort = "";
      assert.equal((await loadBookPreferences(session)).sort, "default");
      noWrites();
    } finally {
      pagination = false;
    }
  });
  await check("server silently falls back when unavailable or not allowed", async () => {
    reset();
    for (const who of [null, { ...session, view: "reader" }, { ...session, link: true }]) assert.equal(await loadBookPreferences(who), null);
    assert.equal(requests.length, 0);
    try {
      for (const state of ["down", "no-migration"]) {
        pbState = state;
        assert.equal(await loadBookPreferences(session), null);
      }
      noWrites();
    } finally {
      pbState = "up";
    }
  });
} finally {
  globalThis.fetch = originalFetch;
}

const migration = file("../data/scripts/pocketbase/pb_migrations/1793300020_v2_reader_pins.js");
await check("migration limits reads and writes to the eligible owner", () => {
  assert.match(migration, /@request\.auth\.id != "".*@request\.auth\.approved = true.*@request\.auth\.role = "translator".*@request\.auth\.role = "admin"/);
  assert.match(migration, /READ_OK \+ ' && user = @request\.auth\.id'/);
  assert.match(migration, /READ_OK \+ ' && @request\.body\.user = @request\.auth\.id'/);
  for (const rule of ["listRule: OWN_OK", "viewRule: OWN_OK", "createRule: CREATE_OWN", "updateRule: null", "deleteRule: OWN_OK"]) assert.ok(migration.includes(rule), rule);
});
await check("migration has a unique pin per user and portable field shapes", () => {
  assert.match(migration, /CREATE UNIQUE INDEX .* ON reader_pins \(user, item_id\)/);
  assert.match(migration, /name: "user", type: "relation", required: true,.*maxSelect: 1, cascadeDelete: true/);
  assert.match(migration, /name: "item_id", type: "text", required: true, max: 200/);
  assert.match(migration, /name: "created", type: "autodate", onCreate: true, onUpdate: false/);
  assert.match(migration, /name: "updated", type: "autodate", onCreate: true, onUpdate: true/);
});
await check("migration reuses account settings and preserves saved data on down", () => {
  assert.match(migration, /if \(!readerPins\(app\)\)/);
  assert.match(migration, /if \(!settings.fields.getByName\("book_sort"\)\)/);
  assert.match(migration, /name: "book_sort", maxSelect: 1, values: \["default", "title", "author", "translated"\]/);
  assert.match(migration, /countRecords\("reader_pins"\) === 0/);
  assert.match(migration, /countRecords\("user_settings", \$dbx.exp\("book_sort != ''"\)\) === 0/);
});
done();
