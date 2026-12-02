// TR115 (card P54.23): server-free test of the positions sidecar file results/positions_TS_<n>.json in the Viewer.
// Owner design: Q-A 3:170.3 (the Translator command relink-page writes the sidecar, never edits TS_n.json, the Viewer loader reads the sidecar first), 3:176.6 (rows T1 to T4).
//   part 1  lib/positions-sidecar.ts: the merge (listed item replaced, null clears, unlisted item keeps TS_n, no usable sidecar gives the same object, input not changed)
//   part 2  lib/page-overlay-load.ts on a made-up data folder: the overlay of a stage reads the sidecar of THAT stage first; a missing, broken or foreign sidecar changes nothing; nothing is written
//   part 3  the sources: the pure file imports nothing, the loader merges before buildOverlay, the same schema text as the draw program
// Run: cd app && TMPDIR=<unit>/tmp node scripts/tr115-test.mjs. The last line is "<n> passed, <m> failed". No network, no server, no real data.
import assert from "node:assert/strict";
import { existsSync, readFileSync, promises as fs } from "node:fs";
import path from "node:path";
import { checker, installAppHooks, madeUpRoot, snapshot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
if (!process.env.TMPDIR) throw new Error("Set TMPDIR to a folder of the unit.");
installAppHooks(app, "/");
globalThis.fetch = async () => {
  throw new Error("Network is disabled in TR115 tests.");
};
const read = (rel) => readFileSync(path.join(app, rel), "utf8");
const { check, done } = checker();

const SC = await import("../lib/positions-sidecar.ts");
const PO = await import("../lib/page-overlay.ts");

const pts = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y0], [x1, y1]];
const pos = (box) => ({ method: "text_match", ocr_line_id: 1, score: 0.9, box: pts(...box) });
const tsLine = (id, box) => ({ item_id: id, text: "ja", position: box ? pos(box) : null });
const edItem = (id, text, refs, order) => ({ item_id: id, text, ja_refs: refs, order, bad_refs: [] });
const SIZE = { width: 2212, height: 3320 };
const SIDE = {
  schema: "positions-sidecar-v1", stage: 3, turn: 180, ocr_size: [2212, 3320],
  items: { "b/p1/ts3/L01": pos([100, 100, 600, 140]), "b/p1/ts3/L02": pos([100, 150, 600, 190]), "b/p1/ts3/L03": null, "b/p1/ts3/L99": null },
};

// ---------------------------------------------------------------- part 1: the merge

await check("part 1: schema text and file name", () => {
  assert.equal(SC.SIDECAR_SCHEMA, "positions-sidecar-v1");
  assert.deepEqual([0, 1, 2, 3].map(SC.sidecarName), ["positions_TS_0.json", "positions_TS_1.json", "positions_TS_2.json", "positions_TS_3.json"]);
});

await check("part 1: a listed item gets the position of the sidecar, null clears it, an unlisted item keeps TS_n, the input stays", () => {
  const ts = { after_program_step: { lines: [tsLine("b/p1/ts3/L01", [1, 1, 5, 5]), tsLine("b/p1/ts3/L02", null), tsLine("b/p1/ts3/L03", [700, 100, 800, 140]), tsLine("b/p1/ts3/L04", [9, 9, 10, 10])], block_title: [], flag: 7 } };
  const before = JSON.stringify(ts);
  const out = SC.applyPositionsSidecar(ts, SIDE);
  assert.equal(JSON.stringify(ts), before, "the input is not changed");
  assert.notEqual(out, ts);
  const L = out.after_program_step.lines;
  assert.deepEqual(PO.boxOf(L[0].position.box), [100, 100, 600, 140]);
  assert.deepEqual(PO.boxOf(L[1].position.box), [100, 150, 600, 190]);
  assert.equal(L[2].position, null, "listed with null: cleared");
  assert.deepEqual(L[3], ts.after_program_step.lines[3], "not listed: the position of TS_n");
  assert.equal(out.after_program_step.flag, 7);
});

