// VW143 (round 133, plan P72): server-free tests of the list of models that the run sends alone (NO_EFFORT_MODELS in lib/model-efforts.ts).
// Owner words (chat 2026-12-03 00:24 PST): "also we need to change all gemini antigravity model (3.8) to hydrogen 4 (same thinking effort). The 3.8 is completely deprecated".
// Owner picks: Q-A 3:186.2 (model id google/antigravity-gemini-4-hydrogen-high, variant "default"), 3:186.5 "Viewer list now, launcher later", 3:186.6 "Swap 3.8 for hydrogen 4".
//   part 1  the 4 Antigravity Hydrogen ids have no effort choice (the effort is part of the id), the old 2 ids stay, other ids are unchanged
//   part 2  with a list of oc2 (made up): the menu stays "no effort choice" for these ids, and a stored effort resets to "default" on a change to them
//   part 3  the real list file (when it exists): the 4 ids are in it with no variants, the 3.8 ids are out, the model of the new book files is in it
//   part 4  the source: the 4 ids are named once each in lib/model-efforts.ts
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw143-test.mjs. The last line is "<n> passed, <m> failed". No server, no network, no write.
// The real list <V2>/data/oc2-models.json is git-ignored. When the file is missing, part 3 prints "skipped" and counts as passed.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app, "/monitor/ki_breath_full_clean");
globalThis.fetch = async () => { throw new Error("Network is disabled in VW143 tests."); };
const { check, done } = checker();

const E = await import("../lib/model-efforts.ts");
const EF = await import("../lib/oc2-efforts.ts");
const R = await import("../lib/oc2-models-rules.ts");
const S = await import("../lib/settings-schema.ts");

const HYDROGEN = ["low", "medium", "high", "xhigh"].map((e) => `google/antigravity-gemini-4-hydrogen-${e}`);
const OLD_IDS = ["google/antigravity-gemini-3.8-flash-high", "gemini-web/4-hydrogen"];

// ---------------------------------------------------------------- part 1
await check("part 1: the set holds the 4 hydrogen ids and the 2 old ids, and nothing else", () => {
  assert.deepEqual([...E.NO_EFFORT_MODELS].sort(), [...OLD_IDS, ...HYDROGEN].sort());
});
await check("part 1: each hydrogen id gives no efforts and no menu items (table rule, any stored value)", () => {
  for (const id of HYDROGEN) {
    assert.deepEqual(E.effortsOf(id), [], id);
    assert.deepEqual(E.effortsOf(id, ["low", "high"]), [], id);
    assert.deepEqual(E.effortItems(id, "default"), [], id);
    assert.deepEqual(E.effortItems(id, "high", ["high"]), [], id);
  }
});
await check("part 1: the old ids still give no efforts (the history rows and unit VW123 keep their meaning)", () => {
  for (const id of OLD_IDS) assert.deepEqual(E.effortsOf(id), [], id);
});
await check("part 1: ids outside the set keep their efforts (Gemini 4 Hydrogen of the Google API, Gemini web neighbors, the Antigravity GPT-OSS id)", () => {
  assert.deepEqual(E.effortsOf("google/gemini-4-hydrogen"), ["low", "medium", "high"]);
  assert.deepEqual(E.effortsOf("google/antigravity-gpt-oss-120b-medium"), ["low", "medium", "high"]);
  assert.deepEqual(E.effortsOf("devin/gemini-4-hydrogen", ["Low"]), ["Low"]);
  assert.deepEqual(E.effortsOf("xai/grok-4.7"), ["low", "medium", "high"]);
});
await check("part 1: after a change to a hydrogen id, a stored effort resets to default and the form says so", () => {
  for (const id of HYDROGEN) {
    assert.deepEqual(E.effortAfterModelChange(id, "high"), { value: "default", reset: true }, id);
    assert.deepEqual(E.effortAfterModelChange(id, "default"), { value: "default", reset: false }, id);
    assert.deepEqual(E.effortAfterModelChange(id, undefined), { value: undefined, reset: false }, id);
  }
});

