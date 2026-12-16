import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

const app = realpathSync(process.cwd());
const unit = realpathSync(process.env.VW181_UNIT ?? ".");
const tmp = realpathSync(process.env.TMPDIR);
assert.equal(path.basename(unit), "VW181");
assert.equal(app, path.join(unit, "app"));
assert.equal(tmp, path.join(unit, "tmp"));

const layout = "lib/reader-layout.ts";
const page = "components/ReaderPageView.tsx";
const partners = 'PAIR_EN_IDS: ComponentId[] = ["agent", "human", "v1en", "v1zh"]';
const mutations = [
  [layout, partners, partners.replace('"human"', '"agent_ed0", "human"'), "ED_0 and Original text stay separate"],
  [layout, partners, partners.replace('"human"', '"agent_ed2", "human"'), "ED_2 and Original text stay separate"],
  [layout, 'const pairOk = drawn.ids.includes("ja") && firstPairEn(drawn.ids) !== undefined;', 'const pairOk = drawn.ids.includes("ja") && firstEn(drawn.ids) !== undefined;', "Only early ED panels disable pairing without clearing the setting"],
  [layout, "const en = firstPairEn(ids);", "const en = ids.find((id) => EN_IDS.includes(id));", "Original text pairs past ED_0 in the saved order"],
  [layout, "=> ids.find((id) => EN_IDS.includes(id));", "=> ids.find((id) => PAIR_EN_IDS.includes(id));", "ED_1 can still be the first English tab"],
  [page, "  const stageExtras =", '  const stageNote = (id: ComponentId) => stageOf(id)?.rows.some((r) => r.aligned) ? <p>aligned by line number</p> : null;\n  const stageExtras =', "The Reader no longer shows the line number note", ["          {pageLine(id)}\n", "          {pageLine(id)}\n          {stageNote(id)}\n"]],
];

let detected = 0;
for (const [i, [file, before, after, check, extra]] of mutations.entries()) {
  const copy = mkdtempSync(path.join(tmp, "vw181-mutant-"));
  try {
    for (const dir of ["lib", "components"]) cpSync(path.join(app, dir), path.join(copy, dir), { recursive: true });
    mkdirSync(path.join(copy, "scripts"));
    for (const file of ["package.json", "scripts/vw181-test.mjs", "scripts/vw-test-kit.mjs"]) cpSync(path.join(app, file), path.join(copy, file));
    symlinkSync(path.join(app, "node_modules"), path.join(copy, "node_modules"), "dir");

    const target = path.join(copy, file);
    let text = readFileSync(target, "utf8");
    for (const [oldText, newText] of [[before, after], ...(extra ? [extra] : [])]) {
      assert.equal(text.split(oldText).length, 2, `Mutant ${i + 1} needs one match.`);
      text = text.replace(oldText, newText);
    }
    writeFileSync(target, text);
    const result = spawnSync(process.execPath, ["scripts/vw181-test.mjs"], { cwd: copy, encoding: "utf8", timeout: 20000 });
    const output = `${result.stdout}\n${result.stderr}`;
    if (result.status === 1 && output.split("\n").includes(`FAIL  ${check}`) && /\d+ passed, [1-9]\d* failed/.test(output)) {
      detected++;
      console.log(`Detected ${i + 1}: ${check}`);
    } else {
      console.error(`Not detected ${i + 1}: ${check}\n${output}`);
    }
  } finally {
    rmSync(copy, { recursive: true });
  }
}
console.log(`${detected} of ${mutations.length} detected`);
if (detected !== mutations.length) process.exitCode = 1;
