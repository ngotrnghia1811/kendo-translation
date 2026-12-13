// VW170: check the page and S2 rules in a separate app copy.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

assert.ok(process.env.TMPDIR, "Set TMPDIR to the unit folder");
const tmp = realpathSync(process.env.TMPDIR);
assert.doesNotMatch(tmp, /^\/(?:private\/)?tmp(?:\/|$)/, "Use the unit folder, not /tmp");
const app = fileURLToPath(new URL("../", import.meta.url));
const fixture = mkdtempSync(join(tmp, "vw170-mutants-"));
const page = "app/admin/books/page.tsx";
const row = "components/AdminBooksRow.tsx";
const route = "app/api/admin/books/[slug]/route.ts";
const home = "components/AdminHome.tsx";
const test = "scripts/vw170-test.mjs";
const s2 = "scripts/sync-runs.mjs";
for (const dir of ["lib", "components"]) {
  cpSync(join(app, dir), join(fixture, dir), { recursive: true, filter: (file) => !/(?:^|\/)(?:\.env[^/]*|secrets|auth\.json|local-accounts\.txt)(?:\/|$)/.test(file) });
}
for (const file of [page, route, test, s2, "scripts/vw-test-kit.mjs", "scripts/vw170-s2-test.mjs", "scripts/ts-resolve-hook.mjs"]) {
  const target = join(fixture, file);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(app, file), target);
}
symlinkSync(join(app, "node_modules"), join(fixture, "node_modules"), "dir");

const mutants = [
  ["Page ignores the Monitor", page, "  await requireMonitor();", "", "The page checks the Monitor before the account and data"],
  ["One read per book", page,
    "await listOpensOfSource(session.token, BOOK_RUN_SOURCE).catch(() => null)",
    "await Promise.all(data.rows.map((row) => listOpensOfBook(session.token, BOOK_RUN_SOURCE, row.slug))).then((batches) => batches.flat())",
    "The book counts use one list of book-store opens", (source) => source.replace("import { listOpensOfSource }", "import { listOpensOfBook }")],
  ["Route skips the Admin check", route, "{ mutating: false, admin: true }", "{ mutating: false }", "The route refuses visitors and other roles"],
  ["Card shows on the live site", home,
    "withWaitingCount(ADMIN_ITEMS, waiting)", "withWaitingCount(monitor ? ADMIN_ITEMS : [...ADMIN_ITEMS, ADMIN_BOOKS_ITEM], waiting)",
    "The Admin card is local and the old Admin cards stay"],
  ["A group is missing", page, "groupShows(group, rows.length)", 'group !== "Running" && groupShows(group, rows.length)',
    "The page shows the Monitor groups and each book once"],
  ["Details load before the row opens", row, "data-admin-book={slug} onToggle={load}", "data-admin-book={slug} open onToggle={load}",
    "The details load only after the row opens"],
  ["S2 uses the target lists", s2, 'await opensPb.listAll("run_marks")', 'await pb.listAll("run_marks")',
    "S2 uses both source lists and ignores both target lists",
    (source) => source.replace('await opensPb.listAll("reader_opens")', 'await pb.listAll("reader_opens")')],
  ["S2 writes to the source", s2, "await opensPb.signIn(o.opensSuperuser, password);",
    'await opensPb.signIn(o.opensSuperuser, password);\n      await opensPb.call("PATCH", "/api/collections/reader_opens/records/fixture", {}).catch(() => {});',
    "S2 sends one exact sign-in POST to the source and only GETs after it"],
  ["S2 prints a password", s2, "await opensPb.signIn(o.opensSuperuser, password);",
    "await opensPb.signIn(o.opensSuperuser, password);\n      console.log(password);",
    "S2 does not expose a fixture password or token"],
];
const run = () => spawnSync(process.execPath, [test], { cwd: fixture, encoding: "utf8" });
const clean = run();
assert.equal(clean.status, 0, "The unmodified test must pass");
let detected = 0;
for (const [name, file, before, after, expected, adjust] of mutants) {
  const target = join(fixture, file);
  const original = readFileSync(target, "utf8");
  assert.equal(original.split(before).length, 2, `Expected one edit for ${name}`);
  const modified = original.replace(before, after);
  try {
    writeFileSync(target, adjust ? adjust(modified) : modified);
    const result = run();
    if (result.status === 1 && result.stdout?.split("\n").includes(`FAIL  ${expected}`) && !result.stderr) {
      detected++;
      console.log(`Detected: ${name}`);
    } else {
      console.error(`Missed: ${name} (test exit ${result.status})`);
    }
  } finally {
    writeFileSync(target, original);
  }
}
console.log(`${detected} of ${mutants.length} mutants detected`);
process.exitCode = detected === mutants.length ? 0 : 1;
