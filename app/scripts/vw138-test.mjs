// VW138 (card P54.17): server-free test of the English layer on the page image of the Monitor page view /page/<book>/<page>.
// Owner design: Q-A 3:168.1 (overlay in the browser, colour read from the image), 3:168.2 (staff screens first), 3:168.3 rows 1 to 4 (no position, overflow, vertical, switch).
// Algorithm: the prototype /Users/nghiango-mbp/projects/kendo-translation/tools/aki-main/box-position-proto/render.py (Q-A 3:166.5).
//   part 1  lib/page-overlay.ts: text regions from made-up TS_n and ED_n (chains, groups, split, tall, partial, no position, bad data)
//   part 2  lib/overlay-fit.ts: wrap, fit, the page-common size, overflow, the turned region (fake measure function)
//   part 3  lib/overlay-colour.ts: the ring strips, the median, the ink colour
//   part 4  lib/overlay-layout.ts: the numbers of the layer (turned geometry, frame, paper colour) and components/OverlayLayer.tsx
//   part 5  components/PageOverlayImage.tsx on the server: the switch, the plain image without an overlay, the count line
//   part 6  lib/page-overlay-load.ts and the real page route on a made-up data folder (read only)
//   part 7  the sources: no network, no write, the pure files import nothing, the page view keeps the choice of the language
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw138-test.mjs. The last line is "<n> passed, <m> failed". No network, no server, no real data.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, promises as fs } from "node:fs";
import path from "node:path";
import { checker, installAppHooks, madeUpRoot, snapshot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
if (!process.env.TMPDIR) throw new Error("Set TMPDIR to a folder of the unit.");
installAppHooks(app, "/");
globalThis.fetch = async () => {
  throw new Error("Network is disabled in VW138 tests.");
};
const read = (rel) => readFileSync(path.join(app, rel), "utf8");
const req = createRequire(path.join(app, "package.json"));
const { createElement: h } = req("react");
const { renderToStaticMarkup } = req("react-dom/server");
const { check, done } = checker();

const PO = await import("../lib/page-overlay.ts");
const FIT = await import("../lib/overlay-fit.ts");
const COL = await import("../lib/overlay-colour.ts");
const LAY = await import("../lib/overlay-layout.ts");
const OL = await import("../components/OverlayLayer.tsx");
const POI = await import("../components/PageOverlayImage.tsx");

const pts = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y0], [x1, y1]];
const tsLine = (id, box) => ({ item_id: id, text: "ja", position: box ? { method: "text_match", ocr_line_id: "o" + id, score: 1, box: pts(...box) } : null });
const edItem = (id, text, refs, order) => ({ item_id: id, text, ja_refs: refs, order, bad_refs: [] });
const SIZE = { width: 2212, height: 3320 };

// One made-up stage. Thickness of the Japanese lines: 40 px, so two lines closer than 100 px join.
const TS = {
  after_program_step: {
    lines: [
      tsLine("b/p1/ts3/L01", [100, 100, 600, 140]),
      tsLine("b/p1/ts3/L02", [100, 150, 600, 190]),
      tsLine("b/p1/ts3/L03", [100, 1000, 600, 1040]),
      tsLine("b/p1/ts3/L04", null),
      tsLine("b/p1/ts3/L05", [1500, 100, 1540, 500]),
      { item_id: "b/p1/ts3/L06", text: "ja", position: { box: [[1, 2], [3]] } }, // a broken box
    ],
    block_title: [tsLine("b/p1/ts3/T01", [700, 300, 900, 340])],
  },
};
const ED = {
  after_program_step: {
    lines: [
      edItem("b/p1/ed3/E1", "alpha beta gamma delta", ["b/p1/ts3/L01", "b/p1/ts3/L02"], 1),
      edItem("b/p1/ed3/E2", "epsilon zeta", ["b/p1/ts3/L02", "b/p1/ts3/L03"], 0),
      edItem("b/p1/ed3/E3", "single words here", ["b/p1/ts3/L04"], 2),
      edItem("b/p1/ed3/E4", "tall text", ["b/p1/ts3/L05"], 3),
      edItem("b/p1/ed3/E5", "partial text", ["b/p1/ts3/T01", "b/p1/ts3/L06"], 4),
      edItem("b/p1/ed3/E6", "   ", ["b/p1/ts3/L01"], 5), // blank text: not an item
      edItem("b/p1/ed3/E7", "no refs at all", [], 6),
    ],
  },
};

