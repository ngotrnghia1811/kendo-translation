// VW177: exercise the shared image panel and both sources of the English route. No server or real data.
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync, promises as fs } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup as markup } from "react-dom/server";
import { checker, installAppHooks, madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
const book = "kodass200_full";
const pageId = `${book}/p001`;
const fixture = await madeUpRoot("vw177-");
const key = randomBytes(32).toString("hex");
const address = "https://images.example.test/page-images";
const image = "RIFF fixture English picture WEBP";
const catalog = [
  { item_id: book, kind: "book", pages: 3 },
  { item_id: "article", kind: "web-article", pages: 3 },
  { item_id: "long_book", kind: "book", pages: 1000 },
];
for (const file of [`${book}/p001`, `${book}/p000`, `${book}/p004`, `${book}/p0001`, "article/p001", "long_book/p1000", "unknown/p001"]) {
  await fixture.w(`${file}.webp`, image);
}
Object.assign(process.env, {
  VIEWER_RUN_SOURCE: "pocketbase", VIEWER_POCKETBASE_URL: "http://127.0.0.1:8092",
  VIEWER_PAGE_IMAGE_EN_DIR: fixture.root, VIEWER_PAGE_IMAGE_URL: address, VIEWER_PAGE_IMAGE_KEY: key,
});

installAppHooks(app, `/read/${book}`);
globalThis.vw177 = { session: null, link: null };
registerHooks({
  resolve(specifier, ctx, next) {
    if (ctx.parentURL?.endsWith("/lib/htv-api.ts")) {
      const pair = { "./htv-session": ["getSession", "session"], "./view-link-server": ["getLinkSession", "link"] }[specifier];
      if (pair) return { url: `data:text/javascript,export const ${pair[0]} = async () => globalThis.vw177.${pair[1]};`, shortCircuit: true };
    }
    return next(specifier, ctx);
  },
});
let catalogReads = 0;
globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  assert.equal(url.origin, "http://127.0.0.1:8092");
  assert.equal(url.pathname, "/api/collections/catalog_items/records");
  assert.equal(init.method, "GET");
  const filter = url.searchParams.get("filter");
  assert.match(filter, /^item_id="[a-z0-9_]+"$/);
  catalogReads++;
  return Response.json({ totalPages: 1, items: catalog.filter((row) => filter === `item_id="${row.item_id}"`) });
};

const { check, done } = checker();
const { GET } = await import("../app/api/read/image-en/[slug]/[page]/route.ts");
const { default: ReaderBook } = await import("../components/ReaderBook.tsx");
const { default: HtvImagePanel } = await import("../components/HtvImagePanel.tsx");
const { nextTurn, panelParts, NO_ENGLISH_NOTE, IMAGE_MODE_KEY } = await import("../lib/image-mode.ts");
const get = (slug = book, page = "p001") => GET(new Request("http://viewer.example.test/"), { params: Promise.resolve({ slug, page }) });
const user = (role, approved = true) => ({ id: "fixture-id", name: "Example", email: "reader@example.test", role, approved });
const session = (role, approved) => ({ user: user(role, approved), token: "fixture-token", realRole: role, view: null });
function as(who, source = "files") {
  process.env.VIEWER_PAGE_IMAGE_SOURCE = source;
  globalThis.vw177.session = who && who !== "link" ? session(who, who !== "waiting") : null;
  if (who === "waiting") globalThis.vw177.session = session("reader", false);
  globalThis.vw177.link = who === "link" ? { ...session("reader"), token: "viewkey:fixture-link" } : null;
}