await check("part 1: no usable sidecar gives the same object", () => {
  const ts = { after_program_step: { lines: [tsLine("b/p1/ts3/L01", [1, 1, 5, 5])] } };
  for (const bad of [null, undefined, {}, [], "text", { schema: "other", items: {} }, { schema: SC.SIDECAR_SCHEMA }, { schema: SC.SIDECAR_SCHEMA, items: [] },
    { schema: SC.SIDECAR_SCHEMA, items: { nope: null } }, { schema: SC.SIDECAR_SCHEMA, items: { "b/p1/ts3/L01": "text" } }, { schema: SC.SIDECAR_SCHEMA, items: { "b/p1/ts3/L01": [1, 2] } }]) {
    assert.equal(SC.applyPositionsSidecar(ts, bad), ts, JSON.stringify(bad));
  }
  assert.equal(SC.applyPositionsSidecar(null, SIDE), null);
  assert.equal(SC.applyPositionsSidecar("x", SIDE), "x");
  assert.deepEqual(SC.applyPositionsSidecar({}, SIDE), {});
  assert.equal(SC.applyPositionsSidecar({ other: 1 }, SIDE).other, 1);
});

await check("part 1: the fallback model_result like the pick of the overlay, and a key such as constructor is no item", () => {
  const mr = { model_result: { lines: [tsLine("b/p1/ts3/L02", null)] } };
  const out = SC.applyPositionsSidecar(mr, SIDE);
  assert.deepEqual(PO.boxOf(out.model_result.lines[0].position.box), [100, 150, 600, 190]);
  // The sidecar lists one real item. The page items carry names that an object inherits (not own keys of the sidecar items).
  const side = JSON.parse(JSON.stringify({ schema: SC.SIDECAR_SCHEMA, items: { "b/p1/ts3/L02": pos([1, 1, 5, 5]) } }));
  const only = { after_program_step: { lines: [{ item_id: "__proto__", text: "x", position: null }, { item_id: "constructor", text: "x", position: null }, { item_id: "toString", text: "x", position: null }] } };
  assert.equal(SC.applyPositionsSidecar(only, side), only, "an inherited name is no item of the sidecar: nothing is used, the same object comes back");
  const mixed = { after_program_step: { lines: [{ item_id: "__proto__", text: "x", position: null }, tsLine("b/p1/ts3/L02", null)] } };
  const o2 = SC.applyPositionsSidecar(mixed, side);
  assert.equal(o2.after_program_step.lines[0].position, null, "the inherited name keeps the position of TS_n");
  assert.deepEqual(PO.boxOf(o2.after_program_step.lines[1].position.box), [1, 1, 5, 5]);
});

// ---------------------------------------------------------------- part 2: the loader

const TS_NONE = { after_program_step: { lines: [tsLine("b/p1/ts3/L01", null), tsLine("b/p1/ts3/L02", null), tsLine("b/p1/ts3/L03", null)], block_title: [] } };
const ED = { after_program_step: { lines: [edItem("b/p1/ed3/E1", "alpha beta", ["b/p1/ts3/L01"], 0), edItem("b/p1/ed3/E2", "gamma delta", ["b/p1/ts3/L02"], 1), edItem("b/p1/ed3/E3", "epsilon", ["b/p1/ts3/L03"], 2)] } };

const { root, w } = await madeUpRoot("tr115-");
const RUN = "pilot-run/madebook_p001/20261201T000000Z-r41";
await w(`${RUN}/page/ocr.json`, { width: SIZE.width, height: SIZE.height, lines: [], blocks: [] });
for (const n of [0, 3]) {
  await w(`${RUN}/results/TS_${n}.json`, TS_NONE);
  await w(`${RUN}/results/ED_${n}.json`, ED);
}
const cfg = path.join(root, "..", "tr115-viewer.config.json");
await fs.writeFile(cfg, JSON.stringify({ translatorDataDir: root, translatorConfigDir: path.join(root, "no-config"), monitor: true }));
process.env.VIEWER_CONFIG = cfg;
const LOAD = await import("../lib/page-overlay-load.ts");

