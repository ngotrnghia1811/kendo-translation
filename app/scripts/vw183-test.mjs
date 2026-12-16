// VW183: The first book layout can pair Original text and AI translation ED_3.
import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = realpathSync(process.cwd());
const unit = realpathSync(process.env.VW183_UNIT ?? ".");
const tmp = path.join(unit, "tmp");
assert.equal(path.basename(unit), "VW183");
assert.equal(realpathSync(process.env.TMPDIR), tmp);
assert.ok(app === path.join(unit, "app") || app.startsWith(tmp + path.sep));
globalThis.fetch = () => { throw new Error("Network calls are not allowed."); };
installAppHooks(app, "/read");
const { check, done } = checker();
const { DEFAULT_COMPONENT_ORDER, LAYOUT_DEFAULTS, legacyLayout } = await import("../lib/htv-settings.ts");
const L = await import("../lib/reader-layout.ts");
const { default: ReaderPageView } = await import("../components/ReaderPageView.tsx");

const has = (...ids) => Object.fromEntries([...DEFAULT_COMPONENT_ORDER, "enorig", "terms"].map((id) => [id, ids.includes(id)]));
const both = has("image", "ja", "agent");
const resolve = (page, { shown, kind = "book", imageOk = true, order = DEFAULT_COMPONENT_ORDER } = {}) => L.resolveLayout(page, order, shown, kind, imageOk);
for (const [name, page, options, ids] of [
  ["First book layout places the image before both texts", both, {}, ["image", "ja", "agent"]],
  ["First book layout keeps both texts without the image", both, { imageOk: false }, ["ja", "agent"]],
  ["First book layout does not add absent Original text", has("image", "agent"), {}, ["image", "agent"]],
  ["First book layout keeps the Human version rule", has("image", "ja", "human"), {}, ["image", "human"]],
  ["First book layout keeps the early ED rule", has("image", "ja", "agent_ed0"), {}, ["image", "agent_ed0"]],
  ["First book layout keeps the v1 EN rule", has("image", "ja", "v1en"), {}, ["image", "v1en"]],
  ["First book layout draws Original text when no English text exists", has("image", "ja"), {}, ["image", "ja"]],
  ["First book layout draws the only Human version", has("image", "human"), {}, ["image", "human"]],
  ["First book layout draws the only v1 EN placeholder", has("image", "v1en"), {}, ["image", "v1en"]],
  ["First book layout draws no panel without data", has(), {}, []],
  ["First article layout keeps Original text and Human version", has("ja", "human"), { kind: "article" }, ["ja", "human"]],
  ["First book layout uses the saved panel order", both, { order: ["agent", "image", "ja"] }, ["agent", "image", "ja"]],
  ["First book layout returns if no checked panel has data", both, { shown: ["human"] }, ["image", "ja", "agent"]],
]) {
  await check(name, () => assert.deepEqual(resolve(page, options), { ids, missing: [], others: [], first: true }));
}
await check("A saved checked list wins over the first book layout", () => {
  assert.deepEqual(resolve(both, { shown: ["image", "agent"] }), { ids: ["image", "agent"], missing: [], others: ["ja"], first: false });
});

const single = (id) => ({ ids: [id], pair: false });
const pair = (...ids) => ({ ids, pair: true });
await check("Pairing groups the two book texts after the image", () => {
  assert.deepEqual(L.groupsOf(["image", "ja", "agent"], true), [single("image"), pair("ja", "agent")]);
});
await check("Pairing off keeps three book panels", () => {
  assert.deepEqual(L.groupsOf(["image", "ja", "agent"], false), ["image", "ja", "agent"].map(single));
});
await check("Pairing groups both article texts", () => {
  assert.deepEqual(L.groupsOf(["ja", "human"], true), [pair("ja", "human")]);
});

const settings = (r = {}) => L.effectiveSettings(r, "page");
await check("The layout default has Bilingual pairing on", () => assert.equal(LAYOUT_DEFAULTS.pair, true));
await check("An account without a saved pair value starts with pairing on", () => {
  assert.equal(settings().pair, true);
  assert.equal(settings({ shown: { book: ["ja", "agent"] } }).pair, true);
});
await check("A saved pair value wins with or without old keys", () => {
  for (const pair of [true, false]) {
    assert.equal(settings({ pair }).pair, pair);
    assert.equal(settings({ text: "pair", en: "human", pair }).pair, pair);
  }
});
const legacy = [
  [{ text: "en" }, ["agent"], false],
  [{ text: "ja" }, ["ja"], false],
  [{ text: "en", en: "human" }, ["human"], false],
  [{ text: "pair", en: "human" }, ["ja", "human"], true],
];
await check("Old text keys do not switch pairing off", () => {
  for (const [r, ids] of legacy) {
    assert.equal(settings(r).pair, true);
    assert.deepEqual(settings(r).shown, { book: ["image", ...ids], article: ids });
  }
});
await check("The old key conversion keeps its original outputs", () => {
  for (const [r, ids, pair] of legacy) assert.deepEqual(legacyLayout(r), { shown: { book: ["image", ...ids], article: ids }, pair });
  assert.equal(legacyLayout({}), null);
});