const index = { slug: book, titleEn: "Example Book", titleJa: "", author: "", publisher: "", year: "", isbn: "", pages: 3, synopsis: "", kind: "book", digits: 3, images: true, textPages: [], agentPages: [], humanPages: [], dataPages: [], v1Pages: [], checkedPages: [], chapters: [], resumeAt: null };
const screen = (role = "reader", props = {}) => markup(h(ReaderBook, { index, initialPages: [], user: user(role), bookmarks: [], settings: { panelSeen: true }, view: "page", at: 1, theme: "light", note: "", ...props }));
function pictureControls(html) {
  const modes = /<div[^>]*data-image-switch[^>]*>([^]*?)<\/div>/.exec(html)?.[1] ?? "";
  assert.deepEqual([...modes.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((m) => m[1]), ["Original", "English", "Side by side"]);
  const rotate = [...html.matchAll(/<button[^>]*\bdata-rotate\b[^>]*>[^]*?<\/button>/g)].map((m) => m[0]);
  assert.equal(rotate.length, 1);
  assert.match(rotate[0], /aria-label="Rotate the page image 90 degrees clockwise"[^]*>Rotate<\/button>/);
  assert.doesNotMatch(html, /data-turn-(left|right|reset)/);
}

try {
  for (const who of ["reader", "translator", "admin", "link"]) {
    await check(`Files: ${who} gets the English picture`, async () => {
      as(who);
      const r = await get();
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("content-type"), "image/webp");
      assert.equal(r.headers.get("cache-control"), "private, max-age=30");
      assert.equal(await r.text(), image);
    });
    await check(`Signed: ${who} gets a 600 second link to the English folder`, async () => {
      as(who, "signed");
      const before = Math.floor(Date.now() / 1000);
      const r = await get();
      const after = Math.floor(Date.now() / 1000);
      assert.equal(r.status, 302);
      assert.equal(r.headers.get("cache-control"), "private, no-store");
      const location = new URL(r.headers.get("location"));
      const file = `${book}_en/p001.webp`;
      assert.equal(location.origin + location.pathname, `${address}/${file}`);
      const exp = Number(location.searchParams.get("exp"));
      assert.ok(Number.isInteger(exp) && exp >= before + 600 && exp <= after + 600, "The link must last 600 seconds.");
      const expected = createHmac("sha256", key).update(`${file}:${exp}`).digest("hex");
      assert.ok(location.searchParams.get("sig") === expected, "The signature must include the English folder.");
    });
  }
  await check("No session gives 401 before a catalog read", async () => {
    as(null);
    const reads = catalogReads;
    assert.equal((await get()).status, 401);
    assert.equal(catalogReads, reads);
  });
  await check("An account that waits for approval gives 403", async () => {
    as("waiting");
    assert.equal((await get()).status, 403);
  });
  await check("A bad page ID gives 400 before a catalog read", async () => {
    as("admin");
    const reads = catalogReads;
    assert.equal((await get(book, "p01")).status, 400);
    assert.equal(catalogReads, reads);
  });
  for (const [name, slug, page] of [
    ["A page above the count", book, "p004"], ["Page zero", book, "p000"],
    ["An incorrect digit count", book, "p0001"], ["An article", "article", "p001"],
    ["An unknown book", "unknown", "p001"],
  ]) {
    await check(`${name} gives 404 in both sources`, async () => {
      for (const source of ["files", "signed"]) {
        as("admin", source);
        const r = await get(slug, page);
        assert.equal(r.status, 404, source);
        assert.equal((await r.json()).error, NO_ENGLISH_NOTE);
      }
    });
  }
  await check("A four digit page in a long book gives 200", async () => {
    as("admin");
    assert.equal((await get("long_book", "p1000")).status, 200);
  });
  await check("A missing file gives 404 with the English picture note", async () => {
    as("admin");
    const r = await get(book, "p002");
    assert.equal(r.status, 404);
    assert.equal((await r.json()).error, "No English picture for this page.");
  });
  await check("The PocketBase hook accepts the English folder and page names", () => {
    const hook = readFileSync(new URL("../../data/scripts/pocketbase/pb_hooks/page_images.pb.js", import.meta.url), "utf8");
    const rules = /!\/(.+?)\/\.test\(slug\) \|\| !\/(.+?)\/\.test\(file\)/.exec(hook);
    assert.ok(rules, "The hook must state both name rules.");
    assert.ok(new RegExp(rules[1]).test(`${book}_en`));
    assert.ok(new RegExp(rules[2]).test("p001.webp"));
  });
  await check("The Reader picture panel has the switch and one Rotate button", () => {
    for (const role of ["reader", "translator", "admin"]) pictureControls(screen(role));
    pictureControls(screen("reader", { linkVisitor: true }));
  });
  await check("The Translate picture panel has the same controls", () => {
    pictureControls(markup(h(HtvImagePanel, { pageId, n: 1, bar: null, edge: "right" })));
  });
  await check("Five Rotate steps give 90, 180, 270, 0 and 90 degrees", () => {
    let turn = 0;
    assert.deepEqual(Array.from({ length: 5 }, () => (turn = nextTurn(turn, 1))), [90, 180, 270, 0, 90]);
  });
  await check("The Rotate button takes one clockwise step", () => {
    const src = readFileSync(new URL("../components/PageImageEn.tsx", import.meta.url), "utf8");
    assert.match(src, /<button[^>]*onClick=\{\(\) => setTurn\(\(turn\) => nextTurn\(turn, 1\)\)\}[^]*?\bdata-rotate>/);
  });
  await check("The offline copy shows the original without either control", () => {
    const html = screen("reader", { offline: true });
    assert.ok(html.includes("data-page-image-pane"));
    assert.doesNotMatch(html, /data-image-switch|data-rotate|\/api\/read\/image-en\//);
  });
  await check("The Image flag off hides the picture panel and both controls", () => {
    const html = screen("reader", { index: { ...index, panelFlags: { image: false } } });
    assert.doesNotMatch(html, /data-page-image-pane|data-image-switch|data-rotate/);
  });
  await check("A missing English picture leaves the original and the note", () => {
    assert.deepEqual(panelParts("english", true), { original: true, english: false, note: true });
    assert.deepEqual(panelParts("both", true), { original: true, english: false, note: true });
  });
  await check("The mode storage key stays shared", () => assert.equal(IMAGE_MODE_KEY, "vw139:image-mode"));
} finally {
  await fs.rm(fixture.base, { recursive: true, force: true });
}
done();
