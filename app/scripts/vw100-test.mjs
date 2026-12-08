// Unit VW100 (Q-A 3:29.2 "Compact top bar in VW100"): server-free tests of the markup of the top bar (components/Nav.tsx, components/NavMenuButton.tsx).
// Which form shows at which width is CSS (below 768 px: site name and one button "Menu"; from 768 px up: the bar of commit 3f64bb1). The browser check
// measures it. This test checks the markup: the button attributes, the ids, the one list of links per path and monitor flag, the reader pages, the desktop classes.
// Made-up data only: no real article ID, no e-mail address.
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw100-test.mjs. It prints "<n> passed, <m> failed" and exits 1 on a failure.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire, registerHooks } from "node:module";
import { checker, htmlText, installAppHooks } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app);
// A navigation stub with an address that the test sets (globalThis.__vw100), registered after the kit, so that it wins.
const nav = `const a = () => globalThis.__vw100 ?? "/";
export const useRouter = () => ({ push() {} });
export const useSearchParams = () => new URLSearchParams();
export const usePathname = () => a();
export const notFound = () => { throw new Error("notFound"); };
export const redirect = (u) => { throw new Error("redirect " + u); };`;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/navigation") return { url: `data:text/javascript,${encodeURIComponent(nav)}`, shortCircuit: true };
    return next(specifier, context);
  },
});
const at = (p) => (globalThis.__vw100 = p);

const require = createRequire(path.join(app, "package.json"));
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const h = (C, props) => renderToStaticMarkup(React.createElement(C, props));
const read = (rel) => readFileSync(path.join(app, rel), "utf8");
const { check, done } = checker();

const Nav = (await import("../components/Nav.tsx")).default;
const BAND_RULES = await import("../lib/band-rules.ts");
const { default: NavMenuButton, NAV_MENU_ID, navMenuClass } = await import("../components/NavMenuButton.tsx");

const ALL = [
  ["/", "Monitor dashboard"],
  ["/runs", "Lists"],
  ["/books", "Books"],
  ["/settings/run", "Run settings"],
  ["/json", "JSON viewer"],
  ["/monitor/issues", "Issues"], // Unit VW121 (Q-A 3:112.2 row 6): the tab of the visual issues of this Mac
  ["/translate", "Human translation"],
];
const render = (p, monitor = true, theme = "light") => (at(p), h(Nav, { monitor, theme }));
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const links = (html) => [...html.matchAll(/<a\s([^>]*)>(.*?)<\/a>/g)].map((m) => ({ ...attrs(m[1]), text: htmlText(m[2]).trim() }));
const buttonTag = (html) => html.match(/<button[^>]*data-menu-button[^>]*>/)?.[0] ?? "";
const idx = (html, s) => html.indexOf(s);

// ---------------------------------------------------------------- part 1: the button

await check("the Menu button: a real button with the word Menu, aria-expanded false, aria-controls the menu id, hidden from 768 px up", () => {
  const html = render("/");
  const b = buttonTag(html);
  assert.ok(b.startsWith("<button"), "a <button>");
  const a = attrs(b);
  assert.equal(a.type, "button");
  assert.equal(a["aria-expanded"], "false");
  assert.equal(a["aria-controls"], NAV_MENU_ID);
  assert.equal(NAV_MENU_ID, "top-menu");
  assert.ok(a.class.split(" ").includes("md:hidden"), "md:hidden");
  assert.ok(a.class.split(" ").includes("min-h-11") && a.class.split(" ").includes("min-w-11"), "hit area 44 px (Tailwind spacing 11)");
  assert.match(a.class, /focus-visible:outline-2/);
  const text = htmlText(html.slice(html.indexOf(b), html.indexOf("</button>", html.indexOf(b)))).trim();
  assert.equal(text, "Menu", "the word stays on the button");
  assert.ok(html.slice(html.indexOf(b)).includes('<svg aria-hidden="true"'), "the icon is hidden from the screen reader");
});

