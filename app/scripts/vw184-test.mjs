// VW184 (Q-A 5:68.5): A Chinese-original book shows a note above the Original text and marks that text as traditional Chinese.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = realpathSync(process.cwd());
const unit = realpathSync(process.env.VW184_UNIT ?? ".");
const tmp = path.join(unit, "tmp");
assert.equal(path.basename(unit), "VW184");
assert.equal(realpathSync(process.env.TMPDIR), tmp);
assert.ok(app === path.join(unit, "app") || app.startsWith(tmp + path.sep));
globalThis.fetch = () => { throw new Error("Network calls are not allowed."); };
installAppHooks(app, "/read");
const { check, done } = checker();
const { FONT_STACKS } = await import("../lib/htv-settings.ts");
const { mergeBookFlags } = await import("../lib/book-flags.ts");
const L = await import("../lib/reader-layout.ts");
const { default: ReaderPageView } = await import("../components/ReaderPageView.tsx");
// The new file is absent in the base files. Then each check fails by its own name and the Japanese checks still run.
const S = await import("../lib/source-language.ts").catch(() => ({}));

const ZH = "chinese_translation_sword_theory_part1";
// BEGIN CASES (the capture script of the base run copies the lines up to END CASES)
const sha = (text) => createHash("sha256").update(text).digest("hex");
const settings = (r = {}) => L.effectiveSettings(r, "page");
const book = { images: true, agentPages: [1], humanPages: [], v1Pages: [] };
const article = { ...book, images: false, agentPages: [], humanPages: [1] };
const withTs0 = { ...book, panelFlags: mergeBookFlags({ ts0: true }) };
const pageOf = (slug, patch = {}) => {
  const pageId = `${slug}/p001`;
  const row = { key: `${pageId}/ts3/L01-L01`, ja: "Japanese text", jaMarks: [], part: "lines", agent: { text: "English text", marks: [] }, human: null };
  const ts0 = [{ key: `${pageId}/ts0/T01`, text: "Title text", part: "block_title" }, { key: `${pageId}/ts0/L01`, text: "Line text", part: "lines" }];
  return { pageId, n: 1, name: "Page 1", label: {}, extras: [], v1: [], hasAgent: true, hasHuman: false, rows: [row], stages: { ts0: { rows: ts0, extras: [] } }, ...patch };
};
const articleOf = (slug) => {
  const page = pageOf(slug);
  return { ...page, hasAgent: false, hasHuman: true, rows: [{ ...page.rows[0], web: true, human: { text: "Human text", facts: [] } }] };
};
const caption = { id: "c1", kind: "caption", ja: "Caption original", en: "Caption English" };
const render = (page, { kind = "book", work = book, s = settings(), focus = false } = {}) => renderToStaticMarkup(createElement(ReaderPageView, {
  data: page, s, kind, images: work.images, work: L.workHas(work), imageOk: true, band: false, focus, actions: {}, onPick() {},
}));
// Each case builds the page for one slug. Its name is the name of the golden entry.
const CASES = {
  "book pair": (slug) => render(pageOf(slug)),
  "article pair": (slug) => render(articleOf(slug), { kind: "article", work: article }),
  "single Original text": (slug) => render(pageOf(slug), { s: settings({ shown: { book: ["ja"] } }) }),
  "single Original text in Focus mode": (slug) => render(pageOf(slug), { s: settings({ shown: { book: ["ja"] } }), focus: true }),
  "three single panels": (slug) => render(pageOf(slug), { s: settings({ pair: false, shown: { book: ["image", "ja", "agent"] } }) }),
  "TS_0 panel": (slug) => render(pageOf(slug), { work: withTs0, s: settings({ shown: { book: ["ts0"] } }) }),
  "photo captions": (slug) => render(pageOf(slug, { extras: [caption] })),
  "gothic font": (slug) => render(pageOf(slug), { s: settings({ fontJa: "gothic" }) }),
};
// END CASES

// Hashes of the markup of the base files (commit 4c17f9c) for the Japanese slug "book". They prove that a Japanese book and an article stay byte-identical.
const GOLDEN = {
  "book pair": "0d7df140c7adfeffc67d0d74c4e10e57910652db6cd91f078a9b521c8fa42883",
  "article pair": "3d8a72cfeb52214a101bb0a83ed268ac009b7faf687b1359d87963ec3f2267c3",
  "single Original text": "4c7a0259b24a5eff477670e39ab4db4244d4550f662d776a5f5981ab22051403",
  "single Original text in Focus mode": "4b7c7b8c329439dfcd4a7a92c92e4aee486518afe7202b07b3bb659e069954d6",
  "three single panels": "b5ada99ca5393e7bc6194003d055e941139ade79bf8a8a7166f6485d267a5563",
  "TS_0 panel": "a8e44c038d3d5f6d84dd802ddfee24d06e9fc7420de5f024c31549773f78d339",
  "photo captions": "4f785f2d8d3f2dbafb016015aa532841dc2fb5b2835f84e8299acab8658f8bf2",
  "gothic font": "01edaad779c20fc63461b92f1475ba6465c98286bddcced260b1a19f52ade326",
};