// ---------------------------------------------------------------- part 1: the text regions

await check("part 1: boxOf takes 4 corner points; bad points give null; median and half-to-even rounding like the prototype language", () => {
  assert.deepEqual(PO.boxOf(pts(5, 6, 20, 30)), [5, 6, 20, 30]);
  assert.equal(PO.boxOf([[1, 2], [3]]), null);
  assert.equal(PO.boxOf(null), null);
  assert.equal(PO.boxOf([[1, 2], [3, 4], [5, 6]]), null);
  assert.equal(PO.median([3, 1, 2]), 2);
  assert.equal(PO.median([1, 2, 3, 4]), 2.5);
  assert.equal(PO.median([]), 0);
  assert.deepEqual([0.5, 1.5, 2.5, 3.5, 2.4, 2.6].map(PO.roundHalfEven), [0, 2, 2, 4, 2, 3]);
});

await check("part 1: rectangles that touch join into one group through a third one; a gap above GAP times the thickness does not join", () => {
  const a = [0, 0, 100, 40];
  const b = [0, 90, 100, 130]; // gap 50 below pad 100 (thick 40 x 2.5)
  const c = [0, 215, 100, 255]; // gap 85 from b: touches b, not a (gap 175)
  const g = PO.groupsOf([a, b, c]);
  assert.equal(g.groups.length, 1);
  assert.equal(g.thick, 40);
  assert.equal(PO.groupsOf([a, [0, 400, 100, 440]]).groups.length, 2);
  assert.deepEqual(PO.unionOf([a, b, c]), [0, 0, 100, 255]);
});

await check("part 1: isTall is true above 1.5 times the width, false at exactly 1.5", () => {
  assert.equal(PO.isTall([0, 0, 40, 61]), true);
  assert.equal(PO.isTall([0, 0, 40, 60]), false);
  assert.equal(PO.isTall([0, 0, 400, 40]), false);
});

await check("part 1: chunksOf cuts the words by the area of the regions and the last region takes the rest", () => {
  const words = "a b c d e f".split(" ");
  assert.deepEqual(PO.chunksOf(words, [[0, 0, 500, 90], [0, 0, 500, 40]]), ["a b c d", "e f"]);
  assert.deepEqual(PO.chunksOf(["x"], [[0, 0, 10, 10], [0, 0, 10, 10]]), ["", "x"]); // 0.5 rounds to 0 (half to even), the last takes the rest
  assert.deepEqual(PO.chunksOf([], [[0, 0, 10, 10]]), [""]);
});

const OV = PO.buildOverlay(3, TS, ED, SIZE);

await check("part 1: counts of the made-up stage (chains, no position, partial, split, regions)", () => {
  assert.deepEqual(OV.counts, { tsLines: 6, tsLinesWithPosition: 4, enItems: 6, chains: 5, drawnItems: 4, noPosition: 2, partial: 1, split: 1, regions: 4 });
  assert.deepEqual(OV.noPositionIds, ["b/p1/ed3/E3", "b/p1/ed3/E7"]);
  assert.equal(OV.stage, 3);
  assert.equal(OV.width, 2212);
});

