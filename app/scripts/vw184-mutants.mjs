import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

// Unit VW184 (Q-A 5:68.5): each mutant breaks one rule of the Chinese-original note. The new test must fail on it.
const unit = realpathSync(process.env.VW184_UNIT);
const tmp = realpathSync(process.env.TMPDIR);
const app = realpathSync(process.cwd());
assert.equal(basename(unit), "VW184");
assert.equal(app, join(unit, "app"));
assert.equal(tmp, join(unit, "tmp"));
const lib = "lib/source-language.ts";
const view = "components/ReaderPageView.tsx";
const singleNote = '{id === "ja" || earlyTranscript ? sourceNoteNode : null}';
const cases = [
  ["The map gives zh for every slug", lib, '? SOURCE_LANGUAGE[slug] : "ja";', '? SOURCE_LANGUAGE[slug] : "zh";', "The map gives ja for another slug, an empty slug and no slug"],
  ["The map reads inherited keys", lib, "slug !== undefined && Object.prototype.hasOwnProperty.call(SOURCE_LANGUAGE, slug)", "slug !== undefined && SOURCE_LANGUAGE[slug] !== undefined", "The map gives ja for another slug, an empty slug and no slug"],
  ["The note shows for every language", lib, 'return lang === "zh" ? ZH_SOURCE_NOTE : null;', "return ZH_SOURCE_NOTE;", "The note exists for zh only and the page id gives the slug"],
  ["The lang attribute stays ja for a Chinese book", lib, 'return lang === "zh" ? "zh-Hant" : "ja";', 'return "ja";', "The HTML language code of zh is zh-Hant and the code of ja is ja"],
  ["A Japanese book gets zh-Hant", lib, 'return lang === "zh" ? "zh-Hant" : "ja";', 'return "zh-Hant";', "The HTML language code of zh is zh-Hant and the code of ja is ja"],
  ["The font list is not applied", lib, 'return lang === "zh" ? `${ZH_FONTS[font]}, ${stack}` : stack;', "return stack;", "The Original text of a Chinese book starts its font list with traditional Chinese fonts"],
  ["A Japanese book gets the Chinese fonts", lib, 'return lang === "zh" ? `${ZH_FONTS[font]}, ${stack}` : stack;', "return `${ZH_FONTS[font]}, ${stack}`;", "The Japanese markup keeps lang ja and the same font stack"],
  ["The note shows once for each line", view, '{r.ja ? jaNode(r.ja, r.jaMarks, r.part === "block_title") : null}', '{r.ja ? <>{sourceNoteNode}{jaNode(r.ja, r.jaMarks, r.part === "block_title")}</> : null}', "The note shows once for each page, not once for each line"],
  ["The English text gets zh-Hant", view, '<p lang="en" style={enStyle} className={title ? "font-semibold" : ""} data-en>', '<p lang={jaLang} style={enStyle} className={title ? "font-semibold" : ""} data-en>', "A Chinese book keeps lang en on the English text"],
  ["The photo caption keeps lang ja", view, "<p lang={jaLang} style={{ ...jaStyle, fontSize:", '<p lang="ja" style={{ ...jaStyle, fontSize:', "The photo caption Original text of a Chinese book is marked zh-Hant"],
  ["The pair panel has no note", view, "{sourceNoteNode}\n            {pageLine(enId)}", "{pageLine(enId)}", "A Chinese book pair panel shows the note once above the Original text"],
  ["The single Original text panel has no note", view, singleNote, "{null}", "A Chinese book shows the note once on a single Original text panel"],
  ["The TS_0 panel has no note", view, singleNote, '{id === "ja" ? sourceNoteNode : null}', "A Chinese book shows the note once on a TS_0 panel"],
  ["Every single panel shows the note", view, singleNote, "{sourceNoteNode}", "Three single panels of a Chinese book show the note once, in the Original text panel only"],
  ["The component repeats the note text", view, "      {sourceNoteText}\n", "      The original of this book is in Chinese.\n", "The note text is one constant that no component repeats"],
  ["The Original text keeps lang ja in the pair panel", view, "<p lang={jaLang} style={jaStyle}", '<p lang="ja" style={jaStyle}', "A Chinese book pair panel marks the Original text as zh-Hant and not as ja"],
];

let detected = 0;
for (const [name, file, before, after, check] of cases) {
  const copy = mkdtempSync(join(tmp, "vw184-mutant-"));
  try {
    for (const rel of ["lib", "components", "scripts", "package.json"]) cpSync(join(app, rel), join(copy, rel), { recursive: true });
    symlinkSync(join(app, "node_modules"), join(copy, "node_modules"), "dir");
    const target = join(copy, file), source = readFileSync(target, "utf8");
    assert.equal(source.split(before).length, 2, `Expected one match: ${name}`);
    writeFileSync(target, source.replace(before, () => after));
    const result = spawnSync(process.execPath, ["scripts/vw184-test.mjs"], { cwd: copy, encoding: "utf8", timeout: 20000 });
    const output = result.stdout + "\n" + result.stderr;
    if (result.status === 1 && output.split("\n").includes(`FAIL  ${check}`) && /\d+ passed, [1-9]\d* failed/.test(output)) {
      detected++;
      console.log(`Detected ${name}: ${check}`);
    } else {
      console.error(`Not detected ${name}: ${check}\n${output}`);
    }
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}
console.log(`${detected} of ${cases.length} detected`);
if (detected !== cases.length) process.exitCode = 1;
