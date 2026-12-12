import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = (file) => readFileSync(new URL(`../components/${file}.tsx`, import.meta.url), "utf8");
const files = ["ReaderSettingsRows", "ThemeSwitch", "PaneSettings", "PaneSettingsPicker", "ReaderComponentList"];
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const heading = source("HtvSignIn");
const failures = [];
let buttonCount = 0;
let closeCount = 0;

if (!/variant === "reader" \? "Sign in to read" : "Sign in to Translator Mode"/.test(heading)) {
  failures.push("HtvSignIn: expected the Reader and Translator Mode headings in their respective variants");
}
if (heading.includes("Sign in to the human-translation-view")) failures.push("HtvSignIn: old heading remains");

for (const file of files) {
  const text = source(file);
  const controls = [...text.matchAll(/<(button|a|\w+)\b((?:=>|[^>])*)>/g)].filter(([, tag, attrs]) =>
    tag === "button" || /\brole=["']button["']/.test(attrs));
  if (controls.length === 0) failures.push(`${file}: no buttons found`);
  for (const { 0: opener, 2: attrs, index } of controls) {
    const line = text.slice(0, index).split("\n").length;
    if (file === "ReaderComponentList" && /\bdata-components-close\b/.test(attrs) && /\bclassName=\{CLOSE_BUTTON_CLASS\}/.test(attrs)) {
      closeCount++;
      continue;
    }
    buttonCount++;
    const classes = opener.split(/\bclassName=/)[1] ?? "";
    if (!classes.includes(ring) && !/\bclassName=(?:\{|["'])[^>]*\bfocus-visible:[\w-]+/.test(opener)) {
      failures.push(`${file}:${line}: button has no focus-visible class`);
    }
  }
}

const seg = source("ReaderSettingsRows").split("function Seg<")[1]?.split("export default function")[0] ?? "";
const wrapper = seg.match(/<div role="group"[^>]*className="([^"]+)"/)?.[1].split(/\s+/) ?? [];
const ends = seg.match(/<button\b[\s\S]*?className=\{"([^"]+)"/)?.[1].split(/\s+/) ?? [];
if (!wrapper.includes("rounded") || wrapper.includes("overflow-hidden")) failures.push("Seg: keep the rounded wrapper without clipping the focus outline");
if (!["first:rounded-l-[calc(0.25rem_-_1px)]", "last:rounded-r-[calc(0.25rem_-_1px)]"].every((name) => ends.includes(name))) failures.push("Seg: round the first and last button ends");

assert.equal(closeCount, 1, "The Components Close button uses CLOSE_BUTTON_CLASS");
assert.deepEqual(failures, []);
console.log(`VW165: both sign-in variants and ${buttonCount} focus-visible button sites pass.`);
