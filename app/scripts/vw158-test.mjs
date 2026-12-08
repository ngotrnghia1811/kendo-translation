// Unit VW158 (Q-A 3:41.3, 3:41.4, 3:43.2): test the band and Reader bar without a server.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, readlinkSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = fileURLToPath(new URL("../", import.meta.url));
const baseline = process.env.VW158_BASELINE;
const records = process.env.VW158_RECORDS;
const read = (file, root = app) => readFileSync(path.join(root, file), "utf8");
const { check, done } = checker();
installAppHooks(app);

async function barMarkup(root) {
  const require = createRequire(path.join(root, "package.json"));
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { default: ReaderBar } = await import(pathToFileURL(path.join(root, "components/ReaderBar.tsx")).href);
  return (props) => renderToStaticMarkup(createElement(ReaderBar, props));
}

const markup = await barMarkup(app);
const adminPages = ["issues", "links", "readers", "versions"];
const base = "inline-flex min-h-[44px] items-center rounded border border-line px-2.5 py-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:h-9 md:min-h-0";
const open = `${base} border-tab-on bg-tab-on font-semibold text-tab-on-ink`;
const allBooks = (html) => html.match(/<a [^>]*href="\/read"[^>]*>All books<\/a>/)?.[0];

await check("R1 four admin callers close All books without aria-current", () => {
  for (const page of adminPages) {
    const source = read(`app/admin/${page}/page.tsx`);
    const calls = [...source.matchAll(/<ReaderBar[^\n]*\/>/g)];
    assert.equal(calls.length, 1, page);
    const noItemOpen = /\snoItemOpen\s*\/>$/.test(calls[0][0]);
    assert.equal(noItemOpen, true, page);
    const html = markup({ noItemOpen });
    assert.equal(allBooks(html), `<a class="${base}" href="/read">All books</a>`, page);
    assert.doesNotMatch(html, /aria-current=|bg-tab-on|font-semibold/, page);
  }
});

await check("R2 default still opens All books without aria-current", () => {
  assert.equal(allBooks(markup({})), `<a class="${open}" href="/read">All books</a>`);
});

if (baseline || records) {
  assert.ok(baseline && records, "Set both VW158_BASELINE and VW158_RECORDS");
  const oldMarkup = await barMarkup(baseline);
  await check("R2 other Reader bar callers match baseline markup", () => {
    const callers = {
      "app/read/page.tsx": [{}, { linkVisitor: true }],
      "app/read/[slug]/page.tsx": [{ onBook: true }, { onBook: true, linkVisitor: true }, { onBook: true, backHref: "/read/book" }, { onBook: true, backHref: "/read/book", linkVisitor: true }],
      "app/search/page.tsx": [{ onSearch: true }, { onSearch: true, linkVisitor: true }],
      "app/profile/page.tsx": [{ onProfile: true }],
      "app/dictionary/page.tsx": [{ onDictionary: true }, { onDictionary: true, linkVisitor: true }],
      "app/not-found.tsx": [{}],
      "components/OfflineReader.tsx": [{ onBook: true }, { backHref: "/read/book" }, { onSearch: true }, { onDictionary: true }],
    };
    for (const [file, cases] of Object.entries(callers)) {
      assert.equal(read(file), read(file, baseline), file);
      for (const props of cases) assert.equal(markup(props), oldMarkup(props), `${file}: ${JSON.stringify(props)}`);
    }
    // On admin pages only the All books class changes.
    assert.equal(markup({ noItemOpen: true }), oldMarkup({}).replace(open, base));
  });

  await check("R3 only the files in changed-files.json differ", () => {
    const manifest = JSON.parse(read("changed-files.json", records));
    const a = snapshot(app);
    const b = snapshot(baseline);
    const changed = [...new Set([...a.keys(), ...b.keys()])].filter((file) => a.get(file) !== b.get(file)).sort();
    assert.deepEqual(changed, manifest.map(({ path: file }) => file).sort());
  });
}

