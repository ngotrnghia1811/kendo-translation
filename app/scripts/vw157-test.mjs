// Unit VW157 (Q-A 3:41.2 and 3:41.5): Reader navigation, Components and shared handlers.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, readlinkSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = fileURLToPath(new URL("..", import.meta.url));
const { check, done } = checker();
installAppHooks(app);
const { default: ReaderBar } = await import("../components/ReaderBar.tsx");
const { LINK_BAR_TEXT } = await import("../lib/view-link.ts");
const { escapeKeyHandler } = await import("../lib/use-escape.ts");
const { applyTheme, listenTheme, THEME_EVENT } = await import("../lib/theme-client.ts");
const read = (file, home = app) => readFileSync(path.join(home, file), "utf8");
const bar = read("components/ReaderBar.tsx");
const book = read("components/ReaderBook.tsx");
const theme = read("components/ThemeSwitch.tsx");
const readerTheme = read("components/ReaderTheme.tsx");
const backHref = "/read/made_up_book";
const render = (props) => renderToStaticMarkup(h(ReaderBar, props));
const attrs = (element) => Object.fromEntries([...element.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));
const links = (props) => Object.fromEntries([...render(props).matchAll(/<a ([^>]+)>([^<]+)<\/a>/g)].map(([, a, text]) => [text, attrs(a)]));
const tokens = (text) => text.split(/\s+/);
const focus = ["focus-visible:outline-2", "focus-visible:outline-offset-2", "focus-visible:outline-accent"];
const heights = ["min-h-[44px]", "md:min-h-0", "md:h-9"];
const pressed = ["border-tab-on", "bg-tab-on", "font-semibold", "text-tab-on-ink"];

await check("R1 four Next Links share the button shape", () => {
  assert.match(bar, /import Link from "next\/link"/);
  const tags = [...bar.matchAll(/<Link\s[^\n]+/g)];
  assert.equal(tags.length, 4);
  for (const [tag] of tags) assert.match(tag, /className=\{BAR_BUTTON\b/);
  for (const { class: style } of Object.values(links({ backHref }))) {
    for (const name of ["rounded", "border", "border-line", ...heights]) assert.ok(tokens(style).includes(name), name);
    assert.doesNotMatch(style, /\bunderline\b/);
  }
});

for (const [name, props, selected] of [
  ["no flags", {}, "All books"],
  ["backHref", { backHref }, null],
  ["onBook", { onBook: true }, null],
  ["onProfile", { onProfile: true }, null],
  ["onSearch", { onSearch: true }, "Search"],
  ["onDictionary", { onDictionary: true }, "Dictionary"],
  ["both flags", { onSearch: true, onDictionary: true }, ["Search", "Dictionary"]],
]) {
  await check(`R2 open page and aria for ${name}`, () => {
    const items = links(props);
    for (const [text, item] of Object.entries(items)) {
      const open = [selected].flat().includes(text);
      for (const token of pressed) assert.equal(tokens(item.class).includes(token), open, `${text} ${token}`);
      assert.equal(item["aria-current"], open && (text === "Search" || text === "Dictionary") ? "page" : undefined, text);
      assert.equal(item["aria-pressed"], undefined, text);
    }
    assert.equal("Book page" in items, Boolean(props.backHref));
  });
}

await check("R3 link order, text, routes, markers and view-only text", () => {
  const html = render({ backHref, linkVisitor: true });
  const items = links({ backHref });
  assert.deepEqual(Object.keys(items), ["All books", "Book page", "Search", "Dictionary"]);
  assert.deepEqual(Object.values(items).map((item) => item.href), ["/read", backHref, "/search", "/dictionary"]);
  assert.match(html, /<nav aria-label="Reader links"/);
  assert.match(html, /data-reader-bar="true"/);
  assert.equal(items.Search["data-search-link"], "true");
  assert.equal(items.Dictionary["data-dictionary-link"], "true");
  assert.ok(bar.includes("{LINK_BAR_TEXT}"));
  assert.ok(html.includes(`<span data-user="true" data-link-visitor="true">${LINK_BAR_TEXT}</span>`));
  assert.doesNotMatch(render({}), /data-link-visitor/);
});

await check("R3 ReaderBar prop contract", () => {
  assert.ok(bar.includes('function ReaderBar({ backHref, onBook = false, onProfile = false, onSearch = false, onDictionary = false, linkVisitor = false, noItemOpen = false }: { name?: string; email?: string; role?: Role; approved?: boolean; backHref?: string; onBook?: boolean; onProfile?: boolean; onSearch?: boolean; onDictionary?: boolean; linkVisitor?: boolean; noItemOpen?: boolean })'));
});

await check("R4 the four links wrap and have keyboard outlines", () => {
  assert.match(render({ backHref }), /<nav [^>]*class="flex flex-wrap /);
  for (const { class: style } of Object.values(links({ backHref }))) {
    for (const name of focus) assert.ok(tokens(style).includes(name), name);
  }
});

await check("R5 Components announces the dialog and retains its action", () => {
  const button = [...book.matchAll(/<button\b[\s\S]*?<\/button>/g)].map(([tag]) => tag).find((tag) => tag.includes("data-components-open"));
  assert.ok(button);
  assert.match(button, /aria-haspopup="dialog"/);
  assert.match(button, /aria-expanded=\{showList\}/);
  assert.match(button, /closeSettingsPopup\(\);\s*setShowList\(\(v\) => !v\);/);
  assert.match(button, />\s*Components\s*<\/button>/);
  const classes = tokens(attrs(button).className);
  for (const name of [...focus, "min-h-[44px]", "md:min-h-0"]) assert.ok(classes.includes(name), name);
  assert.match(book, /\{showList && !firstVisit \? componentList\(false\) : null\}/);
  assert.match(read("components/ReaderComponentList.tsx"), /role="dialog"/);
});

const escapeFiles = ["components/HtvMarkedText.tsx", "components/ReaderPageView.tsx"];
for (const file of escapeFiles) {
  await check(`R7 ${file} retains listener targets and phase`, () => {
    const source = read(file);
    assert.match(source, /import \{ escapeKeyHandler \} from "@\/lib\/use-escape"/);
    assert.doesNotMatch(source, /e\.key === "Escape"/);
    assert.match(source, /const key = escapeKeyHandler\(onClose\);[\s\S]*?window\.addEventListener\("keydown", key\);\n    window\.addEventListener\("mousedown", down\);\n    window\.addEventListener\("scroll", (scroll|onClose), true\);\n    return \(\) => \{\n      window\.removeEventListener\("keydown", key\);\n      window\.removeEventListener\("mousedown", down\);\n      window\.removeEventListener\("scroll", \1, true\);\n    \};\n  \}, \[onClose\]\);/);
  });
}

