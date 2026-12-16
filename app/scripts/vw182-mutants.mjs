import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const unit = realpathSync(process.env.VW182_UNIT);
const tmp = realpathSync(process.env.TMPDIR);
const app = realpathSync(process.cwd());
assert.equal(app, join(unit, "app"));
assert.equal(tmp, join(unit, "tmp"));
const flags = "lib/book-flags.ts", stages = "lib/htv-stages.ts", layout = "lib/reader-layout.ts", s2 = "scripts/sync-runs.mjs";
const cases = [
  ["TS_0 missing from default order", "lib/htv-settings.ts", 'DEFAULT_COMPONENT_ORDER: ComponentId[] = ["image", "ts0",', 'DEFAULT_COMPONENT_ORDER: ComponentId[] = ["image",', "The default order and old saved orders allow a TS check to draw"],
  ["TS_0 default on", flags, "ts0: false, ts1: false", "ts0: true, ts1: false", "Flag order and default-off TS flags"],
  ["TS_1 flag mapping missing", flags, 'ts0: "ts0", ts1: "ts1", ts2: "ts2",', 'ts0: "ts0", ts2: "ts2",', "TS flags gate the Reader but not staff"],
  ["TS_2 stage key missing", flags, 'STAGE_KEYS = ["ed0", "ed1", "ed2", "ts0", "ts1", "ts2"]', 'STAGE_KEYS = ["ed0", "ed1", "ed2", "ts0", "ts1"]', "All six stored stages map to their panels"],
  ["TS rows include captions", stages, 'for (const { item_id, text, reading_order } of parts[part] ?? []) {', 'for (const { item_id, text, reading_order } of [...(parts[part] ?? []), ...(parts.line_caption ?? [])]) {', "TS rows omit captions and pillars"],
  ["TS rows ignore reading order", stages, "rows.sort((a, b) => a.readingOrder - b.readingOrder).map", "rows.map", "TS rows sort by integer reading order and keep their keys and parts"],
  ["TS rows keep blank text", stages, '|| typeof text !== "string" || !pyStrip(text)) continue;', '|| typeof text !== "string") continue;', "TS rows skip blank text, missing keys and non-integer orders"],
  ["TS_0 can pair", layout, 'PAIR_EN_IDS: ComponentId[] = ["agent",', 'PAIR_EN_IDS: ComponentId[] = ["ts0", "agent",', "TS panels never pair and do not take the English place"],
  ["The pop-up keeps the new data note", layout, "let note = noteOf(id, humanBy);", 'let note = id === "ts0" ? "new data" : noteOf(id, humanBy);', "Transcript has real checks only when allowed and no new data note"],
  ["PocketBase mapper drops part", "lib/pb.ts", ', ...(x.part === "lines" || x.part === "block_title" ? { part: x.part } : {})', "", "PocketBase row mapping keeps valid parts and alignment"],
  ["S2 writes a record for a TS file with zero lines", s2, "tsStageRows(ts), []);", 'tsStageRows(ts) ?? (ts ? [{ key: "empty", text: "", part: "lines" }] : null), []);', "zero-line TS does not write a record"],
];

let detected = 0;
for (const [name, file, before, after, check] of cases) {
  const copy = mkdtempSync(join(tmp, "vw182-mutant-"));
  try {
    for (const rel of ["lib", "components", "scripts", "package.json"]) cpSync(join(app, rel), join(copy, rel), { recursive: true });
    symlinkSync(join(app, "node_modules"), join(copy, "node_modules"), "dir");
    const target = join(copy, file), source = readFileSync(target, "utf8");
    assert.equal(source.split(before).length, 2, `Expected one match: ${name}`);
    writeFileSync(target, source.replace(before, after));
    const result = spawnSync(process.execPath, [file === s2 ? "scripts/vw182-s2-test.mjs" : "scripts/vw182-test.mjs"], { cwd: copy, encoding: "utf8", timeout: 20000 });
    const output = result.stdout + "\n" + result.stderr;
    if (result.status === 1 && output.split("\n").includes(`FAIL  ${check}`) && /\d+ passed, [1-9]\d* failed/.test(output)) {
      detected++;
      console.log(`Detected ${name}: ${check}`);
    } else {
      console.error(`Not detected ${name}: ${check}\n${output}`);
    }
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}
console.log(`${detected} of ${cases.length} detected`);
if (detected !== cases.length) process.exitCode = 1;