const count = (text, part) => text.split(part).length - 1;
const pairBody = (html) => html.match(/<section[^>]*data-panel="pair"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? "";
const panelOf = (html, id) => html.match(new RegExp(`<section[^>]*data-panel="${id}"[^>]*>[\\s\\S]*?</section>`))?.[0] ?? "";
const NOTE_TAG = "data-source-note";
const noteText = (html) => html.match(/<p[^>]*data-source-note[^>]*>([^<]*)<\/p>/)?.[1];
const jaTag = (html) => html.match(/<p lang="([^"]+)" style="font-family:(.*?);font-size:[^"]*"[^>]*data-ja/);
const fontOf = (html) => jaTag(html)?.[2].replaceAll("&quot;", '"');

await check("The map gives zh for the Chinese book", () => assert.equal(S.sourceLanguage(ZH), "zh"));
await check("The map gives ja for another slug, an empty slug and no slug", () => {
  for (const slug of ["kodass200_full", "book", "", undefined, "constructor", "__proto__", "toString"]) assert.equal(S.sourceLanguage(slug), "ja");
});
await check("The map names only the Chinese book", () => {
  assert.deepEqual(Object.keys(S.SOURCE_LANGUAGE), [ZH]);
  assert.deepEqual(Object.values(S.SOURCE_LANGUAGE), ["zh"]);
  const source = readFileSync(path.join(app, "lib/source-language.ts"), "utf8");
  assert.deepEqual(source.match(/"[a-z0-9]+(?:_[a-z0-9]+)+"/g), [`"${ZH}"`]);
});
await check("The HTML language code of zh is zh-Hant and the code of ja is ja", () => {
  assert.equal(S.sourceHtmlLang("zh"), "zh-Hant");
  assert.equal(S.sourceHtmlLang("ja"), "ja");
});