await check("part 1: two items that share a line are one chain: the text is joined by the order key, the regions split by the area", () => {
  const r = OV.regions.filter((x) => x.chain === 0);
  assert.equal(r.length, 2, "the line L03 is far away, so 2 groups");
  assert.deepEqual(r[0].box, [100, 100, 600, 190]);
  assert.deepEqual(r[1].box, [100, 1000, 600, 1040]);
  assert.equal(r[0].text, "epsilon zeta alpha beta");
  assert.equal(r[1].text, "gamma delta");
  assert.equal(OV.chainTexts[0], "epsilon zeta alpha beta gamma delta");
  assert.equal(r[0].ja.length, 2);
  assert.equal(r[1].ja.length, 1);
  assert.equal(r[0].thick, 40);
});

await check("part 1: a tall group is marked tall; a partial chain is drawn with the lines that have a position", () => {
  const tall = OV.regions.find((x) => OV.chainTexts[x.chain] === "tall text");
  assert.equal(tall.tall, true);
  assert.deepEqual(tall.box, [1500, 100, 1540, 500]);
  const part = OV.regions.find((x) => OV.chainTexts[x.chain] === "partial text");
  assert.deepEqual(part.box, [700, 300, 900, 340]);
  assert.equal(part.tall, false);
});

await check("part 1: no data, a missing after_program_step and a broken shape give an overlay with no region and no throw", () => {
  const none = PO.buildOverlay(0, null, null, SIZE);
  assert.deepEqual(none.regions, []);
  assert.equal(none.counts.enItems, 0);
  const fallback = PO.buildOverlay(1, { model_result: { lines: [tsLine("x/ts1/L01", [1, 1, 50, 20])] } }, { model_result: { lines: [edItem("x/ed1/E1", "hello", ["x/ts1/L01"], 0)] } }, SIZE);
  assert.equal(fallback.counts.drawnItems, 1, "model_result is read like lib/page.ts pickParts");
  const odd = PO.buildOverlay(2, { after_program_step: { lines: "no list", block_title: [null, 5, "x"] } }, { after_program_step: { lines: [{ text: 5 }, { text: "ok", ja_refs: "no" }] } }, SIZE);
  assert.equal(odd.counts.noPosition, 1);
  assert.equal(odd.regions.length, 0);
});

// ---------------------------------------------------------------- part 2: the fit

const measure = (t, px) => t.length * px * 0.5; // a made-up font: every character is half the size wide

await check("part 2: wrapWords wraps by words, cuts a word that is too wide by characters, and ends at width 0", () => {
  assert.deepEqual(FIT.wrapWords("aaa bbb ccc", measure, 2, 8), ["aaa bbb", "ccc"]);
  assert.deepEqual(FIT.wrapWords("abcdefghij", measure, 2, 4), ["abcd", "efgh", "ij"]);
  assert.deepEqual(FIT.wrapWords("ab cd", measure, 2, 0), ["a", "b", "c", "d"]);
  assert.deepEqual(FIT.wrapWords("   ", measure, 2, 10), []);
});

await check("part 2: fitText takes the largest size that fits (checked against a brute-force search), and fails to the smallest size", () => {
  const cases = [["aaaa bbbb cccc dddd", 50, 40, 4, 20], ["one two three four five six seven", 80, 60, 5, 30], ["x", 30, 30, 4, 60]];
  for (const [text, w, hgt, lo, hi] of cases) {
    const f = FIT.fitText(text, w, hgt, lo, hi, measure);
    let best = null;
    for (let s = Math.ceil(lo); s <= hi; s++) if (FIT.wrapWords(text, measure, s, w).length * s * 1.2 <= hgt) best = s;
    assert.equal(f.ok, true);
    assert.equal(f.size, best, text);
    assert.ok(f.lines.length * f.size * 1.2 <= hgt);
  }
  const bad = FIT.fitText("aaaa bbbb cccc dddd", 50, 5, 4.2, 20, measure);
  assert.equal(bad.ok, false);
  assert.equal(bad.size, 5, "the smallest whole size above the minimum");
  assert.ok(bad.lines.length > 0);
});

