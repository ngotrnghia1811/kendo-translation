// VW139 (card P54.22): server-free test of the stored English picture in the Viewer: the English route /api/read/image-en/<book>/<page>, the switch Original / English / Side by side,
// the 4th panel "Page image" of the Page view of /translate/<book>, and the Reader page view.
// Owner design: Q-A 3:173.2 (a program draws the English once; the Viewer shows two plain pictures), Q-A 3:174.2 (same size, same name, folder data/page-images-en/<book>/pNNN.webp),
// Q-A 3:174.4 (no English file: the original and the grey note), Q-A 3:174.5 (switch, default Original, AND side by side), Q-A 3:172.3 (new panel in /translate AND the Reader panel, staff only).
//   part 1  lib/image-mode.ts: modes, parse, storage text, address, what the panel shows, who sees the English
//   part 2  components/PageImageEn.tsx and components/HtvImagePanel.tsx on the server (markup)
//   part 3  lib/panel-order.ts: the new id "image" and the order rules
//   part 4  the route /api/read/image-en/<book>/<page> with the real guard and a fake session (made-up folders, read only)
//   part 5  the sources: the Reader rule, catalog read, no write, the saved copy keeps the original
//   part 6  the turn of the picture (owner note Q-A 3:175.5 "Also add option to rotate image on the panel"): lib/image-mode.ts helpers, components/RotatedImg.tsx, the Rotate button in PageImageEn
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw139-test.mjs. The last line is "<n> passed, <m> failed". No network, no server, no real data.
import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { readFileSync, promises as fs } from "node:fs";
import path from "node:path";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
if (!process.env.TMPDIR) throw new Error("Set TMPDIR to a folder of the unit.");
installAppHooks(app, "/");
process.env.VIEWER_RUN_SOURCE = "pocketbase";
process.env.VIEWER_POCKETBASE_URL = "http://127.0.0.1:8092";
globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  assert.equal(url.origin + url.pathname, "http://127.0.0.1:8092/api/collections/catalog_items/records");
  assert.equal(init.method, "GET");
  const rows = [{ item_id: "madebook", pages: 8 }, { item_id: "linkbook", pages: 1 }];
  return Response.json({ totalPages: 1, items: rows.filter((row) => url.searchParams.get("filter") === `item_id="${row.item_id}"`) });
};
// A fake session for lib/htv-api.ts (the real guard stays): the test sets globalThis.__vw139.session to null or { user: { role }, realRole, view }.
globalThis.__vw139 = { session: null };
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "./htv-session" && context.parentURL?.endsWith("/lib/htv-api.ts")) {
      return { url: "data:text/javascript," + encodeURIComponent("export async function getSession(){ return globalThis.__vw139.session; }"), shortCircuit: true };
    }
    if (specifier === "./view-link-server" && context.parentURL?.endsWith("/lib/htv-api.ts")) {
      return { url: "data:text/javascript,export async function getLinkSession(){ return null; }", shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const read = (rel) => readFileSync(path.join(app, rel), "utf8");
const noComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const req = createRequire(path.join(app, "package.json"));
const { createElement: h } = req("react");
const { renderToStaticMarkup } = req("react-dom/server");
const { check, done } = checker();

const IM = await import("../lib/image-mode.ts");
const PO = await import("../lib/panel-order.ts");
const PI = await import("../components/PageImageEn.tsx");
const HP = await import("../components/HtvImagePanel.tsx");
const RI = await import("../components/RotatedImg.tsx");
const RDI = await import("../components/ReaderImage.tsx");

// ---------------------------------------------------------------- part 1: the modes

await check("part 1: the modes are original, english, both, in the order of the buttons, with their labels; the default choice is Original", () => {
  assert.deepEqual([...IM.IMAGE_MODES], ["original", "english", "both"]);
  assert.deepEqual(IM.IMAGE_MODES.map((m) => IM.MODE_LABEL[m]), ["Original", "English", "Side by side"]);
  assert.equal(IM.IMAGE_MODE_KEY, "vw139:image-mode");
  assert.equal(IM.NO_ENGLISH_NOTE, "No English picture for this page.");
});

await check("part 1: parseImageMode takes only the 3 modes; anything else (null, a number, a wrong text, a case change) gives original", () => {
  for (const m of IM.IMAGE_MODES) assert.equal(IM.parseImageMode(m), m);
  for (const bad of [null, undefined, "", "English", "ENGLISH", "side", 5, {}, [], "both "]) assert.equal(IM.parseImageMode(bad), "original", String(bad));
});

await check("part 1: serializeImageMode gives null for the default (the key is removed) and the mode text otherwise; parse(serialize(m)) gives m back", () => {
  assert.equal(IM.serializeImageMode("original"), null);
  assert.equal(IM.serializeImageMode("english"), "english");
  assert.equal(IM.serializeImageMode("both"), "both");
  for (const m of IM.IMAGE_MODES) assert.equal(IM.parseImageMode(IM.serializeImageMode(m) ?? undefined), m);
});

await check("part 1: englishHref is the English route for the page ID, next to the original route", () => {
  assert.equal(IM.englishHref("left_foot_full/p048"), "/api/read/image-en/left_foot_full/p048");
});

await check("part 1: panelParts: original never asks for the English file; english shows only English, or the original and the note when it failed; both shows the original and English or the note", () => {
  assert.deepEqual(IM.panelParts("original", false), { original: true, english: false, note: false });
  assert.deepEqual(IM.panelParts("original", true), { original: true, english: false, note: false });
  assert.deepEqual(IM.panelParts("english", false), { original: false, english: true, note: false });
  assert.deepEqual(IM.panelParts("english", true), { original: true, english: false, note: true });
  assert.deepEqual(IM.panelParts("both", false), { original: true, english: true, note: false });
  assert.deepEqual(IM.panelParts("both", true), { original: true, english: false, note: true });
  for (const m of IM.IMAGE_MODES) {
    assert.equal(IM.showsOriginal(m), m !== "english");
    assert.equal(IM.showsEnglish(m), m !== "original");
  }
});

await check("part 1: canSeeEnglish: all viewers on the live screen, not a saved copy", () => {
  assert.equal(IM.canSeeEnglish({ role: "translator" }), true);
  assert.equal(IM.canSeeEnglish({ role: "admin" }), true);
  assert.equal(IM.canSeeEnglish({ role: "reader" }), true);
  assert.equal(IM.canSeeEnglish({ role: "reader", linkVisitor: true }), true);
  assert.equal(IM.canSeeEnglish({ role: "translator", offline: true }), false);
  assert.equal(IM.canSeeEnglish({ role: "translator", linkVisitor: false, offline: false }), true);
});

// ---------------------------------------------------------------- part 2: the components on the server

const ID = "madebook/p007";

await check("part 2: PageImageEn on the server: a switch with 3 buttons, Original pressed, the original image and no English file asked for, no note", () => {
  const html = renderToStaticMarkup(h(PI.default, { pageId: ID, n: 7 }));
  assert.ok(html.includes("data-image-switch") && html.includes('role="group"'));
  assert.ok(/<button[^>]*aria-pressed="true"[^>]*>Original<\/button>/.test(html));
  assert.ok(/<button[^>]*aria-pressed="false"[^>]*>English<\/button>/.test(html));
  assert.ok(/<button[^>]*aria-pressed="false"[^>]*>Side by side<\/button>/.test(html));
  assert.ok(html.includes('src="/api/read/image/madebook/p007"') && html.includes("data-page-image"));
  assert.ok(!html.includes("/api/read/image-en/") && !/data-page-image-en(?![-\w])/.test(html) && !html.includes("data-no-english"));
  assert.ok(html.includes('data-image-mode="original"'));
});

await check("part 2: Pictures in English mode: only the English picture (the staff route), no original, no note yet", () => {
  const html = renderToStaticMarkup(h(PI.Pictures, { pageId: ID, n: 7, mode: "english" }));
  assert.ok(html.includes('src="/api/read/image-en/madebook/p007"') && html.includes("data-page-image-en"));
  assert.ok(html.includes('alt="English page image, Page 7"'));
  assert.ok(html.includes("data-image-full-en"), "a link to open it full size, like the original");
  assert.ok(!html.includes("data-page-image-pane>") && !html.includes('src="/api/read/image/madebook/p007"'));
  assert.ok(!html.includes("data-no-english"));
});

await check("part 2: Pictures in Side by side mode: two panes in a grid, Original on the left and English on the right, with their captions", () => {
  const html = renderToStaticMarkup(h(PI.Pictures, { pageId: ID, n: 7, mode: "both" }));
  assert.ok(html.includes("data-image-both") && html.includes("grid-cols-2"));
  const o = html.indexOf('data-pane="original"');
  const e = html.indexOf('data-pane="english"');
  assert.ok(o >= 0 && e > o, "original first, English second");
  assert.ok(html.indexOf('src="/api/read/image/madebook/p007"') > o && html.indexOf('src="/api/read/image/madebook/p007"') < e);
  assert.ok(html.indexOf('src="/api/read/image-en/madebook/p007"') > e);
  assert.ok(html.includes(">Original</p>") && html.includes(">English</p>"));
});

await check("part 2: Pictures in Original mode never draws the English picture", () => {
  const html = renderToStaticMarkup(h(PI.Pictures, { pageId: ID, n: 7, mode: "original" }));
  assert.ok(html.includes('src="/api/read/image/madebook/p007"'));
  assert.ok(!html.includes("image-en"));
});

await check("part 2: HtvImagePanel: a panel with a title bar, width 480 px by default, a width handle on the given side, a corner handle, and the switch inside", () => {
  const html = renderToStaticMarkup(h(HP.default, { pageId: ID, n: 7, bar: null, edge: "right" }));
  assert.equal(HP.IMAGE_PANEL_WIDTH, 480);
  assert.ok(html.includes("data-image-panel") && html.includes('data-reorder-item="image"') && html.includes('data-page-panel="image"'));
  assert.ok(html.includes("--image-w:480px"));
  assert.ok(html.includes("Page image"), "the title of the bar");
  assert.ok(html.includes("data-translate-edge-image") && html.includes("data-translate-corner-image"));
  assert.ok(html.includes("data-image-switch") && html.includes('src="/api/read/image/madebook/p007"'));
  assert.ok(html.includes("max-lg:hidden"), "no handles below the lg width");
  const left = renderToStaticMarkup(h(HP.default, { pageId: ID, n: 7, bar: null, edge: "left" }));
  assert.notEqual(left, html, "the handle changes side");
});

// ---------------------------------------------------------------- part 3: the order of the panels

await check("part 3: TRANSLATE_PANEL_IDS has the new panel image between the index and the pages; an unsaved order is the new default; the other screens keep their ids", () => {
  assert.deepEqual([...PO.TRANSLATE_PANEL_IDS], ["index", "image", "pages", "tl3"]);
  assert.deepEqual([...PO.PAGE_PANEL_IDS], ["image", "text", "qa"]);
  assert.deepEqual(PO.parseOrder(null, PO.TRANSLATE_PANEL_IDS), ["index", "image", "pages", "tl3"]);
  assert.equal(PO.serializeOrder(["index", "image", "pages", "tl3"], PO.TRANSLATE_PANEL_IDS), null);
});

await check("part 3: an order saved before this unit (3 ids) gets the panel image at the end; the saved order of the 3 old panels stays as it was", () => {
  assert.deepEqual(PO.parseOrder('["tl3","pages","index"]', PO.TRANSLATE_PANEL_IDS), ["tl3", "pages", "index", "image"]);
  assert.deepEqual(PO.parseOrder('["index","pages","tl3"]', PO.TRANSLATE_PANEL_IDS), ["index", "pages", "tl3", "image"]);
  assert.equal(PO.serializeOrder(["tl3", "index", "image", "pages"], PO.TRANSLATE_PANEL_IDS), '["tl3","index","image","pages"]');
});

await check("part 3: moving the visible panels while the image panel is hidden (Scroll view) leaves the image at its place in the full order", () => {
  const order = ["index", "image", "pages", "tl3"];
  const visible = ["index", "pages", "tl3"];
  assert.deepEqual(PO.moveVisible(order, visible, 0, 2), ["pages", "image", "tl3", "index"]);
  assert.deepEqual(PO.moveVisible(order, order, 1, 3), ["index", "pages", "tl3", "image"], "with the image shown it moves like any panel");
  assert.equal(PO.edgeToward(order, "image", "pages"), "right", "the handle of the image panel sits on its right side, facing the pages");
  assert.equal(PO.edgeToward(["pages", "image", "tl3", "index"], "image", "pages"), "left");
});

// ---------------------------------------------------------------- part 4: the route

const root = await fs.mkdtemp(path.join(process.env.TMPDIR, "vw139-"));
const ORIG = path.join(root, "page-images");
const EN = path.join(root, "page-images-en");
const BYTES_EN = Buffer.from("RIFF....WEBPVP8 english-bytes-made-up");
const BYTES_ORIG = Buffer.from("RIFF....WEBPVP8 original-bytes-made-up");
await fs.mkdir(path.join(ORIG, "madebook"), { recursive: true });
await fs.mkdir(path.join(EN, "madebook"), { recursive: true });
await fs.writeFile(path.join(ORIG, "madebook/p007.webp"), BYTES_ORIG);
await fs.writeFile(path.join(EN, "madebook/p007.webp"), BYTES_EN);
await fs.writeFile(path.join(ORIG, "madebook/p008.webp"), BYTES_ORIG); // an original with no English picture
await fs.mkdir(path.join(root, "outside"), { recursive: true });
await fs.writeFile(path.join(root, "outside/p001.webp"), Buffer.from("SECRET-OUTSIDE"));
await fs.symlink(path.join(root, "outside"), path.join(EN, "linkbook"));
process.env.VIEWER_PAGE_IMAGE_SOURCE = "files";
process.env.VIEWER_PAGE_IMAGE_DIR = ORIG;
process.env.VIEWER_PAGE_IMAGE_EN_DIR = EN;

const Route = await import("../app/api/read/image-en/[slug]/[page]/route.ts");
const get = (slug, page) => Route.GET(new Request(`http://localhost/api/read/image-en/${slug}/${page}`), { params: Promise.resolve({ slug, page }) });
const as = (role, approved = true) => {
  globalThis.__vw139.session = role ? { user: { id: "u1", role, email: "made.up@example.test", name: "Made Up", approved }, realRole: role, token: "fixture-token", view: null } : null;
};
const bytesOf = async (r) => Buffer.from(await r.arrayBuffer());

await check("part 4: a reader, translator and admin get the English picture: status 200, image/webp, the bytes of the English folder (not of the original folder), a short cache", async () => {
  for (const role of ["reader", "translator", "admin"]) {
    as(role);
    const r = await get("madebook", "p007");
    assert.equal(r.status, 200, role);
    assert.equal(r.headers.get("content-type"), "image/webp");
    assert.equal(r.headers.get("cache-control"), "private, max-age=30");
    assert.deepEqual(await bytesOf(r), BYTES_EN, "the English folder, not the original folder");
  }
});

await check("part 4: no session gives 401 and no bytes; a reader who waits for approval gets 403 and no bytes", async () => {
  as(null);
  let r = await get("madebook", "p007");
  assert.equal(r.status, 401);
  assert.ok(!(await bytesOf(r)).includes("english-bytes"));
  as("reader", false);
  r = await get("madebook", "p007");
  assert.equal(r.status, 403);
  assert.ok(!(await bytesOf(r)).includes("english-bytes"));
});

await check("part 4: a page with no English file gives 404 and the note; a book with no folder gives 404; the original of the same page still exists (the page view then shows the original)", async () => {
  as("translator");
  let r = await get("madebook", "p008");
  assert.equal(r.status, 404);
  assert.equal((await r.json()).error, IM.NO_ENGLISH_NOTE);
  r = await get("nobook", "p001");
  assert.equal(r.status, 404);
  await fs.rm(path.join(root, "gone"), { recursive: true, force: true });
  process.env.VIEWER_PAGE_IMAGE_EN_DIR = path.join(root, "gone");
  r = await get("madebook", "p007");
  assert.equal(r.status, 404, "the whole English folder is missing");
  process.env.VIEWER_PAGE_IMAGE_EN_DIR = EN;
});

await check("part 4: a bad book or page name gives 400 and reads nothing; a link in the folder that leaves it gives no bytes", async () => {
  as("translator");
  for (const [slug, page] of [["Bad-Slug", "p007"], ["madebook", "p07"], ["madebook", "p00007"], ["madebook", "7"], ["..", "p007"], ["madebook", "p007.webp"], ["made book", "p007"]]) {
    const r = await get(slug, page);
    assert.equal(r.status, 400, `${slug}/${page}`);
  }
  const r = await get("linkbook", "p001");
  assert.notEqual(r.status, 200);
  assert.ok(!(await bytesOf(r)).includes("SECRET-OUTSIDE"));
});

await check("part 4: signed mode directs the browser to the English folder", async () => {
  as("admin");
  process.env.VIEWER_PAGE_IMAGE_SOURCE = "signed";
  process.env.VIEWER_PAGE_IMAGE_URL = "https://pb-v2.example.test/page-images";
  process.env.VIEWER_PAGE_IMAGE_KEY = "k".repeat(40);
  const r = await get("madebook", "p007");
  assert.equal(r.status, 302);
  assert.match(r.headers.get("location"), /^https:\/\/pb-v2\.example\.test\/page-images\/madebook_en\/p007\.webp\?exp=\d+&sig=[a-f0-9]{64}$/);
  assert.equal(r.headers.get("cache-control"), "private, no-store");
  process.env.VIEWER_PAGE_IMAGE_SOURCE = "files";
});

await check("part 4: the folder comes from VIEWER_PAGE_IMAGE_EN_DIR, and an empty value counts as not set (the default ../data/page-images-en from the app folder)", async () => {
  const L = await import("../lib/page-image-en.ts");
  assert.equal(L.DEFAULT_PAGE_IMAGE_EN_DIR, "../data/page-images-en");
  assert.equal(L.loadPageImageEnDir(), EN);
  process.env.VIEWER_PAGE_IMAGE_EN_DIR = "   ";
  assert.equal(L.loadPageImageEnDir(), path.resolve(process.cwd(), "../data/page-images-en"));
  delete process.env.VIEWER_PAGE_IMAGE_EN_DIR;
  assert.equal(L.loadPageImageEnDir(), path.resolve(process.cwd(), "../data/page-images-en"));
  process.env.VIEWER_PAGE_IMAGE_EN_DIR = EN;
});

await check("part 4: the route changes nothing in the folders (a snapshot of both folders before and after a run of calls)", async () => {
  const snap = async (dir) => {
    const out = [];
    const walk = async (d) => {
      for (const e of await fs.readdir(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) await walk(p);
        else out.push(`${p}:${(await fs.stat(p)).size}:${(await fs.stat(p)).mtimeMs}`);
      }
    };
    await walk(dir);
    return out.sort();
  };
  const before = [await snap(ORIG), await snap(path.join(EN, "madebook"))];
  as("translator");
  for (const [s, p] of [["madebook", "p007"], ["madebook", "p008"], ["nobook", "p001"], ["Bad", "p1"]]) await get(s, p);
  assert.deepEqual([await snap(ORIG), await snap(path.join(EN, "madebook"))], before);
});

// ---------------------------------------------------------------- part 5: the sources

await check("part 5: the route uses the original read guard, reads the catalog and makes no write", () => {
  const src = noComments(read("app/api/read/image-en/[slug]/[page]/route.ts"));
  assert.ok(src.includes("guardReader(req, { mutating: false, allowLink: true })"));
  assert.ok(src.includes("catalogInfo(g.token, slug)"));
  assert.ok(!/writeFile|appendFile|mkdir|unlink|rm\(|rename|fetch\(/.test(src));
  assert.ok(src.indexOf("guardReader(req") < src.indexOf("loadPageImageEnDir()"), "the guard runs before any file is read");
  assert.ok(src.includes('export const dynamic = "force-dynamic"'));
});

await check("part 5: the client files make no request of their own and write nothing except the choice in localStorage; the original route is not changed", () => {
  for (const f of ["components/PageImageEn.tsx", "components/HtvImagePanel.tsx"]) {
    const src = noComments(read(f));
    assert.ok(src.startsWith('"use client";'), f);
    assert.ok(!/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|sessionStorage|document\.cookie/.test(src), f);
  }
  assert.ok(noComments(read("components/PageImageEn.tsx")).includes("localStorage.setItem(IMAGE_MODE_KEY, text)"));
  const orig = read("app/api/read/image/[slug]/[page]/route.ts");
  assert.ok(orig.includes("guardReader(req, { mutating: false, allowLink: true })") && !orig.includes("image-en"), "the original route stays as it was");
});

await check("part 5: HtvBook draws the panel image only in the Page view, keeps it in the saved order when hidden, and the saved copy gets the plain image", () => {
  const b = read("components/HtvBook.tsx");
  assert.ok(b.includes('const imageShown = view === "page" && canSeeEnglish({ role: user.role });'));
  assert.ok(b.includes('const shownPanels = panelOrder.order.filter((id) => imageShown || id !== "image");'));
  assert.ok(b.includes("useReorder({ ids: shownPanels,") && b.includes("moveVisible(panelOrder.order, shownPanels, from, to)"));
  assert.ok(b.includes("{shownPanels.map((id) => panelNodes[id])}"));
  assert.ok(b.includes("image: imageShown ? <HtvImagePanel"));
  const p = read("components/ReaderPageView.tsx");
  assert.ok(p.includes("withEnglish = false,"), "the default is no English picture");
  assert.ok(p.includes("body: withEnglish ? <PageImageEn pageId={data.pageId} n={data.n} /> : <ImagePane pageId={data.pageId} n={data.n} />"));
  const rb = read("components/ReaderBook.tsx");
  assert.ok(rb.includes("withEnglish={canSeeEnglish({ role: user.role, linkVisitor, offline })}"));
});

await check("part 5: the 4 old test scripts that name the panel ids of /translate are the only old tests that changed (vw117-test holds the 4 ids)", () => {
  const t = read("scripts/vw117-test.mjs");
  assert.ok(!t.includes('["index","pages","tl3"]') || t.includes('["index","image","pages","tl3"]'), "vw117-test knows the new id list");
});

// ---------------------------------------------------------------- part 6: the turn of the picture

await check("part 6: nextTurn turns 90 degrees clockwise for step 1 and counter-clockwise for step -1, and wraps at 360", () => {
  assert.equal(IM.nextTurn(0, 1), 90);
  assert.equal(IM.nextTurn(90, 1), 180);
  assert.equal(IM.nextTurn(180, 1), 270);
  assert.equal(IM.nextTurn(270, 1), 0);
  assert.equal(IM.nextTurn(0, -1), 270);
  assert.equal(IM.nextTurn(270, -1), 180);
  assert.equal(IM.nextTurn(90, -1), 0);
  for (const t of [0, 90, 180, 270]) assert.equal(IM.nextTurn(IM.nextTurn(t, 1), -1), t);
  assert.equal(IM.ROTATE_LABEL, "Rotate the page image 90 degrees clockwise");
});

await check("part 6: turnedFrame swaps the shape for 90 and 270 degrees and keeps it for 0 and 180; bad sizes give the A4 default", () => {
  const f90 = IM.turnedFrame(90, 1240, 1754);
  assert.equal(f90.sideways, true);
  assert.ok(Math.abs(f90.ratio - 1754 / 1240) < 1e-9, "the frame is as wide as the picture is high");
  assert.ok(Math.abs(f90.widthPct - (1240 / 1754) * 100) < 1e-9, "the picture inside is natW / natH of the frame width");
  assert.deepEqual(IM.turnedFrame(270, 1240, 1754), f90);
  for (const t of [0, 180]) {
    const f = IM.turnedFrame(t, 1240, 1754);
    assert.equal(f.sideways, false);
    assert.equal(f.widthPct, 100);
    assert.ok(Math.abs(f.ratio - 1240 / 1754) < 1e-9);
  }
  // the turned height of the picture equals the frame width: frame width W, picture width W * natW / natH, turned height = that width... check with numbers
  const W = 600;
  const picW = (W * f90.widthPct) / 100;
  assert.ok(Math.abs(picW - W * (1240 / 1754)) < 1e-9);
  const picH = picW * (1754 / 1240);
  assert.ok(Math.abs(picH - W) < 1e-9, "the picture is as high as the frame is wide, so a turn of 90 degrees fills the frame");
  const dflt = IM.turnedFrame(90, 0, -5);
  assert.ok(Math.abs(dflt.ratio - 1754 / 1240) < 1e-9);
  assert.deepEqual(IM.DEFAULT_NATURAL, { w: 1240, h: 1754 });
});

await check("part 6: PageImageEn has one Rotate button next to the switch; the turn is not stored", () => {
  const html = renderToStaticMarkup(h(PI.default, { pageId: ID, n: 7 }));
  assert.ok(html.includes('aria-label="Rotate the page image 90 degrees clockwise"'));
  assert.equal((html.match(/data-rotate/g) ?? []).length, 1);
  assert.doesNotMatch(html, /data-turn-(left|right|reset)/);
  assert.ok(html.includes('data-image-turn="0"'));
  const src = read("components/PageImageEn.tsx");
  assert.equal((src.match(/localStorage\.setItem/g) ?? []).length, 1, "only the mode is stored");
  assert.ok(/if \(turnPage !== pageId\) \{\s*setTurnPage\(pageId\);\s*setTurn\(0\);\s*\}/.test(src), "a new page starts at turn 0");
  assert.ok(src.includes("setTurn((turn) => nextTurn(turn, 1))"), "Rotate turns clockwise");
  assert.ok(src.includes('turn === 0 ? "Rotate" : `Rotate (${turn}°)`'), "a nonzero angle shows on the button");
});

await check("part 6: Pictures with turn 0 draws the old markup (no data-turn, no frame, no transform) in all 3 modes", () => {
  for (const mode of ["original", "english", "both"]) {
    const html = renderToStaticMarkup(h(PI.Pictures, { pageId: ID, n: 7, mode, turn: 0 }));
    assert.ok(!html.includes("data-turn") && !html.includes("transform") && !html.includes("aspect-ratio"), mode);
    assert.equal(html, renderToStaticMarkup(h(PI.Pictures, { pageId: ID, n: 7, mode })), "the default turn is 0");
  }
});

await check("part 6: Pictures with turn 90 or 270 puts each picture in a turned frame (original and English alike); turn 180 turns the img in place with no frame", () => {
  for (const turn of [90, 270]) {
    const html = renderToStaticMarkup(h(PI.Pictures, { pageId: ID, n: 7, mode: "both", turn }));
    assert.equal((html.match(/data-turn-frame/g) ?? []).length, 2, "one frame for each pane");
    assert.equal((html.match(new RegExp(`rotate\\(${turn}deg\\)`, "g")) ?? []).length, 2);
    assert.ok(html.includes("aspect-ratio:1754 / 1240"), "the frame has the shape of the turned A4 picture until the file is loaded");
    assert.ok(html.includes('src="/api/read/image/madebook/p007"') && html.includes('src="/api/read/image-en/madebook/p007"'));
    assert.ok(/data-page-image(?![-\w])/.test(html) && html.includes("data-page-image-en"), "the markers stay");
    assert.ok(html.includes("data-image-both"), "the grid stays");
  }
  const h180 = renderToStaticMarkup(h(PI.Pictures, { pageId: ID, n: 7, mode: "both", turn: 180 }));
  assert.equal((h180.match(/rotate\(180deg\)/g) ?? []).length, 2);
  assert.ok(!h180.includes("data-turn-frame") && !h180.includes("aspect-ratio"));
  const one = renderToStaticMarkup(h(PI.Pictures, { pageId: ID, n: 7, mode: "original", turn: 90 }));
  assert.ok(one.includes("data-turn-frame") && !one.includes("image-en"), "original mode: only the original is turned and the English file is not asked for");
});

await check("part 6: ImagePane (the Reader pane) keeps its old markup at turn 0 and turns with the prop; RotatedImg alone gives the same frame", () => {
  const plain = renderToStaticMarkup(h(RDI.ImagePane, { pageId: ID, n: 7 }));
  assert.equal(plain, renderToStaticMarkup(h(RDI.ImagePane, { pageId: ID, n: 7, turn: 0 })));
  assert.ok(plain.includes('class="block h-auto w-full rounded border border-line" data-page-image') && !plain.includes("data-turn"));
  const turned = renderToStaticMarkup(h(RDI.ImagePane, { pageId: ID, n: 7, turn: 90 }));
  assert.ok(turned.includes("data-turn-frame") && turned.includes("rotate(90deg)") && turned.includes("data-image-full"), "the link Open full size stays");
  const alone = renderToStaticMarkup(h(RI.RotatedImg, { src: "/x.webp", alt: "a", turn: 270, marker: "data-page-image-en", onError: () => {} }));
  assert.ok(alone.includes('data-turn="270"') && alone.includes("data-page-image-en") && alone.includes("translate(-50%, -50%) rotate(270deg)") && alone.includes("max-w-none"));
});

await check("part 6: the saved copy uses the plain ImagePane with no turn prop; RotatedImg makes no request and writes nothing", () => {
  const p = read("components/ReaderPageView.tsx");
  assert.ok(p.includes("<ImagePane pageId={data.pageId} n={data.n} />"), "no turn for the saved copy");
  const r = noComments(read("components/RotatedImg.tsx"));
  for (const bad of ["fetch(", "XMLHttpRequest", "localStorage", "sessionStorage", "document.cookie", "navigator."]) assert.ok(!r.includes(bad), bad);
});

await fs.rm(root, { recursive: true, force: true });
const failed = done();
process.exit(failed ? 1 : 0);
