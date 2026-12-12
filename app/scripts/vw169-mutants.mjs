// Unit VW169 (Q-A 5:4.3 to 5:4.5): reapply one old rule at a time in a test copy.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

assert.ok(process.env.TMPDIR, "Set TMPDIR to the unit folder");
const tmp = realpathSync(process.env.TMPDIR);
assert.doesNotMatch(tmp, /^\/(?:private\/)?tmp(?:\/|$)/, "Use the unit folder, not /tmp");
const app = fileURLToPath(new URL("../", import.meta.url));
const fixture = mkdtempSync(join(tmp, "vw169-mutants-"));
const settings = "components/BandSettings.tsx";
const list = "components/ReaderComponentList.tsx";
const sliders = "components/ReaderSettingsRows.tsx";
const book = "components/ReaderBook.tsx";
const heading = "app/translate/page.tsx";
const style = "lib/close-button-class.ts";
const test = "scripts/vw169-test.mjs";
for (const file of [settings, list, sliders, book, heading, style, test, "scripts/vw-test-kit.mjs", "components/useAnchorPlace.ts", "lib/anchor-dom.ts", "lib/anchor-place.ts", "lib/htv-settings.ts"]) {
  const to = join(fixture, file);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(join(app, file), to);
}
symlinkSync(join(app, "node_modules"), join(fixture, "node_modules"), "dir");

const ring = " focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const shared = "className={CLOSE_BUTTON_CLASS}";
const dropRing = (name) => `className={${name}.replace(${JSON.stringify(ring)}, "")}`;
const settingsCase = "Settings Close uses the shared style";
const listCase = "Components Close uses the shared style";
const mutants = [
  ["Settings Close ring", settings, "data-band-settings-close", shared, dropRing("CLOSE_BUTTON_CLASS"), settingsCase],
  ["Components Close ring", list, "data-components-close", shared, dropRing("CLOSE_BUTTON_CLASS"), listCase],
  ["Size ring", sliders, "data-setting-size", "className={sliderClass}", dropRing("sliderClass"), "Size slider uses the shared focus ring in both views"],
  ["Line height ring", sliders, "data-setting-line", "className={sliderClass}", dropRing("sliderClass"), "Line height slider uses the shared focus ring in both views"],
  ["Components checkbox ring", list, "data-component-check", ring, "", "Components checkboxes use the focus ring"],
  ["Leave focus mode ring", book, "data-focus-leave", ring, "", "Leave focus mode uses the focus ring and keeps its position"],
  ["Old Components Close style", list, "data-components-close", shared, 'className="min-h-[44px] rounded border border-line px-3 text-sm md:min-h-0 md:px-2"', listCase],
  ["Old book list heading", heading, "<h1", ">Books</h1>", ">Books for human translation</h1>", "The book list heading reads Books and keeps its classes"],
  ["Phone minimum height", style, "export const CLOSE_BUTTON_CLASS", " max-md:min-h-11", "", "The Close style has the Settings size and focus ring"],
];

const run = () => spawnSync(process.execPath, [test], { cwd: fixture, encoding: "utf8" });
const baseline = run();
assert.equal(baseline.status, 0, baseline.stderr || baseline.stdout);
let detected = 0;
for (const [name, file, marker, before, after, expected] of mutants) {
  const target = join(fixture, file);
  const original = readFileSync(target, "utf8");
  const lines = original.split("\n");
  const hits = lines.map((line, index) => (line.includes(marker) && line.includes(before) ? index : -1)).filter((index) => index >= 0);
  assert.equal(hits.length, 1, `Expected one source line for ${name}`);
  const [index] = hits;
  lines[index] = lines[index].replace(before, after);
  try {
    writeFileSync(target, lines.join("\n"));
    const result = run();
    const failures = result.stdout?.split("\n").filter((line) => line.startsWith("FAIL  "));
    if (result.status === 1 && failures?.length === 1 && failures[0] === `FAIL  ${expected}`) {
      detected++;
      console.log(`Detected: ${name}`);
    } else {
      console.error(`Missed: ${name}\n${result.stdout ?? ""}${result.stderr ?? ""}`);
    }
  } finally {
    writeFileSync(target, original);
  }
}
console.log(`${detected} of ${mutants.length} mutants detected`);
process.exitCode = detected === mutants.length ? 0 : 1;