await check("part 2: the smallest size is 6 pt on an A4 width: 22.3 px on a 2212 px wide page, and toPoints reverses it", () => {
  assert.ok(Math.abs(FIT.minPx(2212) - 22.297) < 0.01, String(FIT.minPx(2212)));
  assert.ok(Math.abs(FIT.toPoints(FIT.minPx(2212), 2212) - 6) < 1e-9);
  assert.ok(Math.abs(FIT.A4_WIDTH_PT - 595.2756) < 0.001);
});

const manual = (regions, chainTexts) => ({ stage: 3, width: 2212, height: 3320, regions, chainTexts, counts: { regions: regions.length }, noPositionIds: [] });
const reg = (chain, box, text, thick = 40, tall = false) => ({ chain, box, ja: [box], thick, text, tall });

await check("part 2: placeRegions: a roomy region is capped by the page-common size, a tight one keeps its smaller size, a full one overflows, an empty one is null", () => {
  const roomy1 = reg(0, [0, 0, 2000, 400], "aa bb cc dd", 40); // fits at the cap 46
  const roomy2 = reg(1, [0, 500, 2000, 900], "aa bb cc dd", 30); // cap 34.5
  const tight = reg(2, [0, 1000, 100, 1200], "aa bb cc dd ee ff gg hh", 40); // forced to a small size
  const full = reg(3, [0, 1300, 30, 1320], "this text cannot fit here at all", 40);
  const empty = reg(4, [0, 1400, 100, 1440], "", 40);
  const ov = manual([roomy1, roomy2, tight, full, empty], ["a", "b", "c", "d", "e"]);
  const p = FIT.placeRegions(ov, measure);
  assert.equal(p.placed.length, 5);
  assert.equal(p.placed[4], null);
  const lo = Math.ceil(FIT.minPx(2212));
  assert.ok(p.placed[0].ok && p.placed[1].ok && p.placed[2].ok);
  assert.equal(p.placed[3].ok, false);
  assert.equal(p.placed[3].size, lo, "an overflow keeps the smallest size");
  assert.ok(p.commonPx !== null && p.commonPx >= lo);
  for (const q of p.placed.slice(0, 3)) assert.ok(q.size >= lo && q.size <= Math.max(lo, p.commonPx), "never above the common size");
  assert.ok(p.placed[0].size >= p.placed[2].size, "the tight region is not larger than the roomy one");
  assert.equal(p.overflowChains, 1);
  assert.ok(p.smallestPt !== null && p.smallestPt <= p.medianPt);
});

await check("part 2: a tall region swaps width and height for the fit and says turned; two regions of one chain with no fit count as one overflow chain", () => {
  const tallR = reg(0, [0, 0, 100, 600], "aa bb cc dd ee ff", 40, true);
  const a = reg(1, [0, 700, 30, 720], "does not fit anywhere", 40);
  const b = reg(1, [0, 800, 30, 820], "also does not fit here", 40);
  const p = FIT.placeRegions(manual([tallR, a, b], ["t", "x"]), measure);
  assert.equal(p.placed[0].turned, true);
  assert.equal(p.placed[0].w, 600, "the width of the text area is the height of the region");
  assert.equal(p.placed[0].h, 100);
  assert.equal(p.placed[1].turned, false);
  assert.equal(p.overflowChains, 1);
});

await check("part 2: the whole stage of part 1 places with a fake measure and never throws; the region count matches", () => {
  const p = FIT.placeRegions(OV, measure);
  assert.equal(p.placed.length, OV.regions.length);
  assert.equal(p.placed.filter(Boolean).length, OV.regions.filter((r) => r.text).length);
});

// ---------------------------------------------------------------- part 3: the colour

