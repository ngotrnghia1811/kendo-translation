import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

const unit = realpathSync(process.env.VW176_UNIT);
const app = realpathSync(process.cwd());
const tmp = realpathSync(process.env.TMPDIR);
assert.equal(path.basename(unit), "VW176");
assert.equal(app, path.join(unit, "app"));
assert.equal(tmp, path.join(unit, "tmp"));
const list = "app/components/LiveAdminBooks.tsx";
const details = "app/components/BookStatusDetails.tsx";
const cards = "app/components/AdminBookCards.tsx";
const facts = "app/lib/book-facts.ts";
const snapshot = "app/lib/book-status-snapshot.ts";
const rules = "app/lib/admin-book-card-rules.ts";
const s2 = "app/scripts/sync-runs.mjs";
const migration = "data/scripts/pocketbase/pb_migrations/1793300024_v2_book_status.js";
const cases = [
  ["Reverse group order", "Live groups follow Mac order", list, "GROUPS.map", "[...GROUPS].reverse().map"],
  ["Show an empty group", "Live list hides empty groups", list, "books.length > 0 && groupShows", "groupShows"],
  ["Drop a book with no snapshot", "Live list keeps a book without a snapshot", list, "(books ?? []).filter((book) =>", "(books ?? []).filter((book) => byBook.has(book.slug)).filter((book) =>"],
  ["Put a book with no snapshot in Running", "No snapshot belongs to Not started", list, '?? "Not started"', '?? "Running"'],
  ["Show UTC time", "Live snapshot time uses PST at the day edge", details, "pstDateTime(ms / 1000)", "new Date(ms).toISOString()"],
  ["Omit status time", "Live row shows its snapshot time", details, "<StatusTime stamp={status.snapshot_utc} />", "{null}"],
  ["Link the last error path", "Last error path has no link", details, "<p>File: {status.last_error.file}</p>", '<p>File: <a href="#">{status.last_error.file}</a></p>'],
  ["Require server-only in the plain reader", "Shared reads run in Node", facts, "import { promises", 'import "server-only";\nimport { promises'],
  ["Ignore the supplied clock", "Snapshot uses the supplied time", snapshot, "buildRow(facts, now)", "buildRow(facts, 0)"],
  ["Write a neighbor in book scope", "S2 book scope leaves the neighbor unchanged", s2, "onlyBook ? [o.book] : new Set", "false ? [o.book] : new Set"],
  ["Delete a saved snapshot", "S2 never deletes an old snapshot", s2, 'if (o.apply && action === "create") await pb.call', 'if (o.apply && action === "create") await pb.call("DELETE", `/api/collections/${STATUS_COLLECTION}/records/retained`).catch(() => {});\n    if (o.apply && action === "create") await pb.call'],
  ["Fail when the collection is missing", "S2 missing status collection warns and continues", s2, 'console.error("Warning: Could not read book_status.', 'throw new Error("Warning: Could not read book_status.'],
  ["Refresh the time of unchanged rows", "S2 keeps the time of unchanged rows", s2, 'field === "snapshot_utc" || same', 'false || same'],
  ["Keep the old time on an update", "S2 puts a new time on a changed row", s2, "statusPlan.push({ body,", "if (stored) body.snapshot_utc = stored.snapshot_utc;\n    statusPlan.push({ body,"],
  ["Match book slugs by substring", "Issues match exact book addresses and show the newest five open", rules, "bookSlugsOf([issue.pageUrl]).includes(book)", "bookSlugsOf([issue.pageUrl]).some((slug) => slug.includes(book))"],
  ["Omit the issue limit notice", "Issue limit notice starts at 1000", cards, "issues.limit ?", "false ?"],
  ["Count checked pages as human shown", "Human counts match the Admin versions page", rules, 'if (page.statuses.includes("Human shown"))', 'if (page.statuses.includes("Human shown") || page.statuses.includes("Checked"))'],
  ["Let any signed-in user list status", "Migration list and view are Admin only", migration, "listRule: ADMIN_ONLY,", 'listRule: \'@request.auth.id != ""\','],
  ["Open the create rule", "Migration locks all write rules", migration, "createRule: null,", 'createRule: "",'],
];

let detected = 0;
for (const [name, check, file, before, after] of cases) {
  const dir = mkdtempSync(path.join(tmp, "vw176-mutant-"));
  try {
    const mutant = path.join(dir, "app");
    mkdirSync(mutant);
    for (const entry of ["lib", "components", "scripts", "package.json"]) cpSync(path.join(app, entry), path.join(mutant, entry), { recursive: true });
    symlinkSync(path.join(app, "node_modules"), path.join(mutant, "node_modules"), "dir");
    const target = path.join(dir, file);
    if (file === migration) {
      mkdirSync(path.dirname(target), { recursive: true });
      cpSync(path.join(unit, file), target);
    }
    const source = readFileSync(target, "utf8");
    assert.equal(source.split(before).length, 2, `Expected one site: ${name}`);
    writeFileSync(target, source.replace(before, after));
    const result = spawnSync(process.execPath, ["scripts/vw176-test.mjs"], { cwd: mutant, env: { ...process.env, VW176_CHECK: check }, encoding: "utf8", timeout: 25000 });
    if (result.status === 1 && result.stdout.includes(`FAIL  ${check}\n`) && result.stdout.includes("0 passed, 1 failed")) {
      detected++;
      console.log(`PASS ${name} => ${check}`);
    } else {
      console.log(`FAIL ${name}: exit ${result.status}\n${result.stdout}${result.stderr}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
console.log(`${detected} of ${cases.length} detected`);
process.exitCode = detected === cases.length ? 0 : 1;