await check("R7 the shared Escape key callback has no other event effects", () => {
  let closed = 0;
  let other = 0;
  const listener = escapeKeyHandler(() => closed++);
  const unrelated = escapeKeyHandler(() => other++);
  for (const key of ["Esc", "Enter", "Escape"]) {
    const unexpected = () => assert.fail("Escape cannot alter propagation or default");
    listener({ key, defaultPrevented: true, preventDefault: unexpected, stopPropagation: unexpected });
  }
  assert.deepEqual([closed, other], [1, 0]);
  unrelated({ key: "Escape" });
  assert.deepEqual([closed, other], [1, 1]);
});

for (const [file, source, save] of [
  ["ReaderBook", book, /void sendJson\("PUT", "\/api\/theme", \{ theme: t \}\)/],
  ["ThemeSwitch", theme, /await fetch\("\/api\/theme", \{ method: "PUT"/],
]) {
  await check(`R7 ${file} retains theme guard, effect and save order`, () => {
    assert.doesNotMatch(source, /setAttribute\("data-theme"|addEventListener\(THEME_EVENT|dispatchEvent\(new CustomEvent\(THEME_EVENT/);
    assert.match(source, /useEffect\(\(\) => \{\n    return listenTheme\(setTheme\);\n  \}, \[\]\);/);
    assert.match(source, new RegExp(`if \\(t === theme\\) return;\\s*setTheme\\(t\\);\\s*applyTheme\\(t\\);\\s*${save.source}`));
  });
}

await check("R7 ReaderTheme retains its explicit guard and does not save", () => {
  assert.match(readerTheme, /useEffect\(\(\) => \{\n    if \(explicit\) return;\n    applyTheme\(theme\);\n  \}, \[theme, explicit\]\);/);
  assert.doesNotMatch(readerTheme, /setAttribute\("data-theme"|dispatchEvent|\/api\/theme/);
});

await check("R7 theme attribute precedes the event and cleanup removes only its own listener", () => {
  const descriptors = Object.fromEntries(["window", "document"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const calls = [];
  const target = new EventTarget();
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, value: target });
    Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: { setAttribute: (...args) => calls.push(args) } } });
    assert.equal(THEME_EVENT, "htv-theme");
    assert.match(theme, /export \{ THEME_EVENT \} from "@\/lib\/theme-client"/);
    const stop = listenTheme((name) => calls.push(["first", name]));
    const stopOther = listenTheme((name) => calls.push(["second", name]));
    target.dispatchEvent(new CustomEvent("unrelated", { detail: "dark" }));
    applyTheme("sepia");
    stop();
    applyTheme("solarized-dark");
    stopOther();
    target.dispatchEvent(new CustomEvent("htv-theme", { detail: "light" }));
    assert.deepEqual(calls, [["data-theme", "sepia"], ["first", "sepia"], ["second", "sepia"], ["data-theme", "solarized-dark"], ["second", "solarized-dark"]]);
  } finally {
    for (const [name, descriptor] of Object.entries(descriptors)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});

const baseline = process.env.VW157_BASELINE;
const records = process.env.VW157_RECORDS;
if (baseline || records) {
  assert.ok(baseline && records, "Set both VW157_BASELINE and VW157_RECORDS");
  const manifest = JSON.parse(read("changed-files.json", records));
  const unchanged = [
    ...["Nav", "PanelDragBar", "ReaderPanels", "BookSortMenu", "PaneSettings", "VisualIssueTool", "ThinkingMenu", "BandSettings", "ModelPicker", "BandMenu", "BookSearch", "ConfirmDialog", "RestartDialog", "VisualIssueEditor", "RunSettingsForm", "VectorMapPrompt", "OfflineReader", "OfflineBits"].map((name) => `components/${name}.tsx`),
    "lib/settings-close.ts", "lib/visual-issue-rules.ts", "lib/theme.ts", "lib/htv-settings.ts",
    "app/layout.tsx", "app/api/theme/route.ts", "app/api/htv/login/route.ts", "app/globals.css",
    "app/read/layout.tsx", "app/read/[slug]/page.tsx", "app/search/layout.tsx", "app/profile/layout.tsx",
    "app/dictionary/layout.tsx", "app/sign-in/page.tsx", "app/sign-up/page.tsx", "app/link-ended/page.tsx", "app/not-found.tsx",
  ];
  await check("R6 all unmerged Escape and theme spots match baseline", () => {
    assert.match(read("inventory.md", records), /## Escape[\s\S]*## Theme/);
    for (const file of unchanged) assert.equal(read(file), read(file, baseline), file);
    const closeEffect = /  \/\/ Unit VW144 step c: the band owns its pop-up\.[\s\S]*?(?=  \/\/ Arrow keys)/;
    assert.ok(closeEffect.test(book));
    assert.equal(book.match(closeEffect)[0], read("components/ReaderBook.tsx", baseline).match(closeEffect)[0]);
    for (const file of escapeFiles) {
      const old = read(file, baseline);
      assert.equal(read(file).replace('import { escapeKeyHandler } from "@/lib/use-escape";\n', "").replace("const key = escapeKeyHandler(onClose);", 'const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();'), old, file);
    }
  });

  const changed = difference(app, baseline);
  await check("R8 at most eight files for the clean-up", () => {
    const part3 = changed.filter((file) => !file.startsWith("scripts/") && !["components/ReaderBar.tsx", "components/ReaderBook.tsx"].includes(file));
    assert.ok(part3.length <= 8, part3.join(", "));
  });
  await check("R9 old tests lose no assertion or named case", () => {
    const oldTests = changed.filter((file) => /^scripts\/.*-test\.mjs$/.test(file) && file !== "scripts/vw157-test.mjs");
    assert.ok(oldTests.length > 0);
    for (const file of oldTests) {
      for (const needle of [/\bassert(?:\.[A-Za-z]+)?\(/g, /\bcheck\(/g]) {
        assert.ok([...read(file).matchAll(needle)].length >= [...read(file, baseline).matchAll(needle)].length, file);
      }
    }
  });
  await check("Only the files in changed-files.json differ", () => {
    assert.deepEqual(changed, manifest.map(({ path: file }) => file).sort());
  });
}

function difference(left, right) {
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
  const a = snapshot(left);
  const b = snapshot(right);
  return [...new Set([...a.keys(), ...b.keys()])].filter((file) => a.get(file) !== b.get(file)).sort();
}

done();
