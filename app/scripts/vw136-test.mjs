// VW136 (card P54.13): server-free test of the fix of the React console error on the Details view /monitor/<book>:
//   Each child in a list should have a unique "key" prop. Check the render method of `BookDetailView`. It was passed a child from BookDetailPage.
// Owner question: Q-A 3:165.1 note "have you been aware of it?". The fix: components/BookDetailView.tsx draws `settings` inside <Fragment key="run-settings">.
//   part 1  the mechanism: a child element that is not marked as checked ("validated" is 0), next to other children, makes React write the warning. A keyed Fragment around it does not.
//   part 2  the real view: the Details view of a made-up book, with such a settings element, writes no warning. The settings section stays before "Last error".
//   part 3  the source: the Fragment, the key, and no other bare {settings}.
// Why a stand-in element: the browser reads the settings element from the stream of the server page (a Flight element). Its flag "validated" stays 0 when it comes in
// late. This test gives the element the same flag. Not verified here: the browser itself. The proof for that is a live check with scripts of aki-main after the dev server restart.
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw136-test.mjs. The last line is "<n> passed, <m> failed". No network, no server, no real data.
import assert from "node:assert/strict";
import { readFileSync, promises as fs } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { checker, installAppHooks, madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
if (!process.env.TMPDIR) throw new Error("Set TMPDIR to a folder of the unit.");
installAppHooks(app);
globalThis.fetch = async () => {
  throw new Error("Network is disabled in VW136 tests.");
};
const req = createRequire(path.join(app, "package.json"));
const React = req("react");
const { createElement: h, Fragment } = React;
const { renderToStaticMarkup } = req("react-dom/server");
const read = (rel) => readFileSync(path.join(app, rel), "utf8");
const { check, done } = checker();

/** An element that stays "not validated", as a Flight element does when it comes in late. The store ignores each write of the flag. */
function lateElement(el) {
  const store = { get validated() { return 0; }, set validated(_v) {} };
  // React freezes an element in development, so a copy carries the new store.
  return Object.assign({}, el, { _store: store });
}
/** Run `fn` and return the text of each console.error call. */
async function errorsOf(fn) {
  const old = console.error;
  const out = [];
  console.error = (...a) => out.push(a.map(String).join(" "));
  let value;
  try {
    value = await fn();
  } finally {
    console.error = old;
  }
  return { out, value };
}
const keyWarnings = (out) => out.filter((e) => e.includes('Each child in a list should have a unique "key" prop'));

// ---------------------------------------------------------------- part 1: the mechanism

await check("control: a late settings element among static children makes React write the key warning (so the stand-in works)", async () => {
  const late = lateElement(h("div", { "data-stand-in": "1" }, "settings"));
  const { out, value } = await errorsOf(() => renderToStaticMarkup(h("section", null, h("p", null, "a"), late, h("p", null, "b"))));
  assert.equal(keyWarnings(out).length, 1, `warnings: ${JSON.stringify(out).slice(0, 300)}`);
  assert.ok(value.includes("data-stand-in"));
});

await check("a keyed Fragment around the late element: no warning, the element still shows between its neighbours", async () => {
  const late = lateElement(h("div", { "data-stand-in": "1" }, "settings"));
  const { out, value } = await errorsOf(() => renderToStaticMarkup(h("section", null, h("p", null, "a"), h(Fragment, { key: "run-settings" }, late), h("p", null, "b"))));
  assert.deepEqual(out, []);
  assert.ok(value.indexOf(">a<") < value.indexOf("data-stand-in") && value.indexOf("data-stand-in") < value.indexOf(">b<"));
});

await check("a Fragment with no key gives no warning either: the Fragment is a checked static child, and the late element is its single child (the key stays as a plain marker)", async () => {
  const late = lateElement(h("div", { "data-stand-in": "1" }, "settings"));
  const { out } = await errorsOf(() => renderToStaticMarkup(h("section", null, h("p", null, "a"), h(Fragment, null, late), h("p", null, "b"))));
  assert.deepEqual(keyWarnings(out), []);
});

// ---------------------------------------------------------------- part 2: the real view

const { root, w } = await madeUpRoot("vw136-");
await w("book-store/made_up_book/status.json", "{}");
const cfg = path.join(root, "..", "vw136-viewer.config.json");
await fs.writeFile(cfg, JSON.stringify({ translatorDataDir: root, translatorConfigDir: path.join(root, "no-config"), monitor: true }));
process.env.VIEWER_CONFIG = cfg;
const Slug = (await import("../app/monitor/[slug]/page.tsx")).default;
const pageElement = await Slug({ params: Promise.resolve({ slug: "made_up_book" }) });

await check("the page returns BookDetailView with a `settings` prop (null when the book has no settings file)", () => {
  assert.equal(typeof pageElement.type, "function");
  assert.equal(pageElement.type.name, "BookDetailView");
  assert.ok("settings" in pageElement.props);
});

await check("the real Details view with a late settings element writes no key warning; the section shows after the header and before 'Last error'", async () => {
  const stand = lateElement(h("div", { "data-stand-in": "settings-section" }, "Run settings of this book"));
  const { out, value } = await errorsOf(() => renderToStaticMarkup(h(pageElement.type, { ...pageElement.props, settings: stand })));
  assert.deepEqual(keyWarnings(out), [], `warnings: ${JSON.stringify(keyWarnings(out)).slice(0, 400)}`);
  const at = (s) => value.indexOf(s);
  assert.ok(at('data-part="header"') >= 0 && at("data-stand-in") > at('data-part="header"') && at("data-stand-in") < at('data-part="last-error"'));
  assert.equal((value.match(/data-stand-in/g) ?? []).length, 1);
});

await check("the real Details view with no settings (null) writes no key warning and shows no stand-in", async () => {
  const { out, value } = await errorsOf(() => renderToStaticMarkup(h(pageElement.type, { ...pageElement.props, settings: null })));
  assert.deepEqual(keyWarnings(out), []);
  assert.ok(!value.includes("data-stand-in"));
  assert.ok(value.includes('data-book-detail="made_up_book"'));
});

// ---------------------------------------------------------------- part 3: the source

await check("source: BookDetailView imports Fragment and draws the settings inside <Fragment key=\"run-settings\">; no other bare {settings}", () => {
  const src = read("components/BookDetailView.tsx");
  assert.ok(/import \{[^}]*\bFragment\b[^}]*\} from "react";/.test(src));
  assert.equal(src.split('<Fragment key="run-settings">{settings}</Fragment>').length - 1, 1);
  const bare = src.split("\n").filter((l) => /\{settings\}/.test(l) && !l.includes('<Fragment key="run-settings">'));
  assert.deepEqual(bare, []);
  assert.equal((src.match(/\bkey="run-settings"/g) ?? []).length, 1);
});

await check("source: the change is only in BookDetailView.tsx; the page still passes the section as the prop `settings`", () => {
  const page = read("app/monitor/[slug]/page.tsx");
  assert.ok(page.includes("settings={settings ? <BookSettingsForm"));
  assert.ok(!/key="run-settings"/.test(page));
});

done();
