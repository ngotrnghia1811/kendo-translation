// VW174: run one copy at a time. Require the named assertion to fail for each mutant.
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const app = path.resolve(import.meta.dirname, "..");
const unit = await fs.realpath(process.env.VW174_UNIT);
const tmp = path.join(unit, "tmp");
assert.match(unit, /\/opencode\/r\d+\/VW174$/);
assert.equal(app, path.join(unit, "app"));
assert.equal(await fs.realpath(process.env.TMPDIR), tmp);
assert.equal(process.env.HOME, path.join(tmp, "home"));
const cleanenv = "/Users/nghiango-mbp/projects/opencode-v2-custom/scripts/dev/cleanenv.sh";
const schema = "lib/settings-schema.ts", layout = "lib/settings-layout.ts", run = "lib/settings-run.ts", fields = "components/SettingsFields.tsx";
const load = "real TR129 defaults load with 55 keys";
const order = "55 fields in Python order and eight groups in Viewer order";
const judges1 = '  ladder_judges_1: ["Judges ladder step 1", JUDGES_LADDER],';
const judges2 = '  ladder_judges_2: ["Judges ladder step 2", JUDGES_LADDER],';
const mutations = [
  ["no-role-group", schema, ", other_models: OTHER_ROLES", "", load],
  ["no-retry-group", schema, ", retry_models: RETRY_ROWS", "", load],
  ["levels-only", schema, 'k === "levels" || k === "other_models" || k === "retry_models"', 'k === "levels"', load],
  ["missing-retry-keys", schema, "KEY_ORDER = FIELDS.map((f) => f.key)", 'KEY_ORDER = FIELDS.map((f) => f.key).filter((key) => !key.startsWith("retry_models.qa3_sol_first."))', order],
  ["swapped-rows", schema, `${judges1}\n${judges2}`, `${judges2}\n${judges1}`, "5 roles and 12 retry rows with agreed titles, labels and real defaults"],
  ["next-page-effect", schema, " || START_MODEL_KEYS.includes(key)", "", "new keys nest and report the next list or book start"],
  ["ignore-role-yaml", run, "if (value) defaults", "if (false) defaults", "a role default follows the YAML model"],
  ["empty-yaml-overwrites", run, 'if (value) defaults[`other_models.${role}.${f}`] = value;', 'defaults[`other_models.${role}.${f}`] = value ?? "";', "an empty YAML role model keeps the defaults file value"],
  ["ignore-row-efforts", layout, ", ...otherRoleRows(), ...retryRows()", "", "stored efforts include role and retry rows and empty model pick keeps the draft"],
  ["no-book-section", fields, '<section id={otherId', '{p.idPrefix !== "book-" && <section id={otherId', "book form shows each new row and field once in the last group", '    </section>\n  </div>;\n}', '    </section>}\n  </div>;\n}'],
  ["duplicate-role-row", fields, '"Role", otherRoleRows()', '"Role", [...otherRoleRows(), otherRoleRows()[0]]', "global form shows each new row and field once in the last group"],
  ["other-group-first", schema, 'GROUPS = ["N", "Model and effort per level", "Box critic model", "Jobs and book jobs", "Critic mode", "Memory and link constants", "Call timeout and retries", "Other models"]', 'GROUPS = ["Other models", "N", "Model and effort per level", "Box critic model", "Jobs and book jobs", "Critic mode", "Memory and link constants", "Call timeout and retries"]', order],
];

function change(text, before, after) {
  assert.equal(text.split(before).length, 2, `Expected one anchor: ${before}`);
  return text.replace(before, () => after);
}

const root = await fs.mkdtemp(path.join(tmp, "vw174-mutants-"));
try {
  for (const item of [["control"], ...mutations]) {
    const [name, file, before, after, expected, secondBefore, secondAfter] = item;
    const copy = path.join(root, name, "app");
    const data = path.join(copy, "../data");
    await fs.mkdir(path.join(copy, "scripts"), { recursive: true });
    await fs.mkdir(path.join(copy, "app"));
    await fs.mkdir(data);
    for (const rel of ["lib", "components", "app/api"]) await fs.cp(path.join(app, rel), path.join(copy, rel), { recursive: true });
    for (const rel of ["package.json", "scripts/vw174-test.mjs", "scripts/vw-test-kit.mjs"]) await fs.copyFile(path.join(app, rel), path.join(copy, rel));
    await fs.copyFile(path.join(unit, "data/oc2-models.json"), path.join(data, "oc2-models.json"));
    await fs.symlink(path.join(app, "node_modules"), path.join(copy, "node_modules"), "dir");
    if (file) {
      const dest = path.join(copy, file);
      let text = change(await fs.readFile(dest, "utf8"), before, after);
      if (secondBefore) text = change(text, secondBefore, secondAfter);
      await fs.writeFile(dest, text);
    }
    const child = spawnSync(cleanenv, ["env", `HOME=${process.env.HOME}`, `VW174_UNIT=${unit}`, process.execPath, "scripts/vw174-test.mjs"], { cwd: copy, encoding: "utf8" });
    if (child.error) throw child.error;
    const output = child.stdout + child.stderr;
    if (!file) {
      assert.equal(child.status, 0, output);
      assert.match(output, /^16 passed, 0 failed$/m);
    } else {
      assert.equal(child.status, 1, output);
      assert.ok(output.split("\n").includes(`FAIL  ${expected}`), output);
      assert.match(output, /^\d+ passed, [1-9]\d* failed$/m);
    }
    console.log(`${name}: ${expected ? `detected by ${expected}` : "16 passed, 0 failed"}`);
  }
  console.log(`${mutations.length} of ${mutations.length} detected`);
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
