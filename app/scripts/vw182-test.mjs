import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = realpathSync(process.cwd());
const unit = realpathSync(process.env.VW182_UNIT ?? ".");
const tmp = path.join(unit, "tmp");
assert.equal(path.basename(unit), "VW182");
assert.equal(realpathSync(process.env.TMPDIR), tmp);
assert.ok(app === path.join(unit, "app") || app.startsWith(tmp + path.sep));
const noFetch = () => { throw new Error("Network calls are not allowed."); };
globalThis.fetch = noFetch;
installAppHooks(app, "/read");
const { check, done } = checker();
const { tsStageRows } = await import("../lib/htv-stages.ts");
const { BOOK_FLAG_KEYS, BOOK_FLAG_DEFAULTS, STAGE_KEYS, STAGE_PANEL, mergeBookFlags, visibleFor, panelFlags } = await import("../lib/book-flags.ts");
const { COMPONENT_IDS, DEFAULT_COMPONENT_ORDER, sanitizeReader } = await import("../lib/htv-settings.ts");
const L = await import("../lib/reader-layout.ts");
const { default: ReaderPageView } = await import("../components/ReaderPageView.tsx");
const { default: ReaderComponentList } = await import("../components/ReaderComponentList.tsx");
const { default: BookFlagCard } = await import("../components/BookFlagCard.tsx");

const ts = ["ts0", "ts1", "ts2"];
const item = (item_id, text, reading_order) => ({ item_id, text, reading_order });
const lines = (items) => ({ after_program_step: { lines: items } });
const row = (key, text, part = "lines") => ({ key, text, part });
const title = row("book/p001/ts0/T01", "見出し", "block_title");
const main = row("book/p001/ts0/L01", "  稽古。  ");
await check("TS rows sort by integer reading order and keep their keys and parts", () => {
  assert.deepEqual(tsStageRows({ after_program_step: {
    lines: [item(main.key, main.text, 4), item("second", "次。", 2), item("third", "後。", 2)],
    block_title: [item(title.key, title.text, 1)],
  } }), [title, row("second", "次。"), row("third", "後。"), main]);
});
await check("TS rows omit captions and pillars", () => {
  const extra = [item("caption", "挿絵", 1)];
  assert.deepEqual(tsStageRows({ after_program_step: { lines: [item(main.key, main.text, 2)], line_caption: extra, block_pillar: extra } }), [main]);
});
await check("TS rows skip blank text, missing keys and non-integer orders", () => {
  assert.deepEqual(tsStageRows(lines([item(main.key, main.text, 1), item("blank", "\u3000\u0085", 2), item(undefined, "字", 3), item("", "字", 4), item("float", "字", 1.5), item("string", "字", "5")])), [main]);
});
await check("A repeated TS key keeps its first valid item before sorting", () => {
  assert.deepEqual(tsStageRows(lines([item(main.key, "", 8), item(main.key, main.text, 4), item(main.key, "後", 1)])), [main]);
});
await check("The after step wins and the model result supplies missing lines", () => {
  const model_result = { lines: [item("model", "代わり", 1)] };
  assert.deepEqual(tsStageRows({ ...lines([item(main.key, main.text, 2)]), model_result }), [main]);
  assert.deepEqual(tsStageRows({ ...lines([]), model_result }), [row("model", "代わり")]);
});
await check("A TS stage with no valid main line has no record", () => {
  assert.equal(tsStageRows(null), null);
  assert.equal(tsStageRows({ after_program_step: { lines: [item("blank", " ", 2)], block_title: [item(title.key, title.text, 1)] } }), null);
});

// Copy only the three named read-only results to tmp/fixtures before this test.
const fixture = (name) => JSON.parse(readFileSync(path.join(tmp, "fixtures", `${name}.json`), "utf8"));
await check("The real TS_0 keeps 9 lines and 4 titles in page order", () => {
  const source = fixture("kodass-p100-ts0");
  const parts = source.after_program_step;
  assert.deepEqual([parts.lines.length, parts.block_title.length, parts.line_caption.length], [9, 4, 7]);
  const expected = ["lines", "block_title"].flatMap((part) => parts[part].map((r) => ({ ...r, part })))
    .sort((a, b) => a.reading_order - b.reading_order).map((r) => row(r.item_id, r.text, r.part));
  assert.deepEqual(tsStageRows(source), expected);
});
for (const [page, name] of [["p016 TS_2", "men-p016-ts2"], ["p035 TS_1", "men-p035-ts1"]]) {
  await check(`The real ${page} has no stage record`, () => {
    const source = fixture(name);
    assert.equal(source.after_program_step.lines.length, 0);
    assert.equal(tsStageRows(source), null);
  });
}