await check("the Menu button, open: aria-expanded true and a cross icon; closed: three lines", () => {
  const closed = h(NavMenuButton, { open: false, onToggle() {} });
  const open = h(NavMenuButton, { open: true, onToggle() {} });
  assert.equal(attrs(closed.match(/<button[^>]*>/)[0])["aria-expanded"], "false");
  assert.equal(attrs(open.match(/<button[^>]*>/)[0])["aria-expanded"], "true");
  assert.ok(closed.includes('d="M3 5H15M3 9H15M3 13H15"'));
  assert.ok(open.includes('d="M4 4L14 14M14 4L4 14"'));
  assert.equal(htmlText(open).trim(), "Menu");
  assert.match(open, /aria-expanded:bg-band-ink aria-expanded:text-band/);
});

await check("the menu box: the id of aria-controls exists once, holds the nav and Settings, and comes after the button", () => {
  const html = render("/");
  assert.equal((html.match(/id="top-menu"/g) ?? []).length, 1);
  const m = idx(html, 'id="top-menu"');
  const b = idx(html, "data-menu-button");
  assert.ok(b > 0 && m > b, "the menu follows the button, so Tab goes from the button into the links");
  assert.ok(idx(html, "<nav") > m, "the nav is inside the menu box");
  assert.ok(idx(html, "data-band-settings-open") > idx(html, "</nav>"), "Settings follows the links inside the menu box");
  assert.ok(html.indexOf("</header>") > idx(html, "data-band-settings-open"));
});

await check("closed and open classes of the menu box", () => {
  assert.equal(navMenuClass(false), "md:contents max-md:basis-full max-md:flex-col max-md:pb-2 max-md:hidden");
  assert.equal(navMenuClass(true), "md:contents max-md:basis-full max-md:flex-col max-md:pb-2 max-md:flex");
  const closed = render("/");
  assert.ok(closed.includes(`class="${navMenuClass(false)}"`), "the page starts closed");
  const menuTokens = attrs(closed.match(/<div[^>]*id="top-menu"[^>]*>/)[0]).class.split(" ");
  assert.ok(menuTokens.includes("max-md:hidden") && !menuTokens.includes("max-md:flex"), "no open class in the first render");
});

// ---------------------------------------------------------------- part 2: the links of the band (unit VW144 step a replaced the 7 tabs)
// Unit VW144 step a (Q-A 3:191.5 rows S1 to S6, Q-A 3:192.2 "Both", Q-A 3:192.3 rows R1 to R3): the 7 text tabs are gone. The 6 Monitor items are the group "Monitor (this Mac only)" of the
// Admin menu (an admin) or the menu of the Monitor button (a person with no Admin button on this Mac). "Human translation" is the Translator button. No page name stands in the band.
// The cases of this part check what is left of the VW100 rules: one nav, one Settings button, the Menu button, and the empty nav hidden on the phone.

await check("monitor on, signed out: no text link in the band, one Monitor menu button, one nav, one Settings button, one header", () => {
  const html = render("/");
  assert.deepEqual(links(html).map((x) => x.href), ["/sign-in", "/sign-up"], "only the account buttons are links");
  assert.equal((html.match(/<nav/g) ?? []).length, 1);
  assert.equal((html.match(/data-band-settings-open/g) ?? []).length, 1);
  assert.equal((html.match(/aria-label="Roles"/g) ?? []).length, 1);
  assert.equal((html.match(/data-band-menu-button="monitor"/g) ?? []).length, 1, "the guard row: a person on this Mac with no Admin button keeps a way to the Monitor pages");
  assert.equal((html.match(/<header/g) ?? []).length, 1);
});

await check("the 6 Monitor items are the old tabs of unit VW100 in the same order, and Human translation is no Monitor item", () => {
  const R = BAND_RULES;
  assert.deepEqual(R.MONITOR_ITEMS.map((x) => x.href), ALL.slice(0, 6).map((x) => x[0]));
  assert.deepEqual(R.MONITOR_ITEMS.map((x) => x.label), ALL.slice(0, 6).map((x) => x[1]));
  assert.deepEqual(ALL[6], ["/translate", "Human translation"], "the 7th old tab is now the Translator button");
  assert.equal(R.roleButtonsFor({ signedIn: true, role: "translator", link: false })[1].href, "/translate");
});

