// Unit VW144 step c (Q-A 3:23.2 to 3:23.5): rules and markup without a server.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, htmlText, installAppHooks } from "./vw-test-kit.mjs";

const path = "/read/made_up_book";
installAppHooks(fileURLToPath(new URL("../", import.meta.url)), path);
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const { check, done } = checker();
const { BandSettingsPanel } = await import("../components/BandSettings.tsx");
const { default: ReaderBook } = await import("../components/ReaderBook.tsx");
const { default: ReaderBar } = await import("../components/ReaderBar.tsx");
const { default: ReaderSettingsRows } = await import("../components/ReaderSettingsRows.tsx");
const { THEME_EVENT } = await import("../components/ThemeSwitch.tsx");
const { effectiveSettings } = await import("../lib/reader-layout.ts");
const { READER_DEFAULTS } = await import("../lib/htv-settings.ts");
const { readerCloseAction } = await import("../lib/settings-close.ts");
const { READING_SETTINGS_TABS, settingsTabs, initialSettingsTab, closeOnReaderChange, setReadingSettings, getReadingSettings, clearReadingSettings, subscribeSettings, toggleSettingsPopup, getSettingsPopup, closeSettingsPopup } = await import("../lib/reading-settings-store.ts");

const reading = { path, at: 1, approved: true, firstVisit: false, view: "page", owner: "reader", s: effectiveSettings({}, "page"), onChange() {}, onOpen() {} };
const tabs = settingsTabs(path, reading);
const ids = (rows) => rows.map(({ id }) => id);
const panelHtml = (props = {}) => renderToStaticMarkup(h(BandSettingsPanel, { theme: "sepia", tabs, reading, firstTab: initialSettingsTab(tabs), ...props }));
const band = read("components/BandSettings.tsx");
const book = read("components/ReaderBook.tsx");
const firstPanel = read("components/ReaderSettingsPanel.tsx");
const rows = read("components/ReaderSettingsRows.tsx");

await check("C1 and C3 Theme is first and Reading is selected on an eligible text screen", () => {
  assert.deepEqual(ids(tabs), ["theme", "reading"]);
  assert.equal(initialSettingsTab(tabs), "reading");
  assert.deepEqual(ids(settingsTabs(path, { ...reading, view: "scroll" })), ["theme", "reading"]);
  for (const [name, route, controller] of [
    ["Reader dashboard", "/read", { ...reading, path: "/read" }],
    ["other screen", "/admin", { ...reading, path: "/admin" }],
    ["no controller", path, null],
    ["old book", path, { ...reading, path: "/read/another_book" }],
    ["contents", path, { ...reading, at: null }],
    ["unapproved account", path, { ...reading, approved: false }],
    ["focus mode", path, { ...reading, s: { focus: true } }],
    ["first visit", path, { ...reading, firstVisit: true }],
  ]) {
    const onlyTheme = settingsTabs(route, controller);
    assert.deepEqual(ids(onlyTheme), ["theme"], name);
    assert.equal(initialSettingsTab(onlyTheme), "theme", name);
  }
});