function snapshot(root, dir = "", map = new Map()) {
  for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
    if (/^(?:node_modules|\.next|secrets|\.env[^/]*|auth\.json|local-accounts\.txt|\.opencode(?:-workspace)?)$/.test(entry.name)) continue;
    const file = path.join(dir, entry.name);
    const full = path.join(root, file);
    if (entry.isDirectory()) snapshot(root, file, map);
    else if (entry.isSymbolicLink()) map.set(file, `link:${readlinkSync(full)}`);
    else if (entry.isFile()) {
      if (file === "viewer.config.json") {
        const { size, mtimeMs } = statSync(full);
        map.set(file, `${size}:${mtimeMs}`);
      } else map.set(file, createHash("sha256").update(readFileSync(full)).digest("hex"));
    }
  }
  return map;
}

const require = createRequire(import.meta.url);
const { createElement: h } = require("react");
const { renderToStaticMarkup: render } = require("react-dom/server");
const { BandSettingsPanel } = await import("../components/BandSettings.tsx");
const { PaneSettingsProvider, PaneFields } = await import("../components/PaneSettings.tsx");
const { default: Nav } = await import("../components/Nav.tsx");
const { navMenuClass } = await import("../components/NavMenuButton.tsx");
const { bandButtonClass } = await import("../components/BandMenu.tsx");
const store = await import("../lib/pane-settings-store.ts");
const { settingsTabs, initialSettingsTab } = await import("../lib/reading-settings-store.ts");
const { signedOutButtons, BAND_SIGNED_OUT } = await import("../lib/band-rules.ts");
const { PANE_IDS, PANE_LABELS } = await import("../lib/htv-settings.ts");
const paneSource = read("components/PaneSettings.tsx");
const bandSource = read("components/BandSettings.tsx");
const panel = (props) => render(h(BandSettingsPanel, { theme: "light", onPick() {}, onClose() {}, ...props }));
const fields = (id) => h(PaneFields, { id });
const section = (source, start, end) => {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
};

await check("R4 Panes tab follows the registered path and pane count", () => {
  const path = "/translate";
  const screen = { owner: "list", path, ids: ["list"], fields };
  let notices = 0;
  const unsubscribe = store.subscribePaneSettings(() => { notices++; });
  try {
    for (const panes of [null, { ...screen, ids: [] }, { ...screen, path: "/other" }]) {
      assert.deepEqual(settingsTabs(path, null, panes).map(({ id }) => id), ["theme"]);
    }
    assert.doesNotMatch(panel({ tabs: settingsTabs(path, null) }), />Panes</);
    store.setPaneSettings(screen);
    assert.equal(store.getPaneSettings(), screen);
    store.clearPaneSettings("old-screen");
    assert.equal(store.getPaneSettings(), screen);
    const tabs = settingsTabs(path, null, store.getPaneSettings());
    assert.deepEqual(tabs.map(({ id }) => id), ["theme", "panes"]);
    assert.match(panel({ tabs, panes: screen }), /id="band-settings-panes-tab"[^>]*aria-selected="false"[^>]*>Panes</);
    assert.equal(initialSettingsTab(tabs), "theme");
    store.clearPaneSettings(screen.owner);
    assert.equal(store.getPaneSettings(), null);
    assert.equal(notices, 2);
  } finally {
    unsubscribe();
    store.clearPaneSettings(screen.owner);
  }
});