await check("part 3: ringStrips gives the top, bottom, left and right strips; at the page edge an empty strip is left out", () => {
  const s = COL.ringStrips([100, 100, 200, 140], 12, 2, 1000, 1000);
  assert.deepEqual(s, [
    { x: 88, y: 88, w: 124, h: 10 },
    { x: 88, y: 142, w: 124, h: 10 },
    { x: 88, y: 98, w: 10, h: 44 },
    { x: 202, y: 98, w: 10, h: 44 },
  ]);
  const edge = COL.ringStrips([0, 0, 50, 20], 12, 2, 1000, 1000);
  assert.equal(edge.length, 2, "the top and the left strip have no pixel at the page edge");
  assert.deepEqual(COL.ringStrips([0, 0, 1000, 1000], 12, 2, 1000, 1000), []);
});

await check("part 3: medianRgb takes the median of each channel (odd and even count, cut to a whole number); no pixel gives null", () => {
  const px = (r, g, b) => [r, g, b, 255];
  assert.deepEqual(COL.medianRgb([[...px(10, 20, 30), ...px(30, 40, 50), ...px(250, 250, 250)]]), [30, 40, 50]);
  assert.deepEqual(COL.medianRgb([[...px(10, 10, 10), ...px(21, 21, 21)], [...px(250, 250, 250), ...px(251, 251, 251)]]), [135, 135, 135], "(21 + 250) / 2 = 135.5 cut to 135");
  assert.equal(COL.medianRgb([]), null);
  assert.equal(COL.medianRgb([[]]), null);
});

await check("part 3: ink is black on a light colour and white on a dark one; the paper colour is light", () => {
  assert.equal(COL.inkFor([250, 250, 250]), "#000000");
  assert.equal(COL.inkFor([20, 20, 40]), "#ffffff");
  assert.equal(COL.inkFor(COL.PAPER), "#000000");
  assert.equal(COL.cssRgb([1, 2, 3]), "rgb(1, 2, 3)");
});

// ---------------------------------------------------------------- part 4: the layer

await check("part 4: a turned region: the inner box lands exactly on the region and the first line is at the right side", () => {
  const ov = manual([reg(0, [1500, 100, 1600, 700], "aa bb cc", 40, true)], ["aa bb cc"]);
  const pl = FIT.placeRegions(ov, measure);
  const m = LAY.assembleLayer(ov, pl, null);
  const t = m.regions[0].text;
  assert.equal(t.turned, true);
  assert.equal(m.regions[0].width, 100);
  assert.equal(m.regions[0].height, 600);
  // CSS rotate(90deg) about the top left corner of the inner box at (t.left, t.top): the point (u, v) goes to (left - v, top + u).
  const corner = (u, v) => ({ x: t.left - v, y: t.top + u });
  const c = [corner(0, 0), corner(t.width, 0), corner(0, t.height), corner(t.width, t.height)];
  assert.equal(Math.min(...c.map((p) => p.x)), 0);
  assert.equal(Math.max(...c.map((p) => p.x)), 100);
  assert.equal(Math.min(...c.map((p) => p.y)), 0);
  assert.equal(Math.max(...c.map((p) => p.y)), 600);
  assert.deepEqual(LAY.turnedPoint(100, 5, 10), { x: 90, y: 5 }, "the top of the text (v = 10) is near the right edge");
});

await check("part 4: an overflow region has a red frame and the overflow flag; a fitting region has none; every region carries the whole chain text as title", () => {
  const ov = manual([reg(0, [0, 0, 2000, 400], "aa bb", 40), reg(1, [0, 500, 30, 520], "this cannot fit here at all", 40)], ["whole one", "whole two"]);
  const m = LAY.assembleLayer(ov, FIT.placeRegions(ov, measure), null);
  assert.equal(m.regions[0].frame, 0);
  assert.equal(m.regions[0].overflow, false);
  assert.equal(m.regions[1].overflow, true);
  assert.equal(m.regions[1].frame, 3, "2212 / 700 rounds to 3");
  assert.deepEqual(m.regions.map((r) => r.title), ["whole one", "whole two"]);
  assert.equal(m.overflowChains, 1);
});

