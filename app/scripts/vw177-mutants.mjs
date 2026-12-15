// VW177: change one behavior at a time in a copy and require its test to fail.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
const route = "app/api/read/image-en/[slug]/[page]/route.ts";
const link = "lib/page-image-link.ts";
const mode = "lib/image-mode.ts";
const panel = "components/PageImageEn.tsx";
const filesReader = "Files: reader gets the English picture";
const signedReader = "Signed: reader gets a 600 second link to the English folder";
const readerControls = "The Reader picture panel has the switch and one Rotate button";
const mutants = [
  ["No link access", route, "allowLink: true", "allowLink: false", "Files: link gets the English picture"],
  ["Staff only", route, "await guardReader(req, { mutating: false, allowLink: true })", 'await guardReader(req, { mutating: false, allowLink: true }).then((g) => !isResponse(g) && g.user.role === "reader" ? new Response(null, { status: 403 }) : g)', filesReader],
  ["No approval check", "lib/htv-api.ts", "if (!g.user.approved)", "if (false)", "An account that waits for approval gives 403"],
  ["No page ID check", route, "!/^p\\d{3,4}$/.test(page)", "false", "A bad page ID gives 400 before a catalog read"],
  ["Articles get images", route, 'info?.kind === "web-article" || ', "", "An article gives 404 in both sources"],
  ["Page zero gets an image", route, "n < 1 || ", "", "Page zero gives 404 in both sources"],
  ["No page maximum", route, "n > pages || ", "", "A page above the count gives 404 in both sources"],
  ["No book digit check", route, " || page.length - 1 !== idDigits(pages)", "", "An incorrect digit count gives 404 in both sources"],
  ["Original folder in redirect", route, "`${slug}_en`", "slug", signedReader],
  ["Wrong signature input", link, "`${file}:${exp}`", '`${file.replace("_en/", "/")}:${exp}`', signedReader],
  ["Wrong link lifetime", link, "LINK_SECONDS = 600", "LINK_SECONDS = 900", signedReader],
  ["Cached redirect", link, "private, no-store", "private, max-age=30", signedReader],
  ["Cached picture too long", route, "private, max-age=30", "private, max-age=600", filesReader],
  ["Controls on the saved copy", mode, "return !o.offline;", "return true;", "The offline copy shows the original without either control"],
  ["No controls for a Reader", mode, "return !o.offline;", 'return !o.offline && o.role !== "reader";', readerControls],
  ["No Rotate button marker", panel, " data-rotate>", ">", readerControls],
  ["Rotate goes left", panel, "nextTurn(turn, 1)", "nextTurn(turn, -1)", "The Rotate button takes one clockwise step"],
];

const { base } = await madeUpRoot("vw177-mutants-");
const copy = path.join(base, "app");
let detected = 0;
try {
  for (const rel of ["lib", "components", "package.json", route, "scripts/vw-test-kit.mjs", "scripts/vw177-test.mjs"]) {
    await fs.cp(path.join(app, rel), path.join(copy, rel), { recursive: true });
  }
  await fs.symlink(path.join(app, "node_modules"), path.join(copy, "node_modules"), "dir");
  const hook = "data/scripts/pocketbase/pb_hooks/page_images.pb.js";
  await fs.cp(path.join(app, "..", hook), path.join(base, hook));
  const run = () => spawnSync(process.execPath, ["scripts/vw177-test.mjs"], { cwd: copy, encoding: "utf8", timeout: 15000 });
  const control = run();
  assert.equal(control.status, 0, `${control.stdout}\n${control.stderr}`);
  for (const [name, rel, before, after, test] of mutants) {
    const file = path.join(copy, rel);
    const src = await fs.readFile(file, "utf8");
    assert.equal(src.split(before).length, 2, `${name}: need one change point`);
    await fs.writeFile(file, src.replace(before, () => after));
    try {
      const { status, stdout, stderr } = run();
      const caught = status === 1 && stdout.split("\n").includes(`FAIL  ${test}`);
      if (caught) detected++;
      console.log(`${caught ? "detected" : "MISSED"}  ${name}`);
      if (!caught) console.log(`${stdout}\n${stderr}`);
    } finally {
      await fs.writeFile(file, src);
    }
  }
} finally {
  await fs.rm(base, { recursive: true, force: true });
}
console.log(`${detected} of ${mutants.length} detected`);
process.exitCode = detected === mutants.length ? 0 : 1;