await check("Flag order and default-off TS flags", () => {
  const keys = ["ed0", "ed1", "ed2", "ed3", "placeholder", "image", "human", ...ts];
  assert.deepEqual(BOOK_FLAG_KEYS, keys);
  assert.deepEqual(Object.keys(BOOK_FLAG_DEFAULTS), keys);
  assert.deepEqual(ts.map((id) => BOOK_FLAG_DEFAULTS[id]), [false, false, false]);
  assert.deepEqual(mergeBookFlags({ ts1: true, ts2: "true" }), { ...BOOK_FLAG_DEFAULTS, ts1: true });
});
await check("TS flags gate the Reader but not staff", () => {
  for (const id of ts) {
    assert.equal(visibleFor("reader", BOOK_FLAG_DEFAULTS, id), false);
    assert.equal(visibleFor("reader", mergeBookFlags({ [id]: true }), id), true);
    for (const role of ["translator", "admin"]) {
      assert.equal(visibleFor(role, BOOK_FLAG_DEFAULTS, id), true);
      assert.equal(panelFlags(role, BOOK_FLAG_DEFAULTS)[id], true);
    }
  }
});
await check("All six stored stages map to their panels", () => {
  assert.deepEqual(STAGE_KEYS, ["ed0", "ed1", "ed2", ...ts]);
  assert.deepEqual(ts.map((id) => STAGE_PANEL[id]), ts);
});
await check("Admin sees three TS controls off by default", () => {
  const html = renderToStaticMarkup(createElement(BookFlagCard, { book: "book", initial: { flags: BOOK_FLAG_DEFAULTS }, total: 2, counts: { ts0: 1, ts1: 0, ts2: 2 } }));
  assert.equal([...html.matchAll(/aria-pressed=/g)].length, 10);
  for (const [n, count] of [1, 0, 2].entries()) assert.match(html, new RegExp(`aria-pressed="false"(?:(?!</button>).)*>TS_${n}: ${count} of 2 pages</span><span[^>]*>Off for Readers`, "s"));
});

await check("The default order and old saved orders allow a TS check to draw", () => {
  const old = ["image", "ja", "agent", "agent_ed0", "human", "v1en", "v1zh"];
  const saved = sanitizeReader({ components: old, shown: { book: ["ts0"] }, widths: { ts0: 420 } });
  assert.deepEqual(DEFAULT_COMPONENT_ORDER.slice(0, 5), ["image", ...ts, "ja"]);
  assert.deepEqual(saved.components.slice(0, 7), old);
  assert.deepEqual(saved.components.filter((id) => ts.includes(id)), ts);
  assert.deepEqual(saved.widths, { ts0: 420 });
  assert.deepEqual(L.resolveLayout({ ts0: true }, saved.components, saved.shown.book, "book", true).ids, ["ts0"]);
  for (const [n, id] of ts.entries()) {
    assert.ok(COMPONENT_IDS.includes(id));
    assert.equal(L.componentName(id, true), `AI Transcript TS_${n}`);
  }
});
await check("The first book layout includes Page image, TS_3 and ED_3. TS_0 to TS_2 stay out.", () => {
  const s = L.effectiveSettings({}, "page");
  assert.equal(s.pair, true);
  assert.deepEqual(L.resolveLayout({ image: true, agent: true, ja: true, ts0: true, ts1: true, ts2: true }, s.components, s.shown?.book, "book", true).ids, ["image", "ja", "agent"]);
});
await check("TS panels never pair and do not take the English place", () => {
  assert.deepEqual(L.groupsOf(["ts0", "ja", "agent"], true), [{ ids: ["ts0"], pair: false }, { ids: ["ja", "agent"], pair: true }]);
  assert.equal(L.firstEn(["ts0", "ja", "agent"]), "agent");
});