await check("part 4: without colours every rectangle gets the paper colour; with colours the ring colour and a matching ink", () => {
  const ov = manual([{ ...reg(0, [10, 20, 210, 60], "aa bb", 40), ja: [[10, 20, 100, 60], [110, 20, 210, 60]] }], ["aa bb"]);
  const pl = FIT.placeRegions(ov, measure);
  const paper = LAY.assembleLayer(ov, pl, null);
  assert.equal(paper.regions[0].background, COL.cssRgb(COL.PAPER));
  assert.deepEqual(paper.ja.map((j) => j.background), [COL.cssRgb(COL.PAPER), COL.cssRgb(COL.PAPER)]);
  const col = LAY.assembleLayer(ov, pl, { regions: [[20, 20, 40]], ja: [[[200, 10, 10], [10, 200, 10]]] });
  assert.equal(col.regions[0].background, "rgb(20, 20, 40)");
  assert.equal(col.regions[0].color, "#ffffff");
  assert.deepEqual(col.ja.map((j) => j.background), ["rgb(200, 10, 10)", "rgb(10, 200, 10)"]);
  assert.deepEqual([col.ja[0].left, col.ja[0].top, col.ja[0].width, col.ja[0].height], [9, 19, 92, 42], "a Japanese rectangle is painted with 1 px more on each side");
});

await check("part 4: the line under the page: singular and plural", () => {
  assert.equal(LAY.noPositionText(1), "1 English item has no place on this page.");
  assert.equal(LAY.noPositionText(26), "26 English items have no place on this page.");
});

await check("part 4: OverlayLayer draws one box for each region and Japanese rectangle, the lines with white-space pre, the red frame, the turned inner box", () => {
  const ov = manual([reg(0, [0, 0, 2000, 400], "aa bb", 40), reg(1, [0, 500, 30, 520], "this cannot fit here at all", 40), reg(2, [1500, 100, 1600, 700], "aa bb cc", 40, true)], ["w1", "w2", "w3"]);
  const m = LAY.assembleLayer(ov, FIT.placeRegions(ov, measure), null);
  const html = renderToStaticMarkup(h(OL.default, { model: m, width: 2212, height: 3320 }));
  assert.equal((html.match(/data-overlay-region/g) ?? []).length, 3);
  assert.equal((html.match(/data-overlay-ja/g) ?? []).length, 3);
  assert.equal((html.match(/data-overlay-frame-red/g) ?? []).length, 1);
  assert.ok(html.includes("white-space:pre"));
  assert.ok(html.includes("rotate(90deg)") && html.includes('data-turned="true"'));
  assert.ok(html.includes('title="w1"') && html.includes('data-overflow="true"'));
  assert.ok(html.includes('aria-hidden="true"'));
});

// ---------------------------------------------------------------- part 5: the component on the server

const IMG = "/api/file?path=pilot-run%2Fmadebook_p001%2Fcache%2Fpage.jpeg";
const render = (props) => renderToStaticMarkup(h(POI.default, { src: IMG, alt: "Scan of a made-up page", lang: "ja", onLang() {}, ...props }));

await check("part 5: with an overlay the switch shows Japanese (pressed) and English, the plain image is there, no English layer yet, and the count line shows", () => {
  const html = render({ overlay: OV });
  assert.ok(html.includes("data-overlay-switch"));
  assert.ok(/<button[^>]*aria-pressed="true"[^>]*>Japanese<\/button>/.test(html));
  assert.ok(/<button[^>]*aria-pressed="false"[^>]*>English<\/button>/.test(html));
  assert.ok(html.includes(`src="${IMG}"`));
  assert.ok(html.includes('width="2212"') && html.includes('height="3320"'));
  assert.ok(!html.includes("data-overlay-layer"));
  assert.ok(html.includes("2 English items have no place on this page."));
  assert.ok(!html.includes("data-overlay-none"));
});

await check("part 5: the English choice is pressed in English mode; the layer needs the loaded image, so the server render has none", () => {
  const html = render({ overlay: OV, lang: "en" });
  assert.ok(/<button[^>]*aria-pressed="true"[^>]*>English<\/button>/.test(html));
  assert.ok(!html.includes("data-overlay-layer"));
});

