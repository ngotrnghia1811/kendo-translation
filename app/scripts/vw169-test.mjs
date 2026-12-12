// Unit VW169 (Q-A 5:4.3 to 5:4.5): test the Close buttons, book list heading and focus rings without a server.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

installAppHooks(fileURLToPath(new URL("../", import.meta.url)));
const { CLOSE_BUTTON_CLASS } = await import("../lib/close-button-class.ts");
const { default: ReaderSettingsRows } = await import("../components/ReaderSettingsRows.tsx");
const { default: ReaderComponentList } = await import("../components/ReaderComponentList.tsx");
const { READER_DEFAULTS } = await import("../lib/htv-settings.ts");
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const { check, done } = checker();

const tagFor = (text, tag, marker) => {
  const hits = text.match(new RegExp(`<${tag}\\b(?:=>|[^>])*\\s${marker}\\b(?:=>|[^>])*>`, "g")) ?? [];
  assert.equal(hits.length, 1, `Expected one ${tag} with ${marker}`);
  return hits[0];
};

await check("The Close style has the Settings size and focus ring", () => {
  assert.equal(CLOSE_BUTTON_CLASS, `rounded border border-line px-3 py-1 text-sm max-md:min-h-11 ${ring}`);
});

for (const [name, file, marker] of [
  ["Settings", "BandSettings", "data-band-settings-close"],
  ["Components", "ReaderComponentList", "data-components-close"],
]) {
  await check(`${name} Close uses the shared style`, () => {
    const text = source(`components/${file}.tsx`);
    const button = tagFor(text, "button", marker);
    assert.match(text, /import \{ CLOSE_BUTTON_CLASS \} from "@\/lib\/close-button-class";/);
    assert.match(button, /\btype="button"/);
    assert.match(button, /\bonClick=\{onClose\}/);
    assert.match(button, /\bclassName=\{CLOSE_BUTTON_CLASS\}/);
    assert.match(text.slice(text.indexOf(button) + button.length), /^\s*Close\s*<\/button>/);
    assert.equal((text.match(/>\s*Close\s*<\/button>/g) ?? []).length, 1);
  });
}

await check("The book list heading reads Books and keeps its classes", () => {
  const text = source("app/translate/page.tsx");
  assert.deepEqual(text.match(/<h1\b[^>]*>[^<]*<\/h1>/g), ['<h1 className="text-xl font-semibold tracking-tight">Books</h1>']);
  assert.doesNotMatch(text, /Books for human translation/);
});

const settings = { s: READER_DEFAULTS, onChange() {} };
for (const [name, marker] of [["Size", "data-setting-size"], ["Line height", "data-setting-line"]]) {
  await check(`${name} slider uses the shared focus ring in both views`, () => {
    assert.match(tagFor(source("components/ReaderSettingsRows.tsx"), "input", marker), /\bclassName=\{sliderClass\}/);
    for (const firstVisitTheme of [undefined, { value: "light", onPick() {} }]) {
      const html = renderToStaticMarkup(h(ReaderSettingsRows, { ...settings, firstVisitTheme }));
      const classes = firstVisitTheme ? "w-full" : "w-full max-md:min-h-[44px]";
      assert.ok(tagFor(html, "input", marker).includes(`class="${classes} ${ring}"`));
    }
  });
}

await check("Components checkboxes use the focus ring", () => {
  const text = source("components/ReaderComponentList.tsx");
  assert.ok(tagFor(text, "input", "data-component-check").includes(`className="mt-1 ${ring}"`));
  const state = { checked: false, disabled: false, note: "" };
  const model = { rows: [{ ...state, id: "ja", name: "Original text" }], pair: state, terms: state };
  const html = renderToStaticMarkup(h(ReaderComponentList, { model, onToggle() {}, onPair() {}, onTerms() {}, onReset() {}, onClose() {} }));
  const boxes = html.match(/<input\b[^>]*\bdata-component-check\b[^>]*>/g) ?? [];
  assert.deepEqual(boxes.map((box) => box.match(/data-component-check="([^"]+)"/)?.[1]), ["ja", "pair", "terms"]);
  for (const box of boxes) assert.ok(box.includes(`class="mt-1 ${ring}"`));
});

await check("Leave focus mode uses the focus ring and keeps its position", () => {
  const text = source("components/ReaderBook.tsx");
  const button = tagFor(text, "button", "data-focus-leave");
  assert.match(button, /onClick=\{\(\) => save\(\{ focus: false \}\)\}/);
  assert.ok(button.includes(`className="fixed bottom-4 right-4 z-50 min-h-[44px] rounded border border-line bg-white px-3 text-sm shadow ${ring}"`));
  assert.match(text.slice(text.indexOf(button) + button.length), /^\s*Leave focus mode \(Esc\)\s*<\/button>/);
});

done();
