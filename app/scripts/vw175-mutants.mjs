import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const app = realpathSync(process.cwd());
const unit = realpathSync(process.env.VW175_UNIT ?? ".");
const tmp = realpathSync(process.env.TMPDIR);
assert.equal(app, join(unit, "app"));
assert.equal(tmp, join(unit, "tmp"));
const flags = "lib/book-flags.ts", layout = "lib/reader-layout.ts", stages = "lib/htv-stages.ts";
const script = "scripts/sync-runs.mjs", route = "app/api/admin/book-flags/route.ts", reader = "lib/reader-data.ts";
const cases = [
  ["ED_3 defaults off", "seven defaults", flags, "ed3: true, placeholder:", "ed3: false, placeholder:"],
  ["Placeholder defaults off", "seven defaults", flags, "placeholder: true, image:", "placeholder: false, image:"],
  ["failed read turns all off", "failed flag defaults", "lib/pb.ts", ".catch(() => null));\n}", ".catch(() => ({ ed0: false, ed1: false, ed2: false, ed3: false, placeholder: false, image: false, human: false })));\n}"],
  ["Reader bypass", "role flags", flags, 'role === "translator" ||', 'role === "reader" || role === "translator" ||'],
  ["filter staff", "role flags", flags, 'role === "translator" || role === "admin" || ', ""],
  ["hidden menu item", "menu visibility", layout, '.filter((id) => work[id] && (!index.panelFlags || visibleFor("reader", index.panelFlags, id)))', '.filter((id) => work[id] || id === "agent")'],
  ["workHas returns the flag alone", "menu at default flags keeps today's list", layout, "agent: index.agentPages.length > 0", "agent: flags?.ed3 ?? index.agentPages.length > 0"],
  ["hide Japanese", "original stays", flags, '  agent: "ed3",', '  ja: "ed3", agent: "ed3",'],
  ["omit new panel names", "component ids", layout, /  agent_ed[012]: "AI translation ED_[012]",\n/g, ""],
  ["drop saved panel ids", "saved settings", "lib/htv-settings.ts", /("image", "ja", "agent", )"agent_ed0", "agent_ed1", "agent_ed2", ("human")/g, "$1$2"],
  ["align by ED item id", "align by refs", stages, "const refs = itemsRefs(it.ja_refs);", "const refs = itemsRefs([it.item_id]);"],
  ["join nearest later", "nearest earlier", stages, "x.n < lineNumber", "x.n > lineNumber"],
  ["twin of the first entry marks aligned", "first ED_0 reference needs no note", stages, "if (!twin || hit !== 0) moved.add(row);", "if (!twin || hit !== 0 || twin.id !== refs[hit]) moved.add(row);"],
  ["accept zero lines", "empty stage", stages, "if (!parts.lines?.length) return null;", "if (!parts.lines?.length) return [];"],
  ["TS side falls back to model result", "TS_3 model result without item IDs gives no rows and no error", stages, "const groups = sentenceGroups({ lines: items(tsAfter?.lines), block_title: items(tsAfter?.block_title) });", "const groups = sentenceGroups(stageParts(ts3));"],
  ["caption page keeps the stage rows", "caption page has no stage rows", stages, 'if (!groups.some((g) => g.part === "lines")) return null;', "if (!groups.length) return null;"],
  ["delete stage outside scope", "S2 scoped stage cleanup", script, "for (const s of serverStages?.get(r.pageId)?.values() ?? [])", "for (const s of [...serverStages.values()].flatMap((m) => [...m.values()]).filter((s) => s.id === 'drop-stage' || s.id === 'keep-stage'))", true],
  ["S2 writes book flags", "S2 never writes flags", script, 'if (s.action === "create") await pb.call("POST", url, s.body);', 'if (s.action === "create") { await pb.call("POST", url, s.body); await pb.call("POST", "/api/collections/book_flags/records", {}); }', true],
  ["allow Reader PUT", "Admin route role denials", route, "mutating: true, admin: true", "mutating: true, admin: false"],
  ["omit actor", "Admin creates and patches flags", route, "flag, value, g.user.id", 'flag, value, ""'],
  ["six controls", "Admin static markup", "components/BookFlagCard.tsx", "BOOK_FLAG_KEYS.map", "BOOK_FLAG_KEYS.slice(0, 6).map"],
  ["read default stages", "no default stage read", reader, "STAGE_KEYS.filter((stage) => flags[stage])", "[...STAGE_KEYS]"],
  ["send hidden ED_3", "hidden ED3 API payload", "app/api/read/page/route.ts", "g.user.role", '"admin"'],
];

let detected = 0;
for (const [name, check, file, before, after, s2] of cases) {
  const dir = mkdtempSync(join(tmp, "vw175-mutant-"));
  try {
    for (const rel of ["lib", "components", "app", "scripts", "package.json"]) cpSync(join(app, rel), join(dir, rel), { recursive: true });
    symlinkSync(join(app, "node_modules"), join(dir, "node_modules"), "dir");
    const target = join(dir, file), source = readFileSync(target, "utf8");
    const changed = source.replace(before, after);
    assert.notEqual(changed, source, `No mutation: ${name}`);
    writeFileSync(target, changed);
    const test = s2 ? "scripts/vw175-s2-test.mjs" : "scripts/vw175-test.mjs";
    const run = spawnSync(process.execPath, [test], { cwd: dir, env: { ...process.env, VW175_CHECK: check }, encoding: "utf8", timeout: 20000 });
    if (run.status === 1 && run.stdout.includes(`FAIL ${check}:`) && run.stdout.includes("0 passed, 1 failed")) {
      detected++;
      console.log(`PASS ${name} => ${check}`);
    } else {
      console.log(`FAIL ${name}: exit ${run.status}\n${run.stdout}${run.stderr}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
console.log(`${detected} of ${cases.length} detected`);
process.exitCode = detected === cases.length ? 0 : 1;