const html = panelHtml();
const content = html.slice(html.indexOf('id="band-settings-reading-panel"'));
await check("C2 Reading has a linked tabpanel and its eight rows in order", () => {
  assert.match(html, /id="band-settings-theme-tab"[^>]*aria-selected="false"[^>]*>Theme<.*id="band-settings-reading-tab"[^>]*aria-selected="true" aria-controls="band-settings-reading-panel"[^>]*>Reading</);
  assert.match(html, /role="tabpanel" id="band-settings-reading-panel" aria-labelledby="band-settings-reading-tab"/);
  const labels = Array.from(content.matchAll(/aria-label="([^"]+)"|<span [^>]*>(Size|Line height):[^<]*|>(Reset text settings)</g), (match) => match[1] ?? match[2] ?? match[3]);
  assert.deepEqual(labels, ["View", "English font", "Japanese font", "Size", "Line height", "Width", "Focus mode", "Reset text settings"]);
  const controls = Array.from(content.matchAll(/data-setting="[^"]+"[^>]*>([^<]+)<\/button>/g), (match) => match[1]);
  assert.deepEqual(controls, ["Page view", "Scroll view", "Serif", "Sans-serif", "Mincho", "Gothic", "Narrow", "Wide", "Off", "On"]);
  assert.doesNotMatch(content, /Theme|Reading settings|<h[1-6]\b/);
});
await check("C2 the sliders and Reset keep their limits, markers and phone tap height", () => {
  assert.match(content, /<input type="range" min="12" max="28" step="0.5" data-setting-size="true" class="w-full max-md:min-h-\[44px\] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"/);
  assert.match(content, /<input type="range" min="1.2" max="2.2" step="0.1" data-setting-line="true" class="w-full max-md:min-h-\[44px\] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"/);
  assert.match(content, /<button[^>]*data-settings-reset="true"[^>]*min-h-\[44px\][^>]*>Reset text settings<\/button>/);
  for (const button of content.matchAll(/<button[^>]*data-setting="[^>]*>/g)) assert.match(button[0], /min-h-\[44px\]/);
});

await check("C2 the existing controls issue the same patches and the Reader saves them", () => {
  const patches = [];
  const s = effectiveSettings({ fontEn: "sans", size: 24, index: false, focus: true }, "scroll");
  const [, , english, japanese, size, line, width, focus, reset] = ReaderSettingsRows({ s, onChange: (patch) => patches.push(patch) }).props.children;
  english.props.onPick("serif");
  japanese.props.onPick("gothic");
  size.props.children[1].props.onChange({ target: { value: "12.5" } });
  line.props.children[1].props.onChange({ target: { value: "2.1" } });
  width.props.onPick("wide");
  focus.props.onPick("off");
  reset.props.onClick();
  assert.deepEqual(patches, [{ fontEn: "serif" }, { fontJa: "gothic" }, { size: 12.5 }, { line: 2.1 }, { width: "wide" }, { focus: false }, { ...READER_DEFAULTS, view: "scroll", index: false }]);
  const [view] = ReaderSettingsRows({ s, onChange: (patch) => patches.push(patch) }).props.children;
  view.props.onPick("page");
  assert.deepEqual(patches.at(-1), { view: "page" });
  assert.match(book, /if \(Object.keys\(rest\).length\) save\(rest\);\s+if \(view\) changeView\(view\)/);
  assert.match(book, /void write\("PUT", "\/api\/read\/settings", \{ reader: body \}\);\s+\}, 400\)/);
  assert.match(book, /onChange: changeTextSettings, onOpen: closeComponents/);
  assert.match(band, /<ReaderSettingsRows s=\{reading.s\} onChange=\{reading.onChange\}/);
});

await check("C4 focus mode closes the pop-up, as do screen changes but not ordinary settings edits", () => {
  assert.equal(closeOnReaderChange(path, reading, { ...reading, s: { focus: true } }), true);
  assert.equal(closeOnReaderChange(path, reading, { ...reading, firstVisit: true }), true);
  assert.equal(closeOnReaderChange(path, reading, { ...reading, s: { ...reading.s, size: 20 } }), false);
  assert.equal(closeOnReaderChange(path, reading, { ...reading, at: 2 }), true);
  assert.equal(closeOnReaderChange(path, reading, { ...reading, at: null }), true);
  assert.equal(closeOnReaderChange(path, reading, { ...reading, view: "scroll" }), true);
  assert.equal(closeOnReaderChange(path, reading, null), true);
  assert.equal(closeOnReaderChange("/admin", reading, null), false);
  setReadingSettings(reading);
  toggleSettingsPopup(path, "band", {});
  assert.equal(getSettingsPopup()?.tab, "reading");
  setReadingSettings({ ...reading, s: { ...reading.s, focus: true } });
  assert.equal(getSettingsPopup(), null);
  clearReadingSettings(reading.owner);
});

const index = { slug: "made_up_book", titleEn: "Made Up Book", titleJa: "", author: "", publisher: "", year: "", isbn: "", pages: 3, synopsis: "", kind: "book", digits: 3, images: true, textPages: [1, 2, 3], agentPages: [1, 2, 3], humanPages: [], dataPages: [1, 2, 3], v1Pages: [], checkedPages: [], chapters: [], resumeAt: null };
const page = { pageId: "made_up_book/p001", n: 1, name: "Page 1", hasText: true, rows: [], terms: {}, extras: [], hasHuman: false, hasAgent: true, humanBy: null, v1: [], label: { agent: "", human: "", v1: "" }, checked: false };
const screen = (settings, props = {}) => renderToStaticMarkup(h(ReaderBook, { index, initialPages: [page], user: { name: "Made Up Reader", email: "reader@example.test", role: "reader", approved: true }, bookmarks: [], settings, view: "page", at: 1, theme: "sepia", note: "", ...props }));
const firstMarkup = screen({});
const firstContents = firstMarkup.slice(firstMarkup.lastIndexOf('<div role="dialog" aria-label="Reading settings"'), firstMarkup.lastIndexOf("</div>"));

await check("C5 the first-visit panel has Components first, its Theme row, and Start reading", () => {
  assert.match(firstContents, /^<div role="dialog" aria-label="Reading settings" data-reader-settings="true" data-first-visit=""[^>]*max-h-\[50vh\] md:left-4/);
  assert.match(firstContents, /aria-label="Components".*<h2[^>]*>Reading settings<.*aria-label="View".*aria-label="Theme".*aria-label="English font"/);
  assert.match(firstContents, /data-first-visit-footer.*data-image-note.*data-start-reading="true"[^>]*>Start reading<\/button>/);
  assert.doesNotMatch(firstContents, /data-settings-close|>Close</);
  assert.match(firstMarkup, /<button[^>]*data-phone-settings-open[^>]*\bdisabled=""/);
  assert.doesNotMatch(screen({ panelSeen: true }), /data-first-visit/);
  assert.equal((book.match(/onClose=\{closeFirstVisit\}/g) ?? []).length, 1);
  assert.match(book, /save\(\{ panelSeen: true \}\)/);
  assert.match(firstPanel, /onClick=\{onClose\} data-start-reading/);
  assert.match(firstPanel, /<ReaderSettingsRows[^>]*firstVisitTheme=\{\{ value: theme, onPick: onTheme \}\}/);
});

// Unit VW144 step c (Q-A 3:25.4): both openers offer Reading to a view-only link visitor.
await check("Q-A 3:25.4 link visitors keep Reading from the band and Aa", () => {
  const link = screen({}, { linkVisitor: true });
  assert.doesNotMatch(link, /data-first-visit|data-settings-open/);
  assert.match(link, /data-toolbar="View:scroll"/);
  assert.match(link, /<button(?=[^>]*data-phone-settings-open)(?![^>]*\bdisabled\b)[^>]*>Aa<\/button>/);
  assert.match(book, /setReadingSettings\(\{[^\n]*approved: user\.approved, firstVisit,/);
  assert.match(book, /linkVisitor \|\| offline \? Promise\.resolve/);
  assert.match(book, /if \(linkVisitor\) document.cookie = `\$\{LINK_VIEW_COOKIE\}=/);

  const linkReader = { ...reading, owner: "link-visitor", at: 1, approved: true, firstVisit: false };
  assert.equal(settingsTabs(path, linkReader), READING_SETTINGS_TABS);
  setReadingSettings(linkReader);
  try {
    for (const source of ["band", "phone"]) {
      toggleSettingsPopup(path, source, {});
      const request = getSettingsPopup();
      assert.equal(request?.source, source);
      assert.equal(request?.tab, "reading");
      assert.match(panelHtml({ reading: linkReader, firstTab: request.tab, sheet: source === "phone" }), /id="band-settings-reading-tab"[^>]*aria-selected="true"/);
      closeSettingsPopup();
      assert.equal(getSettingsPopup(), null);
    }
  } finally {
    clearReadingSettings(linkReader.owner);
  }
});

await check("C5 and C6 the store keeps one opener, refuses first visit, and closes on teardown", () => {
  const changes = [];
  const phone = {};
  const stop = subscribeSettings(() => changes.push(getSettingsPopup()?.source ?? null));
  setReadingSettings({ ...reading, firstVisit: true });
  toggleSettingsPopup(path, "band", {});
  toggleSettingsPopup(path, "phone", phone);
  assert.equal(getSettingsPopup(), null);
  setReadingSettings({ ...reading, onOpen: () => changes.push("close Components") });
  toggleSettingsPopup(path, "phone", phone);
  assert.deepEqual(getSettingsPopup(), { path, source: "phone", opener: phone, tab: "reading" });
  assert.deepEqual(changes.slice(-2), ["close Components", "phone"]);
  toggleSettingsPopup(path, "phone", phone);
  assert.equal(getSettingsPopup(), null);
  toggleSettingsPopup(path, "band", {});
  clearReadingSettings("other book");
  assert.equal(getReadingSettings()?.owner, reading.owner);
  clearReadingSettings(reading.owner);
  assert.equal(getSettingsPopup(), null);
  toggleSettingsPopup("/admin", "band", {});
  assert.equal(getSettingsPopup()?.tab, "theme");
  closeSettingsPopup();
  stop();
});

await check("C6 Aa opens the same pop-up and the desktop Reader bar has no Settings button", () => {
  assert.doesNotMatch(book, /data-settings-open/);
  assert.doesNotMatch(renderToStaticMarkup(h(ReaderBar)), />Settings<\/button>/);
  const reader = screen({ panelSeen: true });
  const toolbar = reader.slice(reader.indexOf("data-toolbar-top"), reader.indexOf("data-bottom-bar"));
  assert.doesNotMatch(toolbar, />Settings<\/button>/);
  assert.equal((reader.match(/data-phone-settings-open/g) ?? []).length, 1);
  assert.match(book, /md:hidden" data-bottom-bar[\s\S]*toggleSettingsPopup\(path, "phone", e.currentTarget\)\} data-phone-settings-open[^>]*>\s*Aa\s*<\/button>/);
  assert.match(band, /\{sheet \? createPortal\(popUp, document.body\) : popUp\}/);
  assert.match(band, /const sheet = open\?\.source === "phone"/);
  assert.match(band, /useAnchorPlace\(panel, "\[data-band-settings-open\]", open\?\.source === "band"\)/);
  assert.match(panelHtml({ sheet: true }), /z-50[^>]*fixed inset-x-0 bottom-0 max-h-\[85vh\] overflow-auto rounded-t md:hidden/);
  assert.match(panelHtml({ sheet: true }), /data-band-settings-close="true"[^>]*>Close<\/button>/);
  assert.match(html, /md:fixed md:right-4 md:top-14 md:w-72 max-md:mt-1/);
});

await check("Escape and outside press act on one pop-up, with first visit first on Escape", () => {
  const state = { firstVisit: false, bandOpen: false, showList: false, focus: false };
  const escape = (s, key = "Escape") => readerCloseAction({ ...state, ...s }, { key });
  assert.equal(escape({ firstVisit: true, bandOpen: true, showList: true, focus: true }), "firstVisit");
  assert.equal(escape({ bandOpen: true, showList: true, focus: true }), null);
  assert.equal(escape({ showList: true, focus: true }), "list");
  assert.equal(escape({ focus: true }), "focus");
  assert.equal(escape({}), null);
  assert.equal(escape({ showList: true }, "Enter"), null);
  for (const [target, action] of [["outside", "list"], ["listOpener", null], ["listDialog", null]]) {
    assert.equal(readerCloseAction({ ...state, showList: true }, { target }), action);
    assert.equal(readerCloseAction({ ...state, showList: true, firstVisit: true }, { target }), null);
    assert.equal(readerCloseAction({ ...state, showList: true, bandOpen: true }, { target }), null);
  }
  assert.equal(readerCloseAction(state, { target: "outside" }), null);
  assert.match(band, /if \(e.key !== "Escape"\) return;\s+e.preventDefault\(\);\s+e.stopPropagation\(\);\s+close\(\)/);
  assert.match(band, /window.addEventListener\("keydown", onKey, true\)/);
  assert.match(band, /panel.current\?\.contains\(target\) \|\| open.opener.contains\(target\)/);
  assert.match(band, /document.addEventListener\("pointerdown", onDown\)/);
  assert.match(band, /closeSettingsPopup\(\);\s+open.opener.focus\(\)/);
  assert.match(book, /const key = \(e: KeyboardEvent\) => \{\s+if \(e.defaultPrevented\) return;\s+const action = readerCloseAction/);
  assert.match(book, /watchOutside = showList && !firstVisit/);
  assert.match(book, /if \(watchOutside\) document.addEventListener\("pointerdown", outside\)/);
});

// Unit VW144 step c (Q-A 3:25.3): Escape and Start reading use one close action.
await check("Q-A 3:25.3 Escape closes first visit and saves the same mark as Start reading", () => {
  assert.equal(readerCloseAction({ firstVisit: true, bandOpen: false, showList: false, focus: false }, { key: "Escape" }), "firstVisit");
  assert.match(book, /e.preventDefault\(\);\s+e.stopPropagation\(\);\s+if \(action === "firstVisit"\) closeFirstVisit\(\);\s+else if \(action === "list"\)/);
  assert.match(book, /const closeFirstVisit = useCallback\(\(\) => \{\s+setPanelSeen\(true\);\s+save\(\{ panelSeen: true \}\);/);
  assert.match(book, /onClose=\{closeFirstVisit\}/);
  assert.match(firstPanel, /onClick=\{onClose\} data-start-reading/);
});

await check("Both panels share the Reading rows and Theme keeps its event and five buttons", () => {
  assert.match(band, /import ReaderSettingsRows from "\.\/ReaderSettingsRows"/);
  assert.match(firstPanel, /import ReaderSettingsRows from "\.\/ReaderSettingsRows"/);
  for (const source of [band, firstPanel]) assert.doesNotMatch(source, /data-setting-size|data-setting-line|data-settings-reset|label="Japanese font"/);
  assert.equal(THEME_EVENT, "htv-theme");
  const theme = panelHtml({ firstTab: "theme" });
  assert.match(theme, /role="tabpanel" id="band-settings-theme-panel" aria-labelledby="band-settings-theme-tab"/);
  assert.match(htmlText(theme), /Light High-contrast dark Sepia Solarized light Solarized dark/);
});

await check("Visible words and new comments use plain English", () => {
  const comments = [band, book, firstPanel, rows, read("lib/reading-settings-store.ts"), read("lib/settings-close.ts")].flatMap((source) => source.split("\n").filter((line) => line.includes("Unit VW144 step c")));
  const testComments = ["scripts/vw120-test.mjs", "scripts/vw144c-test.mjs"].flatMap((path) => read(path).match(/\/\/ Unit VW144 step c[^\n]*/g) ?? []);
  for (const text of [htmlText(html), htmlText(firstContents), ...comments, ...testComments]) assert.doesNotMatch(text, /[—;]|\b\w+['’](?:t|re|ve|ll|d|m|s)\b/);
});

if (process.argv.includes("--markup")) {
  console.log("READING TAB:\n" + html);
  console.log("FIRST-VISIT PANEL:\n" + firstContents);
}
done();