// ---------------------------------------------------------------- part 2
const FIX = {
  schema: "oc2-models-v1", source: "made-up for the VW143 test", read_utc: "2026-12-03T00:00:00.000Z", note: "made-up",
  variant_sets: [["low", "medium", "high"], []],
  providers: {
    google: { label: "Google", models: [...["low", "medium", "high", "xhigh"].map((e) => [`antigravity-gemini-4-hydrogen-${e}`, `Gemini 4 Hydrogen (${e}) (Antigravity)`, 1]), ["gemini-4-neon", "Gemini 4 Neon", 0]] },
    "gemini-web": { label: "Gemini web", models: [["4-hydrogen", "4 Hydrogen", 1]] },
  },
};
const CAT = R.catalogOf(R.parseOc2List(JSON.stringify(FIX)));
await check("part 2: the made-up list is valid and holds the 4 ids", () => {
  assert.ok(CAT && CAT.size === 6);
  for (const id of HYDROGEN) assert.ok(CAT.byId.has(id), id);
});
await check("part 2: with the list, a hydrogen id is 'alone' (the run sends it alone) and has no menu items", () => {
  for (const id of HYDROGEN) {
    assert.equal(EF.effortSource(id, CAT), "alone", id);
    assert.deepEqual(EF.effortsFor(id, CAT), [], id);
    assert.deepEqual(EF.effortItemsFor(id, "default", CAT), [], id);
    assert.deepEqual(EF.effortItemsFor(id, "high", CAT), [], id);
  }
});
await check("part 2: with the list, an id that is not in the set keeps its own efforts from the list (the rule is only for the set)", () => {
  assert.equal(EF.effortSource("google/gemini-4-neon", CAT), "list");
  assert.deepEqual(EF.effortsFor("google/gemini-4-neon", CAT), ["low", "medium", "high"]);
});
await check("part 2: with no list (file missing), a hydrogen id is still 'alone' and an unknown Google id uses the table", () => {
  for (const id of HYDROGEN) assert.equal(EF.effortSource(id, null), "alone", id);
  assert.equal(EF.effortSource("google/gemini-4-neon", null), "table");
});
await check("part 2: with the list, a change to a hydrogen id resets a stored effort", () => {
  for (const id of HYDROGEN) assert.deepEqual(EF.effortAfterModelChangeFor(id, "high", CAT), { value: "default", reset: true }, id);
});
await check("part 2: the 4 ids pass the file check of the settings (provider/model ID), with variant default", () => {
  for (const id of HYDROGEN) { assert.equal(S.valueError("levels.0.model", id), null, id); assert.equal(S.valueError("levels.0.variant", "default"), null); }
});

// ---------------------------------------------------------------- part 3
const REAL = path.resolve(app, "..", "data", "oc2-models.json");
const haveReal = existsSync(REAL);
const onReal = async (name, fn) => check(haveReal ? name : `${name} (skipped: no data/oc2-models.json)`, haveReal ? fn : () => {});
const realText = haveReal ? readFileSync(REAL, "utf8") : "";
const REALCAT = haveReal ? R.catalogOf(R.parseOc2List(realText)) : null;
await onReal("part 3: the real list holds the 4 hydrogen ids, each with the empty variant list, and the Gemini web model", () => {
  assert.ok(REALCAT, "the real list reads");
  for (const id of HYDROGEN) { assert.ok(REALCAT.byId.has(id), id); assert.deepEqual(REALCAT.byId.get(id).efforts, [], id); }
  assert.ok(REALCAT.byId.has("gemini-web/4-hydrogen"));
});
await onReal("part 3: the real list holds no Antigravity Gemini 3.8 id (Google disabled the account on 2026-11-14; the 3.8 model is deprecated)", () => {
  assert.deepEqual([...REALCAT.byId.keys()].filter((id) => id.includes("antigravity-gemini-3.8")), []);
});
await onReal("part 3: every Antigravity hydrogen id of the real list is in NO_EFFORT_MODELS (a new one, for example a tiered id, needs a line in the set and in launcher.py)", () => {
  const found = [...REALCAT.byId.keys()].filter((id) => id.startsWith("google/antigravity-gemini-4-hydrogen-"));
  for (const id of HYDROGEN) assert.ok(found.includes(id), id);
  for (const id of found) assert.ok(E.NO_EFFORT_MODELS.has(id), id);
});

// ---------------------------------------------------------------- part 4
await check("part 4: lib/model-efforts.ts names each hydrogen id once, and the unit comment names the owner picks", () => {
  const t = readFileSync(path.join(app, "lib", "model-efforts.ts"), "utf8");
  for (const id of HYDROGEN) assert.equal(t.split(`"${id}"`).length - 1, 1, id);
  assert.match(t, /Unit VW143 \(Q-A 3:186\.2, 3:186\.5\)/);
});

done();