await check("R5 picker names the visible panes and waits for a choice", () => {
  const path = "/translate/book";
  const ids = ["list", "ja", "tl3"];
  const html = panel({ tabs: settingsTabs(path, null, { path, ids }), panes: { ids, fields }, firstTab: "panes" });
  assert.match(html, /id="band-settings-panes-panel" aria-labelledby="band-settings-panes-tab"/);
  const labels = [...html.matchAll(/<button type="button" aria-pressed="false" class="([^"]+)">([^<]+)<\/button>/g)];
  assert.deepEqual(labels.map(([, , label]) => label), ids.map((id) => PANE_LABELS[id]));
  for (const [, classes] of labels) assert.match(classes, /(?:^| )max-md:min-h-11(?: |$)/);
  assert.doesNotMatch(html, /data-pane-fields/);
  assert.match(html, /md:w-72[^"\n]* md:overflow-auto/);
  const picker = read("components/PaneSettingsPicker.tsx");
  assert.match(picker, /onClick=\{\(\) => setPicked\(id\)\}/);
  assert.match(picker, /picked !== null && ids\.includes\(picked\)/);
  assert.match(picker, /selected !== null \? fields\(selected\) : null/);
});

await check("R6 the five pane cogs give way to screen registrations", () => {
  const sites = ["components/HtvBook.tsx", "components/HtvIndex.tsx", "components/HtvList.tsx", "app/translate/page.tsx"];
  assert.doesNotMatch([paneSource, ...sites.map((file) => read(file))].join("\n"), /\bPaneCog\b/);
  if (baseline) assert.equal(sites.map((file) => read(file, baseline)).join("\n").match(/<PaneCog\b/g).length, 5);
  const book = read(sites[0]);
  assert.match(book, /shownColumns\(columnOrder.order, readOnly\)\.flatMap/);
  assert.match(book, /if \(indexOpen\) ids\.unshift\("list"\)/);
  assert.match(book, /if \(tl3Open\) ids\.push\("tl3"\)/);
  assert.match(book, /<PaneSettingsRegistration ids=\{paneIds\} \/>/);
  for (const file of sites.slice(2)) assert.match(read(file), /<PaneSettingsRegistration ids=\{\["list"\]\} \/>/, file);
  assert.match(paneSource, /usePathname\(\) \?\? "\/"[\s\S]*setPaneSettings\(\{ owner, path, ids, fields: \(id\) => <PaneCtx.Provider value=\{value\}><PaneFields id=\{id\} \/><\/PaneCtx.Provider>/);
  assert.match(paneSource, /\[owner, path, ids, value\][\s\S]*clearPaneSettings\(owner\)/);
});

const saved = { v: 1, panes: {
  list: { font: "serif", size: 23, line: 1.8, color: { light: "#333333", dark: "#ffffff" }, bg: { light: "#333333", dark: "#000000" } },
  ja: { width: 63 }, tl3: { width: 544 },
} };
const paneHtml = (id, theme = "light") => render(h(PaneSettingsProvider, { initial: saved, theme }, fields(id)));
await check("R7 the fields use the same saved values and pane widths", () => {
  const list = paneHtml("list");
  assert.match(list, /<option value="serif" selected="">Serif<\/option>/);
  assert.match(list, /Font size: 23 px/);
  assert.match(list, /Line height: 1\.8/);
  assert.match(list, /Text color \(Light theme\)/);
  assert.match(list, /Background color \(Light theme\)/);
  for (const id of PANE_IDS) {
    const widths = { tl3: 544, ja: 63, agent: 37 };
    const range = paneHtml(id).match(new RegExp(`id="pane-${id}-width"[^>]*value="([0-9]+)"`));
    assert.equal(range?.[1], widths[id]?.toString(), id);
  }
  assert.match(paneSource, /JSON\.stringify\(\{ panes: latest.current \}\)/);
  if (baseline) {
    const old = read("components/PaneSettings.tsx", baseline);
    assert.equal(section(paneSource, "const SAVE_DELAY_MS", "// Unit VW158"), section(old, "const SAVE_DELAY_MS", "// ---------------------------------------------------------------- the cog"));
    for (const file of ["lib/htv-settings.ts", "app/api/htv/settings/route.ts"]) assert.equal(read(file), read(file, baseline), file);
    const edits = (source) => [
      ...["font: e.target", "size: Number", "line: Math.round"].map((key) => source.split("\n").find((line) => line.includes(key))?.trim()),
      ...[section(source, "function ColorRow", "\n}"), section(source, "const v = Number(e.target.value)", 'className="w-full"')]
        .map((s) => s.replaceAll("pane-${id}", "cog-${id}").split("\n").map((line) => line.trim()).filter(Boolean).join("\n")),
    ];
    assert.deepEqual(edits(paneSource), edits(old));
  }
});

await check("R8 pane resets and theme contrast keep their behavior", () => {
  assert.match(paneHtml("list"), /data-pane-reset="list">Reset this pane<\/button>/);
  assert.match(paneHtml("list"), /data-pane-reset-all="true">Reset all panes<\/button>/);
  assert.match(paneSource, /onClick=\{\(\) => reset\(id\)\}/);
  assert.match(paneSource, /onClick=\{resetAll\}/);
  assert.match(paneSource, /addEventListener\(THEME_EVENT, on\)/);
  assert.match(paneHtml("list"), /data-contrast-warning="true">Low contrast: 1\.0/);
  assert.match(paneHtml("list", "dark"), /data-contrast-ok="true">Contrast: 21\.0/);
});

await check("R9 the phone Aa sheet and Settings close rules stay the same", () => {
  assert.match(bandSource, /const sheet = open\?\.source === "phone";\s*const tabs = settingsTabs\(path, controller, sheet \? null : paneScreen\)/);
  const path = "/read/book";
  const reading = { path, at: 1, approved: true, firstVisit: false, s: { focus: false } };
  assert.equal(initialSettingsTab(settingsTabs(path, reading)), "reading");
  assert.match(bandSource, /open.opener.focus\(\)/);
  if (baseline) {
    const old = read("components/BandSettings.tsx", baseline);
    assert.equal(section(bandSource, "  useEffect(() =>", "  const popUp"), section(old, "  useEffect(() =>", "  const popUp"));
    for (const file of ["lib/settings-close.ts", "lib/use-escape.ts", "components/ReaderSettingsRows.tsx"]) assert.equal(read(file), read(file, baseline), file);
  }
});

const signIn = (href) => ({ label: "Sign in", href });
const signUp = { label: "Create an account", href: "/sign-up" };
await check("R10 signed-out button rules cover the paths and visitor types", () => {
  const cases = {
    "/sign-in": [signUp], "/sign-up": [signIn("/sign-in")], "/translate/sign-in": [signUp],
    "/link-ended": [signIn("/sign-in"), signUp], "/read": [signIn("/sign-in"), signUp],
    "/translate": [signIn("/translate/sign-in"), signUp], "/missing-page": [signIn("/sign-in"), signUp],
  };
  for (const [path, expected] of Object.entries(cases)) {
    assert.deepEqual(signedOutButtons(path, { signedIn: false, link: false }), expected, path);
    assert.deepEqual(signedOutButtons(path, { signedIn: true, link: false }), [], path);
    assert.deepEqual(signedOutButtons(path, { signedIn: false, link: true }), [], path);
  }
});

await check("R11 account buttons use the band style and compact Menu", () => {
  const html = render(h(Nav, { monitor: false, theme: "light", info: BAND_SIGNED_OUT }));
  const right = html.slice(html.indexOf("data-band-right"));
  const cls = bandButtonClass(false);
  assert.match(cls, /(?:^| )max-md:min-h-11(?: |$)/);
  assert.ok(right.includes(`class="${cls}" href="/sign-in">Sign in</a>`));
  assert.ok(right.includes(`class="${cls}" href="/sign-up">Create an account</a>`));
  assert.ok(right.indexOf(">Sign in<") < right.indexOf(">Create an account<"));
  assert.ok(right.indexOf(">Create an account<") < right.indexOf("data-band-settings-open"));
  assert.match(html, /data-menu-button="true" class="[^"]* min-h-11 /);
  assert.match(html, /data-top-menu="true" class="[^"]*max-md:hidden"/);
  assert.match(navMenuClass(true), /max-md:flex$/);
  assert.match(read("components/Nav.tsx"), /flex flex-wrap items-center gap-3[^"\n]*" data-band-right/);
  assert.match(read("components/Nav.tsx"), /<ViewAsSelect \/>\s*<BandSignedOut path=\{path\} info=\{info\} \/>\s*<BandSettings/);
  assert.match(read("app/layout.tsx"), /<Nav [^\n]*info=\{bandInfo\}/);
  assert.match(read("app/not-found.tsx"), /Page not found/);
  if (baseline) assert.equal(read("components/NavMenuButton.tsx"), read("components/NavMenuButton.tsx", baseline));
});

done();
