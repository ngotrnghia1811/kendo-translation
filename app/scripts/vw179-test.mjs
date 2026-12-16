import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = realpathSync(process.cwd());
const unit = realpathSync(process.env.VW179_UNIT ?? ".");
assert.equal(path.basename(unit), "VW179");
assert.ok(app === path.join(unit, "app") || app.startsWith(path.join(unit, "tmp") + path.sep));
globalThis.fetch = () => { throw new Error("Network calls are not allowed."); };
installAppHooks(app, "/read");
const { check, done } = checker();

if (process.argv.includes("--label")) {
  const { FIELDS, KEY_ORDER } = await import("../lib/settings-schema.ts");
  const key = "retry_models.qa3_sol_first";
  await check("QA first retry names both settings fields", () => {
    assert.deepEqual(FIELDS.filter((f) => f.key.startsWith(key + ".")).map((f) => f.label), ["QA first retry model", "QA first retry effort"]);
  });
  await check("The note names all four QA boxes", () => {
    const fields = FIELDS.filter((f) => f.key.startsWith(key + "."));
    assert.equal(fields.length, 2);
    for (const field of fields) assert.equal(field.meaning, "One try after the first content filter block of a page box QA_0, QA_1, QA_2 or QA_3, before the usual retries.");
  });
  await check("The retry keys keep their places", () => {
    assert.equal(KEY_ORDER.length, 55);
    assert.deepEqual(KEY_ORDER.slice(-4), ["retry_models.page_box_backup_luna.model", "retry_models.page_box_backup_luna.variant", `${key}.model`, `${key}.variant`]);
  });
} else {
  const layout = await import("../lib/reader-layout.ts");
  const { sanitizeReader } = await import("../lib/htv-settings.ts");
  const { anchorPlace, GAP, MARGIN, MD_MIN_WIDTH } = await import("../lib/anchor-place.ts");
  const { default: ReaderComponentList } = await import("../components/ReaderComponentList.tsx");
  const { default: ReaderPageView } = await import("../components/ReaderPageView.tsx");
  const row = { key: "book/p001/ts3/L01-L01", ja: "Japanese text", jaMarks: [], part: "lines", agent: { text: "English text", marks: [] }, human: null };
  const run = { rows: [row], hasAgent: true, hasHuman: false, v1: [] };
  const article = { ...run, rows: [{ ...row, key: "article/p001/web/U1", web: true }], hasAgent: false };
  const v1 = { ...article, rows: [], v1: [{ key: "v1/1", ja: "Earlier Japanese text", en: "", zh: "" }] };
  const emptyRun = { ...run, rows: [{ ...row, ja: " " }], v1: v1.v1 };
  const flags = { ed0: true, ed1: true, ed2: true, ed3: true, placeholder: true, image: true, human: true, ts0: true, ts1: true, ts2: true };
  const book = { images: true, agentPages: [1], humanPages: [1], v1Pages: [1], panelFlags: flags };
  const noRun = { images: false, agentPages: [], humanPages: [], v1Pages: [] };
  const settings = layout.effectiveSettings({}, "page");
  const drawn = { ids: ["ja", "agent"], missing: [], others: [], first: false };
  const list = (index, data, current = settings, jaFromRun = data && layout.pageRows(data).jaFromRun) => {
    const has = data ? layout.pageHas(layout.pageRows(data), index.images) : null;
    return layout.componentRows(index, current, has, drawn, null, true, index.images ? "book" : "article", jaFromRun);
  };
  const ids = (column) => column.rows.map((row) => row.id);
  const titles = ["Translation", "Transcript", "All other options"];
  const translations = ["v1en", "v1zh", "agent_ed0", "agent_ed1", "agent_ed2", "agent", "human"];
  const transcripts = ["ts0", "ts1", "ts2", "ja"];
  const options = ["image", "pair", "terms", "reset"];
  const props = { onToggle() {}, onPair() {}, onTerms() {}, onReset() {}, onClose() {} };
  const markup = (model, embedded = false) => renderToStaticMarkup(createElement(ReaderComponentList, { model, embedded, ...props }));

  await check("The English panel has the ED_3 name", () => {
    assert.equal(layout.COMPONENT_NAMES.agent, "AI translation ED_3");
    assert.equal(list(book, run).rows.find((r) => r.id === "agent").name, "AI translation ED_3");
  });
  await check("Japanese names follow the text on the page", () => {
    for (const [data, fromRun, name] of [[run, true, "AI Transcript TS_3"], [article, false, "Original text"], [v1, false, "Original text"], [emptyRun, false, "Original text"]]) {
      assert.equal(layout.pageRows(data).jaFromRun, fromRun);
      assert.equal(layout.componentName("ja", fromRun), name);
      assert.equal(list(book, data).rows.find((r) => r.id === "ja").name, name);
    }
  });
  await check("An unloaded page keeps the Original text name", () => {
    assert.equal(layout.componentName("ja"), "Original text");
    assert.equal(list(book, null, settings, true).rows.find((r) => r.id === "ja").name, "Original text");
  });
  await check("No Reader name uses the word agent", () => {
    for (const data of [run, article, v1, null]) {
      for (const id of Object.keys(layout.COMPONENT_NAMES)) assert.doesNotMatch(layout.componentName(id, data ? layout.pageRows(data).jaFromRun : false), /\bagent\b/i);
    }
  });
  await check("The page note names the panels on this page", () => {
    const work = layout.workHas(book);
    assert.equal(layout.missingNote({ ...drawn, missing: ["agent_ed0"], others: ["ja", "agent"] }, work, true), "Not on this page: AI translation ED_0. On this page, in the Components list: AI Transcript TS_3, AI translation ED_3.");
  });
  await check("Page titles and phone tabs use the same names", () => {
    const view = (data, ids, pair = false) => renderToStaticMarkup(createElement(ReaderPageView, {
      data: { pageId: "test/p001", n: 1, name: "Page 1", label: {}, extras: [], ...data },
      s: { ...settings, shown: { article: ids }, pair }, kind: "article", images: false, work: layout.workHas(book), imageOk: false,
      band: false, focus: false, actions: {}, onPick() {},
    }));
    const separate = view(run, ["ja", "agent"]);
    assert.match(separate, /data-panel-tab="ja"[^>]*>AI Transcript TS_3<\/button>/);
    assert.match(separate, /data-panel-tab="agent"[^>]*>AI translation ED_3<\/button>/);
    assert.match(separate, /aria-label="Hide the AI Transcript TS_3 panel"/);
    assert.match(separate, /aria-label="Hide the AI translation ED_3 panel"/);
    assert.match(view(run, ["ja", "agent"], true), />AI Transcript TS_3 and AI translation ED_3</);
    for (const data of [article, v1]) assert.match(view(data, ["ja"]), />Original text</);
  });
  await check("The book has three columns in fixed order", () => {
    const columns = layout.listColumns(list(book, run));
    assert.deepEqual(columns.map((column) => column.title), titles);
    assert.deepEqual(columns.map(ids), [translations, transcripts, options]);
  });
  await check("Flags hide the matching real rows", () => {
    const panelFlags = Object.fromEntries(Object.keys(flags).map((key) => [key, false]));
    const columns = layout.listColumns(list({ ...book, panelFlags }, run));
    assert.deepEqual(columns.map(ids), [["ja"], options.slice(1)]);
  });
  await check("An article does not show the three grey rows", () => {
    const columns = layout.listColumns(list(noRun, article));
    assert.deepEqual(columns.map(ids), [["ja"], options.slice(1)]);
    assert.deepEqual(layout.listColumns(list({ ...noRun, humanPages: [1] }, article)).map(ids), [["human"], ["ja"], options.slice(1)]);
  });
  await check("EN-original has no row", () => {
    const model = list(book, run, { ...settings, components: [...settings.components, "enorig"] });
    assert.ok(!model.rows.some((r) => r.id === "enorig"));
    assert.ok(!markup(model).includes("EN-original"));
  });
  await check("Empty columns stay out of the menu", () => {
    const model = list(noRun, article, { ...settings, components: [] });
    assert.deepEqual(layout.listColumns(model).map((column) => column.title), [titles[2]]);
    assert.doesNotMatch(markup(model), />Translation<|>Transcript</);
  });
  await check("The list leaves the saved panel order and checks alone", () => {
    const saved = sanitizeReader({ components: ["agent", "ja", "human", "image", "v1zh", "v1en"], shown: { book: ["agent", "ja"] } });
    const current = layout.effectiveSettings(saved, "page");
    const before = structuredClone(current);
    assert.deepEqual(saved.shown.book, ["agent", "ja"]);
    assert.equal(current.components[0], "agent");
    assert.equal(layout.listColumns(list(book, run, current))[0].rows.at(-1).id, "human");
    assert.deepEqual(current, before);
    assert.deepEqual(layout.toggled(current.shown.book, "agent", current.components), ["ja"]);
    assert.deepEqual(layout.toggled(["ja"], "agent", current.components), ["agent", "ja"]);
  });
  await check("The three grey rows cannot change a setting", () => {
    const html = markup(list(book, run));
    const matches = [...html.matchAll(/<label[^>]*data-component-row="ts([0-2])"[^>]*>.*?<\/label>/g)];
    assert.equal(matches.length, 3);
    for (const [i, [block]] of matches.entries()) {
      assert.match(block, new RegExp(`AI Transcript TS_${i}`));
      assert.match(block, new RegExp(`No TS_${i} for this page yet\\.`));
      assert.match(block, /text-muted/);
      assert.match(block, /<input[^>]*\bdisabled=""/);
      assert.doesNotMatch(block, /\bchecked=|\bonchange=|\bonclick=/i);
    }
    assert.doesNotMatch(html, /data-component-static|new data/);
  });
  await check("The menu keeps its controls and uses the new headings", () => {
    const html = markup(list(book, run));
    assert.deepEqual([...html.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map((m) => m[1]), titles);
    assert.doesNotMatch(html, /Added to the panels/);
    for (const id of [...translations, "ja", ...options.slice(0, 3)]) {
      assert.ok(html.includes(`data-component-row="${id}"`), id);
      assert.ok(html.includes(`data-component-check="${id}"`), id);
    }
    assert.match(html.slice(html.indexOf(">All other options<")), /Page image.*Bilingual pairing.*Kendo term highlights.*data-layout-reset.*Reset layout/);
    assert.match(html, /data-components-close[^>]*>Close/);
    assert.match(html, /role="dialog" aria-label="Components" data-components-list/);
  });
  await check("The phone uses one sheet with 44 px rows", () => {
    const html = markup(list(book, run));
    assert.match(html, /fixed inset-x-0 bottom-0.*max-h-\[85vh\] overflow-auto/);
    assert.match(html, /grid-cols-1[^"<>]*md:grid-cols-3/);
    const controls = [...html.matchAll(/<(?:label|button)\b[^>]*(?:data-component-(?:row|static)|data-layout-reset)[^>]*>/g)];
    assert.equal(controls.length, translations.length + transcripts.length + options.length);
    for (const [tag] of controls) assert.match(tag, /min-h-\[44px\].*md:min-h-0/);
    assert.doesNotMatch(html, /role="tab/);
  });
  await check("The first-visit panel stacks the same three groups", () => {
    const html = markup(list(book, run), true);
    assert.match(html, /data-components-embedded/);
    assert.doesNotMatch(html, /role="dialog"|data-components-close|md:grid-cols-3/);
    assert.deepEqual([...html.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map((m) => m[1]), titles);
  });
  for (const width of [768, 1024, 1280]) {
    await check(`The desktop dialog fits at ${width} px`, () => {
      assert.equal(MD_MIN_WIDTH, 768);
      assert.match(markup(list(book, run)), /md:w-\[44rem\] md:max-w-\[calc\(100vw-2rem\)\]/);
      const popup = { width: Math.min(44 * 16, width - 2 * 16), height: 340 };
      for (const left of [16, width - 105]) {
        const button = { left, right: left + 90, top: 18, bottom: 50 };
        const place = anchorPlace(button, popup, { width, height: 700 });
        assert.equal(place.top, button.bottom + GAP);
        assert.ok(place.left >= MARGIN && place.left + popup.width <= width - MARGIN);
        assert.equal(place.left, left === 16 ? left : button.right - popup.width);
      }
    });
  }
  // Q-A 5:48.5: the tag of a Human row that shows the AI text and the unchecked badge of the Reader index use the ED_3 name.
  await check("A Human row that shows the AI text carries the ED_3 name as its tag", () => {
    const page = { ...run, hasHuman: true, rows: [{ ...row, human: { kind: "agent", text: "English text", marks: [], facts: [] } }] };
    const human = layout.pageRows(page).human;
    assert.equal(human.length, 1);
    assert.equal(human[0].tag, "AI translation ED_3");
  });
  await check("The Reader index badge names ED_3 until a person checked the page", async () => {
    const { default: ReaderIndex } = await import("../components/ReaderIndex.tsx");
    const props = { slug: "made_up_book", pages: 3, digits: 3, textPages: [1], agentPages: [1], humanPages: [], chapters: [], current: 1, view: "scroll", dense: false };
    const text = (checkedPages) => renderToStaticMarkup(createElement(ReaderIndex, { ...props, checkedPages })).replace(/<[^>]*>/g, " ");
    assert.match(text([]), /AI translation ED_3/);
    assert.match(text([1]), /AI translation, checked by a person/);
    assert.doesNotMatch(text([1]), /AI translation ED_3/);
  });
}
done();