const book = { images: true, agentPages: [1], humanPages: [], v1Pages: [] };
const menu = (s) => L.listColumns(L.componentRows(book, s, both, resolve(both, { shown: s.shown?.book }), null, true, "book", true))
  .flatMap((column) => column.rows).find((row) => row.name === "Bilingual pairing");
await check("The first book layout enables the checked pairing row", () => {
  const { checked, disabled, note } = menu(settings());
  assert.deepEqual({ checked, disabled, note }, { checked: true, disabled: false, note: "" });
});
await check("The pairing row keeps its note when Original text is unchecked", () => {
  const { checked, disabled, note } = menu(settings({ shown: { book: ["image", "agent"] } }));
  assert.deepEqual({ checked, disabled, note }, { checked: true, disabled: true, note: "Needs Original text and one English text" });
});
await check("Reset layout restores the pair default", () => {
  const source = readFileSync(path.join(app, "components/ReaderBook.tsx"), "utf8");
  assert.match(source, /function resetLayout\(\) \{\s*setS\(\(x\) => \(\{[^\n]*\bpair: LAYOUT_DEFAULTS\.pair\b/);
  assert.equal(LAYOUT_DEFAULTS.pair, true);
});

const pageId = "book/p001";
const row = { key: `${pageId}/ts3/L01-L01`, ja: "Japanese text", jaMarks: [], part: "lines", agent: { text: "English text", marks: [] }, human: null };
const data = { pageId, n: 1, name: "Page 1", label: {}, extras: [], v1: [], hasAgent: true, hasHuman: false, rows: [row] };
const view = (page, kind, work) => renderToStaticMarkup(createElement(ReaderPageView, {
  data: page, s: settings(), kind, images: work.images, work: L.workHas(work), imageOk: true, band: false, focus: false, actions: {}, onPick() {},
}));
const panelIds = (html) => [...html.matchAll(/<section[^>]*data-panel="([^"]+)"/g)].map((match) => match[1]);
const pairBody = (html) => html.match(/<section[^>]*data-panel="pair"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? "";
await check("The first book layout shows the image and one TS_3 and ED_3 panel", () => {
  const html = view(data, "book", book);
  assert.deepEqual(panelIds(html), ["image", "pair"]);
  assert.match(pairBody(html), /AI Transcript TS_3 and AI translation ED_3/);
  assert.match(pairBody(html), /md:grid-cols-2[^>]*data-pair[^>]*>[\s\S]*?data-ja[^>]*>Japanese text[\s\S]*?data-en[^>]*>English text/);
});
await check("The first book layout keeps the Original text name for v1 JA", () => {
  const page = { ...data, rows: [{ ...row, ja: "" }], v1: [{ key: `${pageId}/v1/1`, ja: "Japanese text", en: "", zh: "" }] };
  const html = view(page, "book", { ...book, v1Pages: [1] });
  assert.deepEqual(panelIds(html), ["image", "pair"]);
  assert.match(pairBody(html), /Original text and AI translation ED_3/);
});
await check("The first article layout shows one Original text and Human version panel", () => {
  const page = { ...data, hasAgent: false, hasHuman: true, rows: [{ ...row, web: true, human: { text: "Human text", facts: [] } }] };
  const html = view(page, "article", { ...book, images: false, agentPages: [], humanPages: [1] });
  assert.deepEqual(panelIds(html), ["pair"]);
  assert.match(pairBody(html), /Original text and Human version/);
  assert.match(pairBody(html), /md:grid-cols-2[^>]*data-pair[^>]*>[\s\S]*?data-ja[^>]*>Japanese text[\s\S]*?data-en[^>]*>Human text/);
});
await check("The first book layout uses the existing phone pair body", () => {
  const html = view(data, "book", book);
  assert.match(html, /<button\b[^>]*aria-selected="true"[^>]*data-panel-tab="pair"/);
  assert.match(pairBody(html), /class="grid gap-2 md:grid-cols-2 md:gap-6" data-pair/);
});
done();