await check("the Monitor button is open on the Monitor pages and on no other page", () => {
  const open = ["/", "/monitor/phase-2", "/monitor/made-up-book", "/runs", "/runs/20000101T000000Z", "/books", "/page/made-up-book/p001", "/settings/run", "/json", "/json/made-up"];
  const shut = ["/translate", "/translate/made-up-book", "/read", "/made-up"];
  const state = (p) => attrs(render(p).match(/<button[^>]*data-band-menu-button="monitor"[^>]*>/)[0])["aria-current"];
  for (const p of open) assert.equal(state(p), "page", p);
  for (const p of shut) assert.equal(state(p), undefined, p);
});

await check("monitor off, signed out: no link, no Monitor button, no Monitor words, the Menu button stays", () => {
  const html = render("/translate", false);
  assert.deepEqual(links(html).map((x) => x.href), ["/translate/sign-in", "/sign-up"]);
  assert.ok(buttonTag(html).includes("data-menu-button"));
  assert.equal(html.includes("data-band-menu-button"), false);
  assert.equal(htmlText(html).includes("Monitor dashboard"), false);
});

await check("no site name in the band on any path (unit VW144 row R1: the page name is removed)", () => {
  for (const p of ["/", "/runs", "/translate", "/translate/made-up-book", "/read", "/admin"]) {
    for (const monitor of [true, false]) {
      const t = htmlText(render(p, monitor));
      for (const w of ["agent-translation-monitor", "human-translation-view", "Kendo books"]) assert.ok(!t.includes(w), `${p} ${w}`);
    }
  }
});

await check("signed out with the switch off: the roles nav is empty and hidden on the phone, and Settings stays in the menu", () => {
  for (const p of ["/read", "/read/made-up-book", "/admin", "/admin/readers", "/sign-in", "/sign-up"]) {
    const html = render(p, false);
    assert.deepEqual(links(html).map((x) => x.href), p === "/sign-in" ? ["/sign-up"] : p === "/sign-up" ? ["/sign-in"] : ["/sign-in", "/sign-up"], `${p} links`);
    assert.ok(buttonTag(html).includes("data-menu-button"), `${p} button`);
    assert.ok(idx(html, "data-band-settings-open") > idx(html, 'id="top-menu"'), `${p} Settings in the menu`);
    assert.match(html.match(/<nav[^>]*>/)[0], /max-md:hidden/, `${p} empty nav hidden on the phone`);
  }
  assert.ok(!/max-md:hidden/.test(render("/read", true).match(/<nav[^>]*>/)[0]), "a nav with the Monitor button shows in the open menu");
});

await check("the theme buttons are no longer in the closed band", () => {
  const html = render("/", true, "sepia");
  assert.ok(html.includes("data-band-settings-open"));
  assert.ok(!html.includes("data-band-settings-panel"));
  assert.ok(!html.includes("data-theme-switch"));
  assert.ok(!html.includes('aria-pressed="true"'));
  for (const t of ["Light", "High-contrast dark", "Sepia", "Solarized light", "Solarized dark"]) assert.ok(!html.includes(`>${t}<`), t);
});

// ---------------------------------------------------------------- part 3: the desktop form (VW92 rule)

await check("desktop classes of the band (unit VW144 step a): header, nav, buttons, and the wrappers that turn into display: contents from 768 px", () => {
  const html = render("/");
  const header = attrs(html.match(/<header[^>]*>/)[0]);
  assert.equal(header.class, "border-b border-line bg-band text-band-ink px-6 py-2 flex flex-wrap md:flex-nowrap items-center gap-x-4");
  assert.ok("data-top-band" in header);
  const navTag = attrs(html.match(/<nav[^>]*>/)[0]);
  for (const c of ["flex", "flex-wrap", "items-center", "gap-2"]) assert.ok(navTag.class.split(" ").includes(c), `nav ${c}`);
  // The two wrappers have md:contents, so that they make no box from 768 px up. The right group has no md:contents: it is a flex item that moves to the right edge (md:ml-auto).
  const wrappers = [...html.matchAll(/<div[^>]*class="([^"]*md:contents[^"]*)"/g)].map((m) => m[1]);
  assert.equal(wrappers.length, 2, "row of the Menu button, menu box");
  for (const w of wrappers) assert.ok(w.split(" ").includes("md:contents"), w);
  assert.match(html, /data-band-right[^>]*>/);
  assert.match(attrs(html.match(/<div[^>]*data-band-right[^>]*>/)[0]).class, /md:ml-auto/);
  // Every phone-only class has the max-md: prefix, and the button has md:hidden, so no new class changes the desktop.
  const src = ["components/Nav.tsx", "components/NavMenuButton.tsx", "components/BandRoles.tsx", "components/BandMenu.tsx", "components/BandUser.tsx"].map(read).join("\n");
  assert.ok(!/(?<![:\w-])(basis-full|flex-col|pb-2|border-l-4)\b/.test(src.replace(/\/\/.*$/gm, "")), "a phone class without max-md:");
});

