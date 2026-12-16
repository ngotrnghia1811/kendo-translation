// Unit VW144 step b (Q-A 3:195.2 rows B1 to B6 and Q-A 3:21.3 row E1).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app, "/read/made-up-book");
const require = createRequire(path.join(app, "package.json"));
const { createElement: h } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { default: Nav } = await import("../components/Nav.tsx");
const { BandSettingsPanel } = await import("../components/BandSettings.tsx");
const { ViewAsProvider } = await import("../components/ViewAsProvider.tsx");
const { BAND_SIGNED_OUT } = await import("../lib/band-rules.ts");
const { BAND_SETTINGS_TABS } = await import("../lib/band-settings.ts");
const { THEME_EVENT } = await import("../components/ThemeSwitch.tsx");
const { THEME_NAMES, THEME_LABELS } = await import("../lib/htv-settings.ts");
const { COMPONENTS_OPENER, readerCloseAction } = await import("../lib/settings-close.ts");

const read = (file) => readFileSync(path.join(app, file), "utf8");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const tags = (html) => html.match(/<button\b[^>]*>[^<]*<\/button>/g) ?? [];
const { check, done } = checker();
const nav = read("components/Nav.tsx");
const band = read("components/BandSettings.tsx");
const book = read("components/ReaderBook.tsx");
const theme = read("components/ThemeSwitch.tsx");
const themeClient = read("lib/theme-client.ts");

const person = (role) => ({ signedIn: true, role, name: "Made Up", email: "made.up@example.test", approved: true, link: false });
for (const [label, info] of Object.entries({
  signedOut: BAND_SIGNED_OUT,
  reader: person("reader"),
  translator: person("translator"),
  admin: person("admin"),
  viewOnly: { ...BAND_SIGNED_OUT, link: true },
})) {
  await check(`B1 ${label} has one Settings button in the right group`, () => {
    const admin = info.role === "admin";
    const html = renderToStaticMarkup(h(ViewAsProvider, { admin, view: null, monitor: false }, h(Nav, { info, theme: "sepia", monitor: false })));
    const open = tags(html).filter((t) => t.includes("data-band-settings-open"));
    assert.equal(open.length, 1);
    assert.match(open[0], /aria-haspopup="dialog" aria-expanded="false".*max-md:min-h-11.*>Settings<\/button>/);
    const pos = (value) => html.indexOf(value);
    assert.ok(pos("data-top-menu") < pos("data-band-right") && pos("data-band-right") < pos("data-band-settings-open"));
    assert.equal(pos("data-view-as") !== -1, admin);
    if (admin) assert.ok(pos("data-view-as") < pos("data-band-settings-open"));
    const name = pos('data-band-menu-button="user"');
    if (info.signedIn) assert.ok(name > pos("data-band-settings-open"));
    else assert.equal(name, -1);
    assert.doesNotMatch(html, /data-theme-switch|data-band-settings-panel/);
    if (process.argv.includes("--markup")) console.log(label, html.slice(pos("data-band-right"), html.lastIndexOf("</header>")));
  });
}