await check("part 2: without a sidecar no line has a position and no English item is drawn (the old result)", async () => {
  const o = await LOAD.loadPageOverlays(RUN);
  assert.deepEqual(Object.keys(o).sort(), ["0", "3"]);
  assert.deepEqual(o[3], PO.buildOverlay(3, TS_NONE, ED, SIZE));
  assert.equal(o[3].counts.tsLinesWithPosition, 0);
  assert.equal(o[3].counts.noPosition, 3);
  assert.equal(o[3].regions.length, 0);
});

await check("part 2: the sidecar of stage 3 gives positions to stage 3 only; the overlay equals buildOverlay of the merged TS; nothing is written", async () => {
  await w(`${RUN}/results/positions_TS_3.json`, SIDE);
  const before = await snapshot(root);
  const o = await LOAD.loadPageOverlays(RUN);
  const merged = SC.applyPositionsSidecar(TS_NONE, SIDE);
  assert.deepEqual(o[3], PO.buildOverlay(3, merged, ED, SIZE));
  assert.equal(o[3].counts.tsLinesWithPosition, 2, "L01 and L02 got a box, L03 is listed with null");
  assert.equal(o[3].counts.noPosition, 1);
  assert.ok(o[3].regions.length >= 1);
  assert.equal(o[0].counts.tsLinesWithPosition, 0, "stage 0 has no sidecar of its own");
  assert.deepEqual(await snapshot(root), before);
});

await check("part 2: a sidecar of stage 0 reaches stage 0 and not stage 3", async () => {
  await fs.rm(path.join(root, RUN, "results", "positions_TS_3.json"));
  await w(`${RUN}/results/positions_TS_0.json`, { ...SIDE, stage: 0 });
  const o = await LOAD.loadPageOverlays(RUN);
  assert.equal(o[0].counts.tsLinesWithPosition, 2);
  assert.equal(o[3].counts.tsLinesWithPosition, 0);
});

await check("part 2: a broken file, a foreign schema and a sidecar with no usable item change nothing", async () => {
  await fs.rm(path.join(root, RUN, "results", "positions_TS_0.json"));
  const plain = await LOAD.loadPageOverlays(RUN);
  for (const bad of ["{not json", JSON.stringify({ schema: "other", items: SIDE.items }), JSON.stringify({ schema: SC.SIDECAR_SCHEMA, items: { nope: null } }), "null", "[]"]) {
    await w(`${RUN}/results/positions_TS_3.json`, bad);
    assert.deepEqual(await LOAD.loadPageOverlays(RUN), plain, bad);
  }
  await fs.rm(path.join(root, RUN, "results", "positions_TS_3.json"));
});

await check("part 2: a stage with a sidecar but no ED_n has no overlay (the old rule stays)", async () => {
  await w(`${RUN}/results/TS_2.json`, TS_NONE);
  await w(`${RUN}/results/positions_TS_2.json`, { ...SIDE, stage: 2 });
  const o = await LOAD.loadPageOverlays(RUN);
  assert.deepEqual(Object.keys(o).sort(), ["0", "3"]);
});

// ---------------------------------------------------------------- part 3: the sources

await check("part 3: the pure file imports nothing and has no write, no network", () => {
  const src = read("lib/positions-sidecar.ts");
  assert.equal(/^\s*import\s/m.test(src), false, "no import");
  assert.equal(/\bfetch\(|writeFile|appendFile|unlink|process\.env/.test(src), false);
});

await check("part 3: the loader reads the sidecar of the same stage and merges before buildOverlay; the draw program has the same schema text", () => {
  const src = read("lib/page-overlay-load.ts");
  assert.ok(src.includes("applyPositionsSidecar(ts, await readJson<J>(`${runRel}/results/${sidecarName(n)}`))"));
  assert.ok(src.indexOf("applyPositionsSidecar(") < src.indexOf("buildOverlay(n,") || src.includes("buildOverlay(n, applyPositionsSidecar("));
  assert.equal(/writeFile|appendFile|unlink/.test(src), false, "the loader stays read only");
  const py = path.join(app, "..", "data", "scripts", "page-images-en", "draw_english.py");
  assert.ok(existsSync(py), "the draw program is next to the app: " + py);
  assert.ok(readFileSync(py, "utf8").includes(`SIDECAR_SCHEMA = "${SC.SIDECAR_SCHEMA}"`));
});

done();