await check("one list: Nav.tsx has no tab list and no link. The new component has no link. The rules hold the items once", () => {
  const n = read("components/Nav.tsx");
  const code = n.replace(/\/\/.*$/gm, "");
  assert.ok(!/const TABS|tabs\.map\(|<Link/.test(code), "no tab list in Nav.tsx");
  assert.ok(!/<Link|<a /.test(read("components/NavMenuButton.tsx")));
  const rules = read("lib/band-rules.ts");
  assert.match(rules, /\{ href: "\/json", label: "JSON viewer" \}/);
  assert.match(rules, /\{ href: "\/settings\/run", label: "Run settings" \}/);
  assert.equal((rules.match(/export const MONITOR_ITEMS/g) ?? []).length, 1);
  assert.ok(n.includes("bg-band text-band-ink"));
});

await check("the menu closes: a link click, Escape, and a new path (the source holds each rule once)", () => {
  const n = read("components/Nav.tsx");
  assert.ok(n.includes("const open = openPath === path;"), "a new path closes the menu");
  assert.ok(n.includes("onNavigate={() => setOpenPath(null)}"), "a link click closes it (the role buttons call onNavigate)");
  assert.ok(n.includes('e.key !== "Escape"') && n.includes("setOpenPath(null);"), "Escape closes it");
  assert.ok(n.includes("buttonRef.current?.focus()"), "focus returns to the button");
  assert.ok(n.includes("setOpenPath(open ? null : path)"), "a second tap closes it");
  assert.ok(n.includes('document.removeEventListener("keydown", onKey)'), "the listener is removed");
});

// ---------------------------------------------------------------- part 4: colors and words

await check("colors: only the pair band / band-ink (7 to 1 in all 5 themes, VW99), no new color variable, no hex value in the new parts", () => {
  const files = ["components/Nav.tsx", "components/NavMenuButton.tsx"];
  const allowed = new Set(["band", "band-ink", "line", "transparent"]);
  for (const f of files) {
    const s = read(f).replace(/\/\/.*$/gm, "");
    for (const m of s.matchAll(/(?:bg|text|border|outline)-([a-z][a-z0-9-]*)/g)) {
      // Sizes and widths are not colors.
      if (/^(sm|xs|base|lg|b|l|t|r|semibold|none)$/.test(m[1]) || /^(b|l|t|r)-\d/.test(m[1]) || /^(offset-)?\d/.test(m[1])) continue;
      assert.ok(allowed.has(m[1]), `${f}: color class ${m[0]} is not band, band-ink or line`);
    }
    assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(s), `${f}: a hex color`);
  }
  const css = read("app/globals.css");
  assert.equal((css.match(/--band-ink: #[0-9a-f]{6};/g) ?? []).length, 5, "band-ink in 5 themes");
  assert.ok(read("scripts/contrast-dark.mjs").includes('"VW99: header text on the header band", "band-ink", "band", false, true'));
});

await check("no money, no e-mail address and no real article ID in the new parts", () => {
  const all = ["components/Nav.tsx", "components/NavMenuButton.tsx"].map(read).join("\n");
  assert.ok(!/\bUSD\b|\$\{?cost|dollar/i.test(all), "money");
  assert.ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(all), "e-mail");
  assert.ok(!/\b\d{4}-\d{4}-\d{4}\b/.test(all), "article id");
});

done();