const settings = { ...L.effectiveSettings({}, "page"), pair: true };
const book = { images: true, agentPages: [1], humanPages: [], v1Pages: [] };
const on = { ...book, panelFlags: mergeBookFlags({ ts0: true, ts1: true, ts2: true }) };
const off = { ...book, panelFlags: BOOK_FLAG_DEFAULTS };
const data = {
  pageId: "book/p001", n: 1, name: "Page 1", label: {}, extras: [], v1: [], hasAgent: true, hasHuman: false,
  rows: [{ key: "book/p001/ts3/L01-L01", ja: "原文", jaMarks: [], part: "lines", agent: { text: "English text", marks: [] }, human: null }],
  stages: { ts0: { rows: [title, main], extras: [{ id: "caption", ja: "Do not show" }] }, ts2: { rows: [main], extras: [] } },
};
const has = L.pageHas(L.pageRows(data), true);
const model = (index, ids) => {
  const s = { ...settings, shown: { book: ids } };
  return L.componentRows(index, s, has, L.resolveLayout(has, s.components, ids, "book", true), null, true, "book", true);
};
const markup = (m) => renderToStaticMarkup(createElement(ReaderComponentList, { model: m, onToggle() {}, onPair() {}, onTerms() {}, onReset() {} }));
await check("Transcript has real checks only when allowed and no new data note", () => {
  for (const [index, expected] of [[on, [...ts, "ja"]], [off, ["ja"]]]) {
    const m = model(index, ["ja", "ts0"]);
    const columns = L.listColumns(m);
    assert.equal(columns[1].title, "Transcript");
    assert.deepEqual(columns[1].rows.map((r) => r.id), expected);
    assert.ok(columns[1].rows.every((r) => typeof r.checked === "boolean" && r.note !== "new data"));
    const html = markup(m);
    assert.doesNotMatch(html, /data-component-static|new data/);
    for (const id of ts) assert.equal(html.includes(`data-component-check="${id}"`), expected.includes(id));
  }
});
await check("Only TS_0 and TS_3 leave the pairing check disabled", () => {
  assert.equal(model(on, ["ja", "ts0"]).pair.disabled, true);
  assert.equal(model(on, ["ja", "ts0", "agent"]).pair.disabled, false);
});
await check("A checked but missing TS_1 is grey and has a missing note", () => {
  const drawn = L.resolveLayout(has, settings.components, ["ja", "ts1"], "book", true);
  assert.deepEqual(model(on, ["ja", "ts1"]).rows.find((r) => r.id === "ts1"), { id: "ts1", name: "AI Transcript TS_1", checked: true, disabled: true, note: "No TS_1 for this page yet." });
  assert.match(L.missingNote(drawn, L.workHas(on), true), /^Not on this page: AI Transcript TS_1\./);
  assert.equal(L.missingNote(drawn, L.workHas(off), true), "");
});
await check("TS PageRows keep their own keys and stored order", () => {
  assert.deepEqual(L.pageRows(data).ts0, [title, main].map((r, order) => ({ ...r, order, ja: "", jaMarks: [], marks: [], tag: "", facts: [], dropped: false })));
});
await check("The TS_0 panel shows Japanese titles and lines without added text", () => {
  const html = renderToStaticMarkup(createElement(ReaderPageView, { data, s: { ...settings, shown: { book: ["ts0"] } }, kind: "book", images: false, work: L.workHas(on), imageOk: false, band: false, focus: false, actions: {}, onPick() {} }));
  const panel = html.match(/<section[^>]*data-panel="ts0"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? "";
  assert.match(panel, /AI Transcript TS_0/);
  assert.deepEqual([...panel.matchAll(/data-row="([^"]+)"/g)].map((m) => m[1]), [title.key, main.key]);
  assert.match(panel, /data-row-kind="title"[^>]*><p lang="ja"[^>]*class="font-semibold"[^>]*>見出し<\/p>/);
  assert.match(panel, /data-row-kind="text"[^>]*><p lang="ja"[^>]*>  稽古。  <\/p>/);
  assert.doesNotMatch(panel, /data-term|data-ai-label|data-en=|data-pair=|Do not show|原文|No text for this page yet/);
});

await check("PocketBase row mapping keeps valid parts and alignment", async () => {
  process.env.VIEWER_CONFIG = path.join(tmp, "vw182-no-config.json");
  process.env.VIEWER_RUN_SOURCE = "pocketbase";
  process.env.VIEWER_POCKETBASE_URL = "http://127.0.0.1:8092";
  const { readerStageRecords } = await import("../lib/pb.ts");
  globalThis.fetch = (url, request) => {
    const u = new URL(url);
    assert.equal(u.pathname, "/api/collections/reader_page_stages/records");
    assert.equal(request.method, "GET");
    assert.match(u.searchParams.get("filter"), /stage="ts0"/);
    return Promise.resolve(Response.json({ totalPages: 1, items: [{ page_id: data.pageId, stage: "ts0", run_id: "run", rows: [title, main, { key: "ed", text: "Text", aligned: true, part: "bad" }, { key: 7 }], extras: [] }] }));
  };
  try {
    assert.deepEqual(await readerStageRecords("fixture", [data.pageId], ["ts0"]), [{ pageId: data.pageId, stage: "ts0", runId: "run", rows: [title, main, { key: "ed", text: "Text", aligned: true }], extras: [] }]);
  } finally { globalThis.fetch = noFetch; }
});
done();