await check("part 5: no item without a position: no count line", () => {
  const ok = PO.buildOverlay(3, TS, { after_program_step: { lines: [edItem("e", "words here", ["b/p1/ts3/L01"], 0)] } }, SIZE);
  assert.equal(ok.counts.noPosition, 0);
  assert.ok(!render({ overlay: ok }).includes("data-overlay-nopos"));
});

await check("part 5: without an overlay the component shows the plain image and a short note, and no switch", () => {
  const html = render({ overlay: null });
  assert.ok(html.includes(`src="${IMG}"`) && html.includes('class="w-full"'));
  assert.ok(html.includes("data-overlay-none"));
  assert.ok(!html.includes("data-overlay-switch"));
});

// ---------------------------------------------------------------- part 6: the loader and the page route

const { root, w } = await madeUpRoot("vw138-");
const RUN = "pilot-run/madebook_p001/20261201T000000Z-r41";
await w(`${RUN}/page/ocr.json`, { width: 2212, height: 3320, lines: [], blocks: [] });
await w(`${RUN}/page/page.json`, { page_id: "madebook/p001", kind: "book", image: "data/pilot-run/cache/page-images/madebook/page_001.jpeg" });
await w("pilot-run/cache/page-images/madebook/page_001.jpeg", "not a real image");
await w(`${RUN}/summary.json`, { status: "accepted" });
for (const n of [0, 2, 3]) await w(`${RUN}/results/TS_${n}.json`, { after_program_step: TS.after_program_step });
for (const n of [0, 3]) await w(`${RUN}/results/ED_${n}.json`, { model_result: {}, after_program_step: ED.after_program_step });
await w("pilot-run/madebook_p002/20261201T000000Z-r41/page/page.json", { image: "data/pilot-run/cache/page-images/madebook/page_002.jpeg" });
// Page 2 has good TS_3 and ED_3 but no usable ocr.json: only the size check of the loader keeps it from giving an overlay.
await w("pilot-run/madebook_p002/20261201T000000Z-r41/results/TS_3.json", { after_program_step: TS.after_program_step });
await w("pilot-run/madebook_p002/20261201T000000Z-r41/results/ED_3.json", { after_program_step: ED.after_program_step });
const cfg = path.join(root, "..", "vw138-viewer.config.json");
await fs.writeFile(cfg, JSON.stringify({ translatorDataDir: root, translatorConfigDir: path.join(root, "no-config"), monitor: true }));
process.env.VIEWER_CONFIG = cfg;
const LOAD = await import("../lib/page-overlay-load.ts");

await check("part 6: loadPageOverlays gives a stage only when it has both TS_n and ED_n; the numbers equal buildOverlay; nothing is written", async () => {
  const before = await snapshot(root);
  const o = await LOAD.loadPageOverlays(RUN);
  assert.deepEqual(Object.keys(o).sort(), ["0", "3"], "stage 2 has no ED_2, stage 1 has no files");
  assert.deepEqual(o[3], PO.buildOverlay(3, TS, ED, SIZE));
  assert.equal(o[3].counts.regions, 4);
  assert.deepEqual(await snapshot(root), before);
});

await check("part 6: no usable ocr.json (missing, or no width and height) gives no overlay at all", async () => {
  assert.deepEqual(await LOAD.loadPageOverlays("pilot-run/madebook_p002/20261201T000000Z-r41"), {});
  const dir = "pilot-run/madebook_p002/20261201T000000Z-r41";
  // Each bad size alone: zero width, negative height, a text, a missing key.
  for (const bad of [{ width: 0, height: 3320 }, { width: 2212, height: -5 }, { width: "x", height: 3320 }, { height: 3320 }, { width: 2212 }]) {
    await w(`${dir}/page/ocr.json`, bad);
    assert.deepEqual(await LOAD.loadPageOverlays(dir), {}, JSON.stringify(bad));
  }
});

