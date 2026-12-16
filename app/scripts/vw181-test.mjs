// VW181 (Q-A 5:51.2): ED_0 to ED_2 stay separate from Original text.
import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = realpathSync(process.cwd());
const unit = realpathSync(process.env.VW181_UNIT ?? ".");
const tmp = path.join(unit, "tmp");
assert.equal(path.basename(unit), "VW181");
assert.equal(realpathSync(process.env.TMPDIR), tmp);
assert.ok(app === path.join(unit, "app") || app.startsWith(tmp + path.sep));
globalThis.fetch = () => { throw new Error("Network calls are not allowed."); };
installAppHooks(app, "/read");
const { check, done } = checker();
const layout = await import("../lib/reader-layout.ts");
const { default: ReaderPageView } = await import("../components/ReaderPageView.tsx");

const early = ["agent_ed0", "agent_ed1", "agent_ed2"];
const partners = ["agent", "human", "v1en", "v1zh"];
const single = (id) => ({ ids: [id], pair: false });
const pair = (...ids) => ({ ids, pair: true });
for (const [n, id] of early.entries()) {
  await check(`ED_${n} and Original text stay separate`, () => {
    assert.deepEqual(layout.groupsOf(["ja", id], true), [single("ja"), single(id)]);
  });
}
await check("All three early ED panels stay separate", () => {
  const ids = ["ja", ...early];
  assert.deepEqual(layout.groupsOf(ids, true), ids.map(single));
});
for (const [i, name] of ["ED_3", "Human version", "v1 EN", "v1 ZH"].entries()) {
  await check(`${name} can pair with Original text`, () => {
    assert.deepEqual(layout.groupsOf(["ja", partners[i]], true), [pair("ja", partners[i])]);
  });
}
await check("ED_0 stays separate before a pair", () => {
  assert.deepEqual(layout.groupsOf(["agent_ed0", "ja", "agent"], true), [single("agent_ed0"), pair("ja", "agent")]);
});
await check("Original text pairs past ED_0 in the saved order", () => {
  assert.deepEqual(layout.groupsOf(["ja", "agent_ed0", "agent"], true), [pair("ja", "agent"), single("agent_ed0")]);
});
await check("The first pair partner keeps its place before Original text", () => {
  assert.deepEqual(layout.groupsOf(["human", "ja", "agent"], true), [pair("human", "ja"), single("agent")]);
});
await check("Panels stay separate when pairing is off", () => {
  const ids = ["ja", "agent_ed1", "agent", "human"];
  assert.deepEqual(layout.groupsOf(ids, false), ids.map(single));
});
await check("Panels stay separate without Original text", () => {
  const ids = ["agent_ed1", "agent", "human"];
  assert.deepEqual(layout.groupsOf(ids, true), ids.map(single));
});
await check("A pair moves as one group and keeps undrawn slots", () => {
  const order = ["image", "ja", "agent", ...early, "human", "v1en", "v1zh"];
  const groups = layout.groupsOf(["ja", "agent", "human"], true);
  assert.deepEqual(layout.moveGroups(order, groups, 0, 1), ["image", "human", "ja", ...early, "agent", "v1en", "v1zh"]);
});
await check("ED_1 can still be the first English tab", () => {
  assert.equal(layout.firstEn(["ja", "agent_ed1"]), "agent_ed1");
});

const settings = { ...layout.effectiveSettings({}, "page"), pair: true };
const flags = { ed0: true, ed1: true, ed2: true, ed3: true, placeholder: true, image: true, human: true };
const book = { images: false, agentPages: [1], humanPages: [1], v1Pages: [1], panelFlags: flags };
const pageId = "book/p001";
const keys = ["L01-L01", "L02-L02"].map((lines) => `${pageId}/ts3/${lines}`);
const data = {
  pageId, n: 1, name: "Page 1", label: {}, extras: [], v1: [], hasAgent: true, hasHuman: false,
  rows: keys.map((key) => ({ key, ja: "Japanese text", jaMarks: [], part: "lines", agent: { text: "ED_3 text", marks: [] }, human: null })),
  stages: Object.fromEntries(early.map((_, n) => [`ed${n}`, {
    rows: [{ key: keys[1], text: "Second English line", aligned: true }, { key: keys[0], text: "First English line" }],
    extras: [{ id: "caption", en: "English caption" }],
  }])),
};
const has = layout.pageHas(layout.pageRows(data), false);
const menu = (ids) => layout.componentRows(book, settings, has, { ids, missing: [], others: [], first: false }, null, true, "book", true).pair;
await check("Only early ED panels disable pairing without clearing the setting", () => {
  for (const ids of [...early.map((id) => ["ja", id]), ["ja", ...early]]) {
    assert.deepEqual(menu(ids), { checked: true, disabled: true, note: "Needs Original text and one English text" });
  }
});
await check("Any pair partner enables pairing with Original text", () => {
  for (const id of partners) assert.deepEqual(menu(["ja", id]), { checked: true, disabled: false, note: "" });
  assert.deepEqual(menu(["ja", "agent_ed0", "agent"]), { checked: true, disabled: false, note: "" });
  assert.equal(menu(["agent"]).disabled, true);
});

const view = (ids) => renderToStaticMarkup(createElement(ReaderPageView, {
  data, s: { ...settings, shown: { book: ids } }, kind: "book", images: false, work: layout.workHas(book),
  imageOk: false, band: false, focus: false, actions: {}, onPick() {},
}));
await check("Early ED panels show English in stored order with the same row keys", () => {
  const html = view(["ja", ...early]);
  assert.match(html, /<section[^>]*data-panel="ja"/);
  assert.doesNotMatch(html, /\bdata-pair=/);
  for (const id of early) {
    const panel = html.match(new RegExp(`<section[^>]*data-panel="${id}"[^>]*>[\\s\\S]*?</section>`))?.[0] ?? "";
    assert.deepEqual([...panel.matchAll(/data-row="([^"]+)"/g)].map((m) => m[1]), [keys[1], keys[0]]);
    assert.deepEqual([...panel.matchAll(/<p[^>]*\bdata-en="true"[^>]*>([^<]*)<\/p>/g)].map((m) => m[1]), ["Second English line", "First English line"]);
    assert.match(panel, />English caption<\/p>/);
    assert.doesNotMatch(panel, /\bdata-ja=|Japanese text/);
  }
});
await check("The phone starts on ED_1 when it is the only English panel", () => {
  assert.match(view(["ja", "agent_ed1"]), /<button\b[^>]*aria-selected="true"[^>]*data-panel-tab="agent_ed1"/);
});
const source = readFileSync(path.join(app, "components/ReaderPageView.tsx"), "utf8");
await check("The Reader no longer shows the line number note", () => {
  assert.equal(source.includes("aligned by line number"), false);
  assert.doesNotMatch(view(["ja", "agent_ed0"]), /aligned by line number/);
});
await check("The Reader no longer defines stageNote", () => {
  assert.doesNotMatch(source, /\bstageNote\b/);
});
await check("The stored row type keeps the aligned field", () => {
  const types = readFileSync(path.join(app, "lib/reader-types.ts"), "utf8");
  assert.match(types, /interface ReaderStageRow\s*\{[^}]*\baligned\?: boolean;/);
});
done();
