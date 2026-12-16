import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const unit = realpathSync(process.env.VW183_UNIT);
const tmp = realpathSync(process.env.TMPDIR);
const app = realpathSync(process.cwd());
assert.equal(basename(unit), "VW183");
assert.equal(app, join(unit, "app"));
assert.equal(tmp, join(unit, "tmp"));
const layout = "lib/reader-layout.ts";
const addJa = 'if (avail("ja") && (kind === "article" || has.agent)) first.push("ja");';
const cases = [
  ["Pairing defaults to off", "lib/htv-settings.ts", "  pair: true,", "  pair: false,", "The layout default has Bilingual pairing on"],
  ["The new first layout rule is absent", layout, addJa, 'if (kind === "article" && avail("ja")) first.push("ja");', "First book layout places the image before both texts"],
  ["ED_3 adds absent Original text", layout, addJa, 'if ((kind === "article" && avail("ja")) || has.agent) first.push("ja");', "First book layout does not add absent Original text"],
  ["Human version also adds Original text", layout, addJa, addJa.replace("has.agent", "has.agent || has.human"), "First book layout keeps the Human version rule"],
  ["The first layout loses the image", layout, 'if (avail("image")) first.push("image");', "", "First book layout places the image before both texts"],
  ["Old keys can switch pairing off", layout, "pair: r.pair ?? LAYOUT_DEFAULTS.pair", "pair: r.pair ?? legacy?.pair ?? LAYOUT_DEFAULTS.pair", "Old text keys do not switch pairing off"],
  ["The panel group ignores pairing off", layout, '!pair || !en || !ids.includes("ja")', '!en || !ids.includes("ja")', "Pairing off keeps three book panels"],
  ["The new layout overrides the checked list", layout, "if (ids.length > 0) {", 'if (ids.length > 0 && !(kind === "book" && has.ja && has.agent)) {', "A saved checked list wins over the first book layout"],
];

let detected = 0;
for (const [name, file, before, after, check] of cases) {
  const copy = mkdtempSync(join(tmp, "vw183-mutant-"));
  try {
    for (const rel of ["lib", "components", "scripts", "package.json"]) cpSync(join(app, rel), join(copy, rel), { recursive: true });
    symlinkSync(join(app, "node_modules"), join(copy, "node_modules"), "dir");
    const target = join(copy, file), source = readFileSync(target, "utf8");
    assert.equal(source.split(before).length, 2, `Expected one match: ${name}`);
    writeFileSync(target, source.replace(before, after));
    const result = spawnSync(process.execPath, ["scripts/vw183-test.mjs"], { cwd: copy, encoding: "utf8", timeout: 20000 });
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