const Route = await import("../app/page/[slug]/[page]/page.tsx");

await check("part 6: the page route passes the overlays of the run to the page view; a page with no image file gets none", async () => {
  const el = await Route.default({ params: Promise.resolve({ slug: "madebook", page: "p001" }), searchParams: Promise.resolve({}) });
  assert.deepEqual(Object.keys(el.props.overlays).sort(), ["0", "3"]);
  assert.equal(el.props.overlays[3].counts.drawnItems, 4);
  assert.ok(el.props.data.imagePath);
  await fs.rm(path.join(root, "pilot-run/cache/page-images/madebook/page_001.jpeg"));
  const el2 = await Route.default({ params: Promise.resolve({ slug: "madebook", page: "p001" }), searchParams: Promise.resolve({}) });
  assert.equal(el2.props.data.imagePath, null);
  assert.deepEqual(el2.props.overlays, {});
});

// ---------------------------------------------------------------- part 7: the sources

const PURE = ["lib/page-overlay.ts", "lib/overlay-fit.ts", "lib/overlay-colour.ts", "lib/overlay-layout.ts"];

await check("part 7: the four pure files import only each other (no server, no browser, no node module) and have no write, fetch or storage call", () => {
  for (const f of PURE) {
    const src = read(f);
    for (const m of src.matchAll(/^import\s+(?:type\s+)?[^;]*?from\s+"([^"]+)"/gm)) assert.ok(m[1].startsWith("./"), `${f} imports ${m[1]}`);
    assert.ok(!/\b(fetch|localStorage|sessionStorage|document|window|writeFile|appendFile|XMLHttpRequest)\b/.test(src.replace(/\/\/.*$/gm, "")), `${f} uses a browser or write call`);
  }
});

await check("part 7: the loader imports server-only and reads only; the component makes no request and keeps all the work in the browser", () => {
  const l = read("lib/page-overlay-load.ts");
  assert.ok(l.startsWith('import "server-only";'));
  assert.ok(!/writeFile|appendFile|mkdir|rm\(|unlink|rename/.test(l));
  const c = read("components/PageOverlayImage.tsx");
  assert.ok(c.startsWith('"use client";'));
  assert.ok(!/\bfetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|WebSocket/.test(c));
  assert.ok(c.includes("makeMeasure()") && c.includes("readColours(overlay, img)"), "the colour and the size come from the browser helpers");
  const b = read("lib/overlay-browser.ts");
  assert.ok(b.includes("getImageData") && b.includes("measureText"));
  for (const m of b.matchAll(/^import\s+(?:type\s+)?[^;]*?from\s+"([^"]+)"/gm)) assert.ok(m[1].startsWith("./"), `overlay-browser imports ${m[1]}`);
  assert.ok(!/\bfetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|WebSocket|writeFile/.test(b));
  assert.ok(!read("components/OverlayLayer.tsx").includes("use client"), "the layer has no state, so a server test can render it");
});

await check("part 7: the page view keeps the language choice in PageView (so it stays across stage tabs) and gives the overlay of the selected stage", () => {
  const p = read("components/PageView.tsx");
  assert.ok(p.includes('const [imageLang, setImageLang] = useState<OverlayLang>("ja");'));
  assert.ok(p.includes("overlay={overlays?.[stage] ?? null}") && p.includes("lang={imageLang}") && p.includes("onLang={setImageLang}"));
  assert.ok(!p.includes('className="w-full" />'), "the plain image tag moved into PageOverlayImage");
  const r = read("app/page/[slug]/[page]/page.tsx");
  assert.ok(r.indexOf("await requireMonitor()") < r.indexOf("loadPageOverlays("), "the monitor gate stays first");
  assert.ok(r.includes("data.imagePath ? await loadPageOverlays(data.runRel) : {}"));
});

const failed = done();
process.exit(failed ? 1 : 0);
