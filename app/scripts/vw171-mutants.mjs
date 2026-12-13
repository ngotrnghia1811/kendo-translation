import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("../", import.meta.url));
const list = "components/AdminVersionList.tsx";
const rules = "lib/version-list-rules.ts";
const panel = "components/AdminVersionPanel.tsx";
const page = "app/admin/versions/page.tsx";
const route = "app/api/admin/versions/route.ts";
const mutants = [
  ["group count", list, '`${book.title} (${book.pageCount} ${book.pageCount === 1 ? "page" : "pages"})`', "book.title", "Groups show book names and page counts in page ID order"],
  ["chosen status", rules, 'statuses.push("Human shown")', 'statuses.push("Agent text only")', "Rows show the three exact status labels"],
  ["page-number search", rules, 'pageNumber !== undefined && page.label === `Page ${pageNumber}`', "false", "Search accepts 12 and p012"],
  ["case sensitivity", rules, 'book.title.toLowerCase().includes(needle) || book.bookId.toLowerCase().includes(needle)', 'book.title.includes(query.trim()) || book.bookId.includes(query.trim())', "Search matches a book title or ID without case"],
  ["empty search group", rules, "return pages.length ? [{ ...book, pages }] : [];", "return [{ ...book, pages }];", "Search hides groups without a match"],
  ["old empty state", list, "A page appears here after S2 copies an open run.", "Run the sync command S2.", "Empty state names S2 and has no search or groups"],
  ["panel section order", panel, /( {6}<section className=\{block\}>\s*<h3[^>]*>1\. Page check<\/h3>[\s\S]*?<\/section>)(\n)( {6}<section className=\{block\}>\s*<h3[^>]*>2\. Saved human versions<\/h3>[\s\S]*?<\/section>)/, "$3$2$1", "Panel keeps all three numbered sections in order"],
  ["one button focus ring", panel, "data-check-clear className={outline}", 'data-check-clear className={outline.replace("focus-visible:outline-2", "")}', "Every new control has a focus ring and the buttons have two styles"],
  ["phone order", page, " max-md:order-first", "", "Phone shows the selected panel first and links back to the list"],
  ["API route bytes", route, /^/, "// Mutation fixture\n", "Admin API route hashes match the baseline"],
  ["no refresh after POST", panel, "        router.refresh();\n", "", "Each successful POST refreshes once and reloads the panel"],
  ["refresh after a failed POST", panel,
    '      if (!r.ok) setError(j.error ?? "The change failed.");\n      else {\n        setTick((t) => t + 1);\n        router.refresh();\n      }',
    '      if (!r.ok) {\n        setError(j.error ?? "The change failed.");\n        router.refresh();\n      } else setTick((t) => t + 1);',
    "A failed POST does not refresh"],
];

assert.ok(process.env.TMPDIR, "Set TMPDIR to the unit folder");
assert.ok(!/^\/tmp(?:\/|$)/.test(process.env.TMPDIR), "Do not use /tmp");
const root = mkdtempSync(path.join(process.env.TMPDIR, "vw171-mutants-"));
const files = [page, list, rules, panel, route, "app/api/admin/checks/route.ts", "scripts/vw-test-kit.mjs", "scripts/vw171-test.mjs", "scripts/vw111-test.mjs", "package.json"];
const excludePrivate = (file) => !/^(?:\.env.*|secrets|auth\.json|local-accounts\.txt)$/.test(path.basename(file));
let detected = 0;
try {
  for (const [i, [name, file, from, to, expected]] of mutants.entries()) {
    const copy = path.join(root, String(i + 1));
    mkdirSync(copy);
    cpSync(path.join(app, "lib"), path.join(copy, "lib"), { recursive: true, filter: excludePrivate });
    for (const rel of files) {
      const dst = path.join(copy, rel);
      mkdirSync(path.dirname(dst), { recursive: true });
      cpSync(path.join(app, rel), dst);
    }
    symlinkSync(path.join(app, "node_modules"), path.join(copy, "node_modules"), "dir");
    const input = path.join(copy, file);
    const before = readFileSync(input, "utf8");
    const after = before.replace(from, to);
    assert.notEqual(after, before, `No change for ${name}`);
    writeFileSync(input, after);
    const run = spawnSync(process.execPath, ["scripts/vw171-test.mjs"], { cwd: copy, encoding: "utf8", timeout: 15_000 });
    const lines = run.stdout?.trimEnd().split("\n") ?? [];
    const summary = lines.at(-1) ?? "";
    const count = /^(\d+) passed, ([1-9]\d*) failed$/.exec(summary);
    if (run.status === 1 && count && Number(count[1]) > 0 && lines.includes(`FAIL  ${expected}`)) {
      console.log(`ok    ${name}: ${expected}`);
      detected++;
    } else {
      console.error(`FAIL  ${name}: exit ${run.status}, expected failure in ${expected}`);
      console.error(run.error ?? run.stderr ?? summary);
    }
  }
} finally {
  rmSync(root, { recursive: true });
}
console.log(`${detected} of ${mutants.length} detected`);
if (detected !== mutants.length) process.exitCode = 1;