await check("B2 uses the VW142 hook and stays in flow on a phone", () => {
  assert.ok(band.includes('useAnchorPlace(panel, "[data-band-settings-open]", open?.source === "band")'));
  assert.match(band, /md:fixed[^"\n]*md:w-72 max-md:mt-1/);
  assert.match(band, /className="relative max-md:w-full"/);
});

await check("B3 the open panel has one selected Theme tab and one linked tabpanel", () => {
  const html = renderToStaticMarkup(h(BandSettingsPanel, { theme: "sepia" }));
  assert.deepEqual(BAND_SETTINGS_TABS, [{ id: "theme", label: "Theme" }]);
  assert.match(html, /role="dialog" aria-label="Settings" data-band-settings-panel/);
  assert.match(html, /role="tablist"/);
  assert.equal((html.match(/role="tab"/g) ?? []).length, 1);
  assert.match(html, /id="band-settings-theme-tab"[^>]*role="tab" aria-selected="true" aria-controls="band-settings-theme-panel"[^>]*>Theme</);
  assert.match(html, /role="tabpanel" id="band-settings-theme-panel" aria-labelledby="band-settings-theme-tab"/);
});

await check("B4 five theme buttons, one pressed mark, and phone tap height", () => {
  assert.deepEqual(THEME_NAMES, ["light", "dark", "sepia", "solarized-light", "solarized-dark"]);
  for (const selected of THEME_NAMES) {
    const html = renderToStaticMarkup(h(BandSettingsPanel, { theme: selected }));
    assert.match(html, /role="tabpanel"[^>]*><div role="group" aria-label="Color theme"[^>]*data-theme-switch/);
    const buttons = tags(html).filter((tag) => tag.includes("aria-pressed"));
    assert.deepEqual(buttons.map((tag) => tag.replace(/<[^>]+>/g, "")), ["Light", "High-contrast dark", "Sepia", "Solarized light", "Solarized dark"]);
    assert.equal(buttons.filter((tag) => tag.includes('aria-pressed="true"')).length, 1);
    assert.ok(buttons.find((tag) => tag.includes('aria-pressed="true"')).endsWith(`>${THEME_LABELS[selected]}</button>`));
    assert.ok(buttons.every((tag) => tag.includes("max-md:min-h-11")));
  }
});

await check("B4 the band keeps theme state and one PUT call", () => {
  assert.ok(!nav.includes("ThemeSwitch"));
  assert.match(band, /useThemeSwitch\(initial\)/);
  assert.match(band, /<BandSettingsPanel panel=\{panel\} theme=\{theme\} onPick=\{pick\} onClose=/);
  assert.match(theme, /useState<ThemeName>\(initial\)/);
  assert.match(theme + themeClient, /listenTheme\(setTheme\)[\s\S]*addEventListener\(THEME_EVENT, on\)/);
  assert.match(theme, /onClick=\{\(\) => onPick\(o.value\)\}/);
  assert.match(theme + themeClient, /applyTheme\(t\)[\s\S]*document\.documentElement\.setAttribute\("data-theme", t\)/);
  assert.match(theme + themeClient, /applyTheme\(t\)[\s\S]*dispatchEvent\(new CustomEvent\(THEME_EVENT, \{ detail: t \}\)\)/);
  assert.equal((theme.match(/fetch\("\/api\/theme", \{ method: "PUT"/g) ?? []).length, 1);
  assert.equal(THEME_EVENT, "htv-theme");
  for (const [file, shared] of [["ReaderBook", "applyTheme, listenTheme"], ["ReaderTheme", "applyTheme"], ["PaneSettings", ""], ["OfflineBits", ""]]) {
    assert.ok(read(`components/${file}.tsx`).includes(shared ? `import { ${shared} } from "@/lib/theme-client"` : 'import { THEME_EVENT } from "./ThemeSwitch"'));
  }
});

await check("B5 route scope, toggle, Escape capture, outside press, Close and focus", () => {
  assert.match(band, /const path = usePathname\(\) \?\? "\/"/);
  assert.match(band, /const open = request\?\.path === path \? request : null/);
  assert.match(band, /onClick=\{\(e\) => toggleSettingsPopup\(path, "band", e.currentTarget\)\}/);
  assert.match(band, /window.addEventListener\("keydown", onKey, true\)/);
  assert.match(band, /if \(e\.key !== "Escape"\) return;\s+e\.preventDefault\(\);\s+e\.stopPropagation\(\);\s+close\(\)/);
  assert.match(band, /document.addEventListener\("pointerdown", onDown\)/);
  assert.match(band, /panel\.current\?\.contains\(target\) \|\| open.opener.contains\(target\)\) return/);
  assert.match(band, /const close = \(\) => \{\s+closeSettingsPopup\(\);\s+open.opener.focus\(\)/);
  assert.match(renderToStaticMarkup(h(BandSettingsPanel, { theme: "light" })), /<button[^>]*data-band-settings-close[^>]*>Close<\/button>/);
  assert.match(band, /data-band-settings-close onClick=\{onClose\}/);
});

await check("B6 the ReaderBar file stays identical and step c replaces the old toolbar opener", () => {
  assert.equal(hash(read("components/ReaderBar.tsx")), "a3c554ddaa5badc618f1cc9f2080529e3e0eaff56971df714ce2f070aec7ed51");
  assert.equal(hash(read("components/ReaderSettingsPanel.tsx")), "230d6f2cc170a0e2475637a512a8c2b0b59b1a382f11ebe3b7a2f0e6c373bc1a");
  assert.doesNotMatch(book, /<button[^>]*data-settings-open[^>]*>[^<]*<\/button>/);
  assert.equal(book.split("data-phone-settings-open").length, 2);
});

const state = { firstVisit: false, bandOpen: false, showList: false, focus: false };
await check("E1 outside press closes Components but not inside, on its button or during first visit", () => {
  for (const [target, action] of [["outside", "list"], ["listOpener", null], ["listDialog", null]]) {
    assert.equal(readerCloseAction({ ...state, showList: true, focus: true }, { target }), action);
    assert.equal(readerCloseAction({ ...state, showList: true, firstVisit: true }, { target }), null);
  }
  assert.equal(readerCloseAction(state, { target: "outside" }), null);
  assert.equal(readerCloseAction({ ...state, bandOpen: true, showList: true }, { target: "outside" }), null);
});

await check("E1 Escape closes first visit before the band, Components or focus", () => {
  const order = [["firstVisit", "firstVisit"], ["bandOpen", null], ["showList", "list"], ["focus", "focus"]];
  const open = Object.fromEntries(order.map(([key]) => [key, true]));
  for (const [key, action] of order) {
    assert.equal(readerCloseAction(open, { key: "Escape" }), action);
    open[key] = false;
  }
  assert.match(book, /\{showList && !firstVisit \? componentList\(false\) : null\}/);
  assert.match(book, /closest\("\[data-components-list\]"\) \? "listDialog"/);
  assert.equal(COMPONENTS_OPENER, "[data-components-open]");
  assert.match(book, /closest\(COMPONENTS_OPENER\) \? "listOpener"/);
  assert.match(book, /const watchOutside = showList && !firstVisit/);
  assert.match(book, /const action = readerCloseAction\(state\(\), \{ target \}\);\s+if \(action === "list"\) setShowList\(false\)/);
});

await check("new comments and visible words use plain English", () => {
  const lines = [band, read("lib/band-settings.ts"), theme, read("lib/settings-close.ts")].flatMap((src) => src.split("\n"));
  const text = lines.filter((line) => /Unit VW144 step b/.test(line)).map((line) => line.trim());
  text.push(...[...band.matchAll(/>([A-Za-z]+)</g)].map((m) => m[1]), "Settings", ...BAND_SETTINGS_TABS.map((tab) => tab.label));
  for (const line of text) assert.doesNotMatch(line, /[—;]|\b\w+['’](?:t|re|ve|ll|d|m|s)\b/);
});
done();