await check("The note exists for zh only and the page id gives the slug", () => {
  assert.equal(S.sourceNote("zh"), S.ZH_SOURCE_NOTE);
  assert.equal(S.sourceNote("ja"), null);
  assert.equal(S.sourceLanguageOfPage(`${ZH}/p001`), "zh");
  assert.equal(S.sourceLanguageOfPage("book/p001"), "ja");
});
await check("A Chinese book pair panel shows the note once above the Original text", () => {
  const html = CASES["book pair"](ZH);
  assert.equal(count(html, NOTE_TAG), 1);
  assert.ok(html.indexOf(NOTE_TAG) > html.indexOf('data-panel="pair"'));
  assert.ok(html.indexOf(NOTE_TAG) < html.indexOf("data-ja"));
  assert.equal(noteText(html), S.ZH_SOURCE_NOTE);
  assert.match(html, /<p class="mb-2 text-sm text-muted" data-source-note/);
});
await check("The note text is one constant that no component repeats", () => {
  assert.equal(typeof S.ZH_SOURCE_NOTE, "string");
  assert.match(S.ZH_SOURCE_NOTE, /Chinese/);
  const source = readFileSync(path.join(app, "components/ReaderPageView.tsx"), "utf8");
  assert.equal(source.includes(S.ZH_SOURCE_NOTE), false);
});
await check("A Chinese book pair panel marks the Original text as zh-Hant and not as ja", () => {
  const html = CASES["book pair"](ZH);
  assert.equal(jaTag(html)?.[1], "zh-Hant");
  assert.equal(count(html, 'lang="ja"'), 0);
  assert.match(pairBody(html), /<p lang="zh-Hant"[^>]*data-ja[^>]*>Japanese text<\/p>/);
});
await check("A Chinese book keeps lang en on the English text", () => {
  const html = CASES["book pair"](ZH);
  assert.match(html, /<p lang="en"[^>]*data-en/);
  assert.doesNotMatch(html, /<p lang="zh-Hant"[^>]*data-en/);
  assert.equal(count(html, 'lang="zh-Hant"'), count(html, "data-ja"));
});
await check("The Original text of a Chinese book starts its font list with traditional Chinese fonts", () => {
  const serif = fontOf(CASES["book pair"](ZH));
  const sans = fontOf(CASES["gothic font"](ZH));
  assert.match(serif, /^"Songti TC", "Noto Serif TC", "PMingLiU", /);
  assert.match(sans, /^"PingFang TC", "Noto Sans TC", "Microsoft JhengHei", /);
  assert.ok(serif.endsWith(FONT_STACKS.mincho));
  assert.ok(sans.endsWith(FONT_STACKS.gothic));
});
await check("A Chinese book shows the note once on a single Original text panel", () => {
  const html = CASES["single Original text"](ZH);
  assert.equal(count(html, NOTE_TAG), 1);
  assert.ok(html.indexOf(NOTE_TAG) > html.indexOf('data-panel="ja"'));
  assert.ok(html.indexOf(NOTE_TAG) < html.indexOf("data-ja"));
  assert.equal(count(html, 'lang="ja"'), 0);
});
await check("A Chinese book shows the note once in Focus mode", () => {
  const html = CASES["single Original text in Focus mode"](ZH);
  assert.equal(count(html, NOTE_TAG), 1);
  assert.equal(count(html, 'lang="zh-Hant"'), 1);
});
await check("A Chinese book shows the note once on a TS_0 panel", () => {
  const html = CASES["TS_0 panel"](ZH);
  assert.equal(count(html, NOTE_TAG), 1);
  assert.ok(html.indexOf(NOTE_TAG) > html.indexOf('data-panel="ts0"'));
  assert.ok(html.indexOf(NOTE_TAG) < html.indexOf("data-ja"));
  assert.equal(count(html, 'lang="zh-Hant"'), 2);
  assert.equal(count(html, 'lang="ja"'), 0);
});
await check("The note shows once for each page, not once for each line", () => {
  const page = pageOf(ZH);
  const rows = [1, 2, 3].map((n) => ({ ...page.rows[0], key: `${page.pageId}/ts3/L0${n}-L0${n}`, ja: `Line ${n}` }));
  const html = render({ ...page, rows });
  assert.equal(count(html, "data-ja"), 3);
  assert.equal(count(html, NOTE_TAG), 1);
});
await check("Three single panels of a Chinese book show the note once, in the Original text panel only", () => {
  const html = CASES["three single panels"](ZH);
  assert.equal(count(html, NOTE_TAG), 1);
  assert.ok(panelOf(html, "ja").includes(NOTE_TAG));
  assert.equal(panelOf(html, "image").includes(NOTE_TAG), false);
  assert.equal(panelOf(html, "agent").includes(NOTE_TAG), false);
});
await check("A Chinese book shows no note when no Original text is drawn", () => {
  const html = render(pageOf(ZH), { s: settings({ shown: { book: ["agent"] } }) });
  assert.match(html, /data-panel="agent"/);
  assert.equal(count(html, NOTE_TAG), 0);
});
await check("The photo caption Original text of a Chinese book is marked zh-Hant", () => {
  const html = CASES["photo captions"](ZH);
  assert.match(html, /<p lang="zh-Hant"[^>]*>Caption original<\/p>/);
  assert.equal(count(html, 'lang="ja"'), 0);
  assert.equal(count(html, NOTE_TAG), 1);
});
await check("The panel names and the component labels of a Chinese book stay the same", () => {
  const html = CASES["book pair"](ZH);
  assert.match(pairBody(html), /AI Transcript TS_3 and AI translation ED_3/);
  assert.match(html, /data-panel-tab="pair"/);
});

for (const [name, golden] of Object.entries(GOLDEN)) {
  await check(`A Japanese book gives the markup of the base files: ${name}`, () => {
    const html = CASES[name]("book");
    assert.equal(sha(html), golden);
    assert.equal(html.includes(NOTE_TAG), false);
    assert.equal(html.includes("zh-Hant"), false);
  });
}
await check("A slug that the map does not name gives the same markup as the Japanese book", () => {
  for (const name of Object.keys(CASES)) {
    const other = CASES[name]("another_book").replaceAll("another_book", "book");
    assert.equal(other, CASES[name]("book"), name);
  }
});
await check("The Japanese markup keeps lang ja and the same font stack", () => {
  const html = CASES["book pair"]("book");
  assert.equal(jaTag(html)?.[1], "ja");
  assert.equal(fontOf(html), FONT_STACKS.mincho);
  assert.equal(fontOf(CASES["gothic font"]("book")), FONT_STACKS.gothic);
});
await check("An article keeps lang ja and has no note", () => {
  const html = CASES["article pair"]("book");
  assert.equal(jaTag(html)?.[1], "ja");
  assert.equal(count(html, NOTE_TAG), 0);
});
done();
