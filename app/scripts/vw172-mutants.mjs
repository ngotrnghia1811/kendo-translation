import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const app = join(import.meta.dirname, "..");
const rules = "lib/book-run-rules.ts";
const counts = "lib/book-runs.ts";
const text = "lib/open-run-text.ts";
const s2 = "scripts/sync-runs.mjs";
const test = "scripts/vw172-test.mjs";
const mutants = [
  ["PASS-only pointer", rules, '(p.verdict === "PASS" || p.verdict === "FAIL")', 'p.verdict === "PASS"', "Only accepted PASS and FAIL pointers give pages"],
  ["PASS-only book choice", rules, '(c.verdict === "PASS" || c.verdict === "FAIL")', 'c.verdict === "PASS"', "An open book FAIL gives Agent text"],
  ["fixed PASS verdict in S2", s2, "verdict: p.verdict, x, open", 'verdict: "PASS", x, open', "S2 gives the book candidate the verdict from its pointer"],
  ["no FAIL count", counts, "fail: taken.length - pass", "fail: 0", "Counts separate accepted PASS, accepted FAIL and all pointers"],
  ["partial words for all pages", text, "all ${total} pages", "${total} of ${total} pages", "The Open dialog says all pages and names both verdict counts"],
  ["no FAIL verdict in the dialog", text, 'fail > 0 ? verdictCount(fail, "FAIL") : ""', '""', "The Open dialog says all pages and names both verdict counts"],
  ["pilot FAIL gets Agent text", rules, 'pilotNewestFirst.find((c) => c.verdict === "PASS" && isOpen(c))', 'pilotNewestFirst.find((c) => (c.verdict === "PASS" || c.verdict === "FAIL") && isOpen(c))', "A pilot FAIL alone gives no Agent text"],
  ["stored open book FAIL removed", s2, "if (open) openBookStored.add", 'if (open && p.verdict === "PASS") openBookStored.add', "S2 keeps a stored open book FAIL when its folder is absent"],
  ["oldest book wins", rules, "a.bookRunId! < b.bookRunId! ? 1 : a.bookRunId! > b.bookRunId! ? -1", "a.bookRunId! < b.bookRunId! ? -1 : a.bookRunId! > b.bookRunId! ? 1", "A newer open book FAIL wins over an older book PASS"],
  ["old reason for a book choice", rules, 'why: "newest open book run"', 'why: "newest open book-run PASS"', "The book choice names the newest open book run"],
];

const tmp = realpathSync(process.env.TMPDIR);
assert.doesNotMatch(tmp, /^\/(?:private\/)?tmp(?:\/|$)/, "Use the unit folder, not /tmp");
const root = mkdtempSync(join(tmp, "vw172-mutants-"));
const files = ["components/BookRunsTable.tsx", "package.json", s2, test, "scripts/vw172-mutants.mjs", "scripts/ts-resolve-hook.mjs", "scripts/vw77e-test.mjs", "scripts/vw110-test.mjs", "scripts/vw170-s2-test.mjs"];
const publicFile = (file) => !/^(?:\.env.*|secrets|auth\.json|local-accounts\.txt)$/.test(basename(file));
let detected = 0;
try {
  for (const [i, [name, file, from, to, expected]] of mutants.entries()) {
    const copy = join(root, String(i + 1));
    mkdirSync(copy);
    for (const dir of ["lib", "app/api"]) cpSync(join(app, dir), join(copy, dir), { recursive: true, filter: publicFile });
    for (const rel of files) {
      const dst = join(copy, rel);
      mkdirSync(dirname(dst), { recursive: true });
      cpSync(join(app, rel), dst);
    }
    const input = join(copy, file);
    const before = readFileSync(input, "utf8");
    assert.equal(before.split(from).length, 2, `Expected one change for ${name}`);
    writeFileSync(input, before.replace(from, to));
    const run = spawnSync(process.execPath, [test], { cwd: copy, encoding: "utf8", timeout: 30_000 });
    const lines = run.stdout?.trimEnd().split("\n") ?? [];
    const summary = lines.at(-1) ?? "";
    if (run.status === 1 && /^[1-9]\d* passed, [1-9]\d* failed$/.test(summary) && lines.includes(`FAIL  ${expected}`)) {
      console.log(`PASS  ${name}: ${expected}`);
      detected++;
    } else {
      console.error(`FAIL  ${name}: exit ${run.status}, expected failure in ${expected}`);
      console.error(run.error ?? (run.stderr || summary));
    }
  }
} finally {
  rmSync(root, { recursive: true });
}
console.log(`${detected} of ${mutants.length} detected`);
if (detected !== mutants.length) process.exitCode = 1;
