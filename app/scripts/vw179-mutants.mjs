import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

const app = realpathSync(process.cwd());
const unit = realpathSync(process.env.VW179_UNIT ?? ".");
assert.equal(path.basename(unit), "VW179");
assert.equal(app, path.join(unit, "app"));
const tmp = realpathSync(path.join(unit, "tmp"));
assert.equal(tmp, path.join(unit, "tmp"));

const layout = "lib/reader-layout.ts";
const list = "components/ReaderComponentList.tsx";
const label = "lib/settings-schema.ts";
const mutations = [
  [layout, 'agent: "AI translation ED_3"', 'agent: "AI translation"', "The English panel has the ED_3 name"],
  [layout, 'id === "ja" && jaFromRun ?', 'id === "ja" ?', "Japanese names follow the text on the page"],
  [layout, 'id === "ja" && jaFromRun ? "AI Transcript TS_3" : COMPONENT_NAMES[id]', "COMPONENT_NAMES[id]", "Japanese names follow the text on the page"],
  [layout, "has !== null && jaFromRun", "jaFromRun", "An unloaded page keeps the Original text name"],
  [layout, '"agent_ed2", "agent", "human"]) },', '"agent_ed2", "agent"]) },', "The book has three columns in fixed order", ['...rowsOf(["image"]),', '...rowsOf(["image", "human"]),']],
  [list, 'type="checkbox" disabled className=', 'type="checkbox" className=', "The three grey rows cannot change a setting"],
  [layout, "model.hasRun ? [", "true ? [", "An article does not show the three grey rows"],
  [layout, "v1zh: index.v1Pages.length > 0, enorig: false", "v1zh: index.v1Pages.length > 0, enorig: true", "EN-original has no row"],
  [layout, 'rowsOf(["v1en", "v1zh", "agent_ed0", "agent_ed1", "agent_ed2", "agent", "human"])', 'rowsOf(["v1en", "v1zh", "agent", "agent_ed0", "agent_ed1", "agent_ed2", "human"])', "The book has three columns in fixed order"],
  [layout, 'title: "Translation"', 'title: "Added to the panels"', "The menu keeps its controls and uses the new headings"],
  [list, 'className={"flex min-h-[44px] items-start', 'className={"flex items-start', "The phone uses one sheet with 44 px rows"],
  [label, 'qa3_sol_first: ["QA first retry"', 'qa3_sol_first: ["QA_3 first retry"', "QA first retry names both settings fields"],
].filter(([file]) => !process.argv.includes("--reader-only") || file !== label);

let detected = 0;
for (const [i, [file, before, after, check, extra]] of mutations.entries()) {
  const copy = mkdtempSync(path.join(tmp, "vw179-mutant-"));
  try {
    for (const dir of ["lib", "components"]) cpSync(path.join(app, dir), path.join(copy, dir), { recursive: true });
    mkdirSync(path.join(copy, "scripts"));
    for (const rel of ["package.json", "scripts/vw179-test.mjs", "scripts/vw-test-kit.mjs"]) cpSync(path.join(app, rel), path.join(copy, rel));
    symlinkSync(path.join(app, "node_modules"), path.join(copy, "node_modules"), "dir");

    const target = path.join(copy, file);
    let text = readFileSync(target, "utf8");
    for (const [oldText, newText] of [[before, after], ...(extra ? [extra] : [])]) {
      assert.equal(text.split(oldText).length, 2, `Mutant ${i + 1} needs one match.`);
      text = text.replace(oldText, newText);
    }
    writeFileSync(target, text);
    const result = spawnSync(process.execPath, ["scripts/vw179-test.mjs", ...(file === label ? ["--label"] : [])], { cwd: copy, encoding: "utf8" });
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
