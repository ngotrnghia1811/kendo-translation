// Unit VW144 step a (plan item P73; owner visual issue c5gnturf5v60pbu of 2026-12-03 11:07 PST; Q-A 3:191.5 rows S1 to S6, Q-A 3:192.2 "Both", Q-A 3:192.3 rows R1 to R4):
// server-free tests of the new top band: the rules (lib/band-rules.ts), the markup of the band (components/Nav.tsx, BandRoles, BandUser, BandMenu), the page /admin
// (components/AdminHome.tsx, app/admin/page.tsx), and the two bars that lost their links (components/HtvBar.tsx, components/ReaderBar.tsx).
// Which pop-up opens where is CSS and the hook of unit VW142. The browser check measures it. This test checks the rules and the markup. Made-up data only: no real e-mail address.
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw144a-test.mjs. It prints "<n> passed, <m> failed" and exits 1 on a failure.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire, registerHooks } from "node:module";
import { checker, htmlText, installAppHooks } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app);
const nav = `const a = () => globalThis.__vw144 ?? "/";
export const useRouter = () => ({ push() {}, refresh() {} });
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
const at = (p) => (globalThis.__vw144 = p);

const require = createRequire(path.join(app, "package.json"));
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const h = (C, props, ...kids) => renderToStaticMarkup(React.createElement(C, props, ...kids));
const read = (rel) => readFileSync(path.join(app, rel), "utf8");
const { check, done } = checker();

const R = await import("../lib/band-rules.ts");
const Nav = (await import("../components/Nav.tsx")).default;
const { ViewAsProvider } = await import("../components/ViewAsProvider.tsx");
const { BandMenuItems, bandButtonClass } = await import("../components/BandMenu.tsx");
const AdminHome = (await import("../components/AdminHome.tsx")).default;
const HtvBar = (await import("../components/HtvBar.tsx")).default;
const ReaderBar = (await import("../components/ReaderBar.tsx")).default;

const person = (role, extra = {}) => ({ signedIn: true, role, name: "Made Up", email: "made.up@example.test", approved: true, link: false, ...extra });
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const render = (p, info, monitor = true, ctx = { admin: false, view: null, monitor }) => (at(p), h(ViewAsProvider, ctx, React.createElement(Nav, { monitor, theme: "light", info })));
const roleOrder = (html) => [...html.matchAll(/data-role-button="(\w+)"|data-band-menu-button="admin"/g)].map((m) => m[1] ?? "admin");

// ---------------------------------------------------------------- part 1: the rules

await check("role buttons: reader Reader, translator Reader and Translator, admin all 3 in this order, signed out none, a view-only visitor Reader only (rows S2, S4)", () => {
  const keys = (i) => R.roleButtonsFor(i).map((b) => b.key);
  assert.deepEqual(keys(person("reader")), ["reader"]);
  assert.deepEqual(keys(person("translator")), ["reader", "translator"]);
  assert.deepEqual(keys(person("admin")), ["reader", "translator", "admin"]);
  assert.deepEqual(keys(R.BAND_SIGNED_OUT), []);
  assert.deepEqual(keys({ signedIn: false, role: null, link: true }), ["reader"]);
  assert.deepEqual(R.roleButtonsFor(person("admin")).map((b) => b.href), ["/read", "/translate", "/admin"]);
  assert.deepEqual(R.roleButtonsFor(person("admin")).map((b) => b.label), ["Reader", "Translator", "Admin"]);
});

await check("the role buttons are copies: a change of the result does not change the table", () => {
  const a = R.roleButtonsFor(person("translator"));
  a[0].label = "X";
  assert.equal(R.roleButtonsFor(person("translator"))[0].label, "Reader");
  assert.equal(R.ROLE_BUTTONS[0].label, "Reader");
});

await check("Admin menu: first line Admin home to /admin, group Admin with the 4 old pages, group Monitor only with the switch on (Q-A 3:192.2 Both, row R3)", () => {
  const off = R.adminMenuGroups(false);
  assert.deepEqual(off.map((g) => g.title), [null, "Admin"]);
  assert.deepEqual(off[0].items, [{ href: "/admin", label: "Admin home" }]);
  assert.deepEqual(off[1].items.map((i) => i.href), ["/admin/readers", "/admin/versions", "/admin/issues", "/admin/links"]);
  assert.deepEqual(off[1].items.map((i) => i.label), ["Readers", "Human versions", "Visual issues", "Links"]);
  const on = R.adminMenuGroups(true);
  assert.deepEqual(on.map((g) => g.title), [null, "Admin", "Monitor (this Mac only)"]);
  assert.deepEqual(on[2].items.map((i) => i.href), ["/", "/runs", "/books", "/settings/run", "/json", "/monitor/issues", "/admin/books", "/admin/blog"]);
  assert.deepEqual(on[2].items.map((i) => i.label), ["Monitor dashboard", "Lists", "Books", "Run settings", "JSON viewer", "Issues", "Books for readers", "Blog preview"]);
});

await check("the 6 Monitor items are the 6 old tabs of Nav.tsx at 61b6200, and Human translation is no Monitor item (row R3)", () => {
  assert.equal(R.MONITOR_ITEMS.length, 6);
  assert.ok(!R.MONITOR_ITEMS.some((i) => i.href === "/translate"));
  assert.ok(!R.MONITOR_ITEMS.some((i) => /human/i.test(i.label)));
});

await check("Monitor button: only with the switch on and no Admin button (guard row)", () => {
  assert.equal(R.hasMonitorMenu(R.BAND_SIGNED_OUT, true), true);
  assert.equal(R.hasMonitorMenu(person("reader"), true), true);
  assert.equal(R.hasMonitorMenu(person("translator"), true), true);
  assert.equal(R.hasMonitorMenu(person("admin"), true), false, "the admin has the Monitor group in the Admin menu");
  assert.equal(R.hasMonitorMenu(R.BAND_SIGNED_OUT, false), false, "the public site has no Monitor");
  assert.equal(R.hasMonitorMenu(person("admin", { role: "reader" }), true), true, "an admin in a view as reader acts as a reader");
  assert.equal(R.hasAdminMenu(person("admin")), true);
  assert.equal(R.hasAdminMenu(person("translator")), false);
  assert.deepEqual(R.monitorMenuGroups()[0].items.map((i) => i.href), ["/", "/runs", "/books", "/settings/run", "/json", "/monitor/issues"]);
});

await check("open page: Reader, Translator, Admin by the path. Monitor pages belong to Admin on this Mac only. Sign-in pages have none (row S4)", () => {
  const a = (p, m = true) => R.activeRole(p, m);
  assert.equal(a("/read"), "reader");
  assert.equal(a("/read/ki_breath_full_clean"), "reader");
  assert.equal(a("/search"), "reader");
  assert.equal(a("/dictionary"), "reader");
  assert.equal(a("/profile"), "reader");
  assert.equal(a("/translate"), "translator");
  assert.equal(a("/translate/hayashi_full"), "translator");
  assert.equal(a("/admin"), "admin");
  assert.equal(a("/admin/readers"), "admin");
  assert.equal(a("/"), "admin");
  assert.equal(a("/runs"), "admin");
  assert.equal(a("/settings/run"), "admin");
  assert.equal(a("/monitor/issues"), "admin");
  assert.equal(a("/monitor/hayashi_full"), "admin");
  assert.equal(a("/", false), null, "with the switch off the home page is no Admin page");
  assert.equal(a("/runs", false), null);
  assert.equal(a("/sign-in"), null);
  assert.equal(a("/sign-up"), null);
  assert.equal(a("/translate/sign-in"), null, "the sign-in page of /translate is no Translator page");
  assert.equal(R.isSignInPath("/translate/sign-in"), true);
  assert.equal(R.isSignInPath("/translate"), false);
});

await check("name button text: the part of the e-mail before the @ sign, else the name, else Account (row R2)", () => {
  assert.equal(R.nameLabel({ name: "Made Up", email: "made.up@example.test" }), "made.up");
  assert.equal(R.nameLabel({ name: "Made Up", email: "" }), "Made Up");
  assert.equal(R.nameLabel({ name: "", email: "" }), "Account");
  assert.equal(R.nameLabel({ name: "N", email: "@odd.test" }), "@odd.test", "an address that starts with @ is kept whole");
  assert.equal(R.nameLabel({ name: "N", email: "plain" }), "plain");
});

await check("profile line: the full address and the role, a reader that waits says so; sign out goes to the sign-in page of the view that the person leaves", () => {
  assert.equal(R.profileLine({ role: "admin", email: "a@example.test", approved: true }), "a@example.test (admin)");
  assert.equal(R.profileLine({ role: "reader", email: "a@example.test", approved: false }), "a@example.test (reader, waits for approval)");
  assert.equal(R.profileLine({ role: "reader", email: "a@example.test", approved: true }), "a@example.test (reader)");
  assert.equal(R.signOutTarget("/translate/hayashi_full"), "/translate/sign-in");
  assert.equal(R.signOutTarget("/read"), "/sign-in");
  assert.equal(R.signOutTarget("/admin"), "/sign-in");
});

// ---------------------------------------------------------------- part 2: the markup of the band

await check("signed out, switch off (the public site): no role button, no name button, no page name, still the band and the theme switch", () => {
  const html = render("/read", R.BAND_SIGNED_OUT, false);
  assert.ok(html.includes("data-top-band"));
  assert.deepEqual(roleOrder(html), []);
  assert.ok(!html.includes("data-band-menu-button"), "no menu button");
  assert.ok(!/data-user/.test(html));
  const t = htmlText(html);
  for (const w of ["human-translation-view", "agent-translation-monitor", "Kendo books", "Signed in as", "Sign out", "Human translation"]) assert.ok(!t.includes(w), "no " + w);
});

await check("reader: one button Reader, open on /read, filled and with aria-current page", () => {
  const html = render("/read", person("reader"), false);
  assert.deepEqual(roleOrder(html), ["reader"]);
  const a = attrs(html.match(/<a[^>]*data-role-button="reader"[^>]*>/)[0]);
  assert.equal(a.href, "/read");
  assert.equal(a["aria-current"], "page");
  assert.match(a.class, /bg-band-ink/);
  assert.match(a.class, /font-semibold/);
});

await check("translator: Reader then Translator, Translator open on /translate/<book>", () => {
  const html = render("/translate/hayashi_full", person("translator"), false);
  assert.deepEqual(roleOrder(html), ["reader", "translator"]);
  const t = attrs(html.match(/<a[^>]*data-role-button="translator"[^>]*>/)[0]);
  assert.equal(t.href, "/translate");
  assert.equal(t["aria-current"], "page");
  const r = attrs(html.match(/<a[^>]*data-role-button="reader"[^>]*>/)[0]);
  assert.equal(r["aria-current"], undefined);
  assert.ok(!/bg-band-ink/.test(r.class), "a closed role button is not filled");
});

await check("admin: Reader, Translator, Admin in this order. Admin is a menu button (closed, aria-haspopup menu, aria-expanded false) and open on /admin/readers", () => {
  const html = render("/admin/readers", person("admin"), false, { admin: true, view: null, monitor: false });
  assert.deepEqual(roleOrder(html), ["reader", "translator", "admin"]);
  const b = attrs(html.match(/<button[^>]*data-band-menu-button="admin"[^>]*>/)[0]);
  assert.equal(b["aria-haspopup"], "menu");
  assert.equal(b["aria-expanded"], "false");
  assert.equal(b["aria-current"], "page");
  assert.ok(!html.includes('role="menu"'), "a closed menu draws no panel");
  assert.match(html, /data-band-menu-button="admin"[^>]*><span>Admin<\/span>/, "the word Admin is the text of the button");
});

await check("admin on this Mac: no second Monitor button (the Monitor group is in the Admin menu). A reader on this Mac: Monitor button", () => {
  const admin = render("/", person("admin"), true, { admin: true, view: null, monitor: true });
  assert.ok(!admin.includes('data-band-menu-button="monitor"'));
  assert.equal(attrs(admin.match(/<button[^>]*data-band-menu-button="admin"[^>]*>/)[0])["aria-current"], "page", "/ is a Monitor page: Admin is open");
  const reader = render("/read", person("reader"), true);
  assert.ok(reader.includes('data-band-menu-button="monitor"'));
  const out = render("/read", R.BAND_SIGNED_OUT, true);
  assert.ok(out.includes('data-band-menu-button="monitor"'), "a signed-out visitor of this Mac keeps a way to the Monitor pages");
});

await check("name button: the part before @, a menu button with aria-haspopup, no Signed in as text, no red Sign out button in the band", () => {
  const html = render("/read", person("translator"), false);
  const b = html.match(/<button[^>]*data-band-menu-button="user"[^>]*>/)[0];
  assert.equal(attrs(b)["aria-haspopup"], "menu");
  const label = htmlText(html.slice(html.indexOf(b), html.indexOf("</button>", html.indexOf(b)))).trim();
  assert.equal(label, "made.up");
  const t = htmlText(html);
  assert.ok(!t.includes("Signed in as"));
  assert.ok(!t.includes("made.up@example.test"), "the full address shows only inside the open menu");
  assert.ok(!html.includes("data-sign-out"), "Sign out is inside the closed menu");
});

await check("no name button on the sign-in pages, for a view-only visitor, or for a signed-out person", () => {
  assert.ok(!render("/sign-in", person("reader"), false).includes("data-band-menu-button=\"user\""));
  assert.ok(!render("/translate/sign-in", person("translator"), false).includes("data-band-menu-button=\"user\""));
  assert.ok(!render("/read", person("reader", { link: true }), false).includes("data-band-menu-button=\"user\""));
  assert.ok(!render("/read", R.BAND_SIGNED_OUT, false).includes("data-band-menu-button=\"user\""));
  assert.deepEqual(roleOrder(render("/sign-in", person("admin"), false)), [], "the sign-in page has no role button");
});

await check("view-only visitor: Reader button only", () => {
  const html = render("/read", { ...R.BAND_SIGNED_OUT, link: true }, false);
  assert.deepEqual(roleOrder(html), ["reader"]);
});

await check("View as: shows for an admin (context admin true) and not for others (row R4)", () => {
  assert.ok(render("/read", person("admin"), false, { admin: true, view: null, monitor: false }).includes("data-view-as"));
  assert.ok(!render("/read", person("translator"), false, { admin: false, view: null, monitor: false }).includes("data-view-as"));
  const view = render("/read", person("reader"), false, { admin: true, view: "reader", monitor: false });
  assert.ok(view.includes("data-view-as"), "an admin in a view keeps the select to go back");
  assert.deepEqual(roleOrder(view), ["reader"], "in the view as reader the band shows the Reader button only");
});

await check("step b replaces the theme buttons in the band with Settings", () => {
  const html = render("/read", person("reader"), false);
  assert.ok(html.includes("data-band-settings-open") && !html.includes("data-theme-switch"));
});

await check("the band keeps the phone form of unit VW100: the Menu button and the menu id hold the role buttons", () => {
  const html = render("/read", person("admin"), false, { admin: true, view: null, monitor: false });
  assert.ok(html.includes('data-menu-button'));
  const menu = html.slice(html.indexOf('id="top-menu"'));
  assert.ok(menu.includes('data-band-roles') && menu.includes('data-role-button="reader"'));
  assert.ok(menu.includes('data-band-right'));
});

// ---------------------------------------------------------------- part 3: the open menu, the page /admin, the two bars

await check("the entries of a menu: links with role menuitem, the current page has aria-current page and bold text", () => {
  const html = h(BandMenuItems, { groups: R.adminMenuGroups(true), path: "/admin/versions" });
  const items = [...html.matchAll(/<a\s([^>]*)>(.*?)<\/a>/g)].map((m) => ({ ...attrs(m[1]), text: htmlText(m[2]).trim() }));
  assert.equal(items.length, 13);
  assert.ok(items.every((i) => i.role === "menuitem"));
  assert.equal(items[0].text, "Admin home");
  assert.equal(items[0].href, "/admin");
  const cur = items.filter((i) => i["aria-current"] === "page");
  assert.deepEqual(cur.map((i) => i.text), ["Human versions"]);
  assert.match(cur[0].class, /font-semibold/);
  assert.ok(html.includes('aria-label="Monitor (this Mac only)"'));
  assert.ok(htmlText(html).includes("Monitor (this Mac only)"));
});

await check("on /admin only Admin home is the current page, on / only Monitor dashboard (the home page is not a prefix of every path)", () => {
  const cur = (p) => [...h(BandMenuItems, { groups: R.adminMenuGroups(true), path: p }).matchAll(/<a\s([^>]*aria-current="page"[^>]*)>(.*?)<\/a>/g)].map((m) => htmlText(m[2]).trim());
  assert.deepEqual(cur("/admin"), ["Admin home"]);
  assert.deepEqual(cur("/"), ["Monitor dashboard"]);
  assert.deepEqual(cur("/settings/run"), ["Run settings"]);
  assert.deepEqual(cur("/read"), []);
  // The open-tab rule of Nav.tsx at 61b6200 (units VW100 and VW121) for the 6 Monitor lines.
  assert.deepEqual(cur("/monitor/hayashi_full"), ["Monitor dashboard"]);
  assert.deepEqual(cur("/monitor/phase-2"), ["Monitor dashboard"]);
  assert.deepEqual(cur("/monitor/issues"), ["Issues"], "the Monitor dashboard line is not open on /monitor/issues");
  assert.deepEqual(cur("/runs/20000101T000000Z"), ["Lists"]);
  assert.deepEqual(cur("/page/made-up-book/p001"), ["Books"]);
  assert.deepEqual(cur("/books"), ["Books"]);
  assert.deepEqual(cur("/json/made-up"), ["JSON viewer"]);
  assert.deepEqual(cur("/admin/readers"), ["Readers"]);
  assert.deepEqual(cur("/admin/books"), ["Books for readers"]);
  assert.deepEqual(cur("/admin/links"), ["Links"]);
});

await check("page /admin: a card per admin page, and the Monitor cards only on this Mac", () => {
  const cards = (html) => [...html.matchAll(/<a\s([^>]*data-admin-card[^>]*)>/g)].map((m) => attrs(m[1]).href);
  assert.deepEqual(cards(h(AdminHome, { monitor: false })), ["/admin/readers", "/admin/versions", "/admin/issues", "/admin/links"]);
  const on = h(AdminHome, { monitor: true });
  assert.equal(cards(on).length, 12);
  assert.ok(htmlText(on).includes("Monitor (this Mac only)"));
  assert.ok(!htmlText(h(AdminHome, { monitor: false })).includes("Monitor"));
  assert.ok(htmlText(on).includes("<") === false);
});

await check("every admin card has a text and a title that the menu has", () => {
  for (const i of R.ADMIN_ITEMS) assert.ok((R.ADMIN_CARD_TEXT[i.href] ?? "").length > 10, i.href);
  const html = htmlText(h(AdminHome, { monitor: true }));
  for (const i of [...R.ADMIN_ITEMS, ...R.LOCAL_ADMIN_ITEMS]) assert.ok(html.includes(i.label), i.label);
});

await check("app/admin/page.tsx: only the admin role (requireAdmin with /admin), force-dynamic, the Monitor flag from monitorEnabled", () => {
  const src = read("app/admin/page.tsx");
  assert.match(src, /requireAdmin\("\/admin"\)/);
  assert.match(src, /dynamic = "force-dynamic"/);
  assert.match(src, /monitorEnabled\(\)/);
});

await check("the second bar of the human-translation-view: nothing without backHref, only the link All books with it, none of the old links or buttons (row S3)", () => {
  assert.equal(h(HtvBar, { name: "A", email: "a@example.test", role: "admin" }), "");
  const html = h(HtvBar, { name: "A", email: "a@example.test", role: "admin", backHref: "/translate" });
  assert.equal(htmlText(html).trim(), "All books");
  assert.match(html, /href="\/translate"/);
  for (const w of ["Read", "Readers", "Human versions", "Visual issues", "Links", "Signed in as", "Sign out", "View as"]) assert.ok(!htmlText(html).includes(w), w);
});

await check("the Reader bar keeps All books, Book page, Search and Dictionary, and loses the role links, the name, Sign out and View as", () => {
  const html = h(ReaderBar, { name: "A", email: "a@example.test", role: "admin", approved: true, backHref: "/read/made_up_book" });
  const t = htmlText(html);
  for (const w of ["All books", "Book page", "Search", "Dictionary"]) assert.ok(t.includes(w), w);
  for (const w of ["Human translation", "Readers", "Human versions", "Visual issues", "Links", "Sign out", "View as", "a@example.test", "(admin)"]) assert.ok(!t.includes(w), w);
  assert.ok(!html.includes("data-profile-link") && !html.includes("data-admin-link"));
});

await check("the Reader bar marks the open page (Search, Dictionary, profile) and keeps the text View-only link for a link visitor", () => {
  assert.match(h(ReaderBar, { onSearch: true }), /aria-current="page"[^>]*data-search-link/);
  assert.match(h(ReaderBar, { onDictionary: true }), /aria-current="page"[^>]*data-dictionary-link/);
  const v = h(ReaderBar, { linkVisitor: true });
  assert.ok(htmlText(v).includes("View-only link"));
  assert.ok(v.includes("data-link-visitor"));
  assert.ok(!htmlText(h(ReaderBar, {})).includes("View-only link"));
  assert.match(h(ReaderBar, { onProfile: true }), /<a class="inline-flex [^"]*border-line[^"]*md:min-h-0" href="\/read">All books<\/a>/, "on the profile page All books is a link");
  assert.match(h(ReaderBar, {}), /<a class="inline-flex [^"]*bg-tab-on font-semibold text-tab-on-ink" href="\/read">All books<\/a>/, "on the books page All books is the current page");
});

await check("band button classes: the open one is filled and bold, a closed one has a border and the focus ring; both have a 44 px phone hit area", () => {
  assert.match(bandButtonClass(true), /bg-band-ink/);
  assert.match(bandButtonClass(true), /font-semibold/);
  assert.ok(!/bg-band-ink/.test(bandButtonClass(false)));
  assert.match(bandButtonClass(false), /border-band-ink/);
  for (const a of [true, false]) {
    assert.match(bandButtonClass(a), /focus-visible:outline-2/);
    assert.match(bandButtonClass(a), /max-md:min-h-11/);
  }
});

await check("source rules: no page name and no tab list in Nav.tsx, the layout reads the session once through bandData, and every file starts with the unit note", () => {
  const navSrc = read("components/Nav.tsx");
  assert.ok(!/const TABS|human-translation-view|agent-translation-monitor/.test(navSrc.replace(/\/\/.*$/gm, "")), "the code of Nav.tsx has no tab list and no page name");
  const layout = read("app/layout.tsx");
  assert.match(layout, /bandData\(\)/);
  assert.match(layout, /<Nav monitor=\{monitor\} theme=\{theme\} info=\{bandInfo\} \/>/);
  assert.ok(!/viewInfo\(\)/.test(layout), "one session read");
  for (const f of ["lib/band-rules.ts", "lib/band-info.ts", "components/BandMenu.tsx", "components/BandRoles.tsx", "components/BandUser.tsx", "components/AdminHome.tsx", "app/admin/page.tsx"]) {
    assert.match(read(f), /Unit VW144 step a/, f);
  }
  assert.match(read("lib/band-info.ts"), /^import "server-only";/);
});

await check("no e-mail address and no token in the files of the unit", () => {
  for (const f of ["lib/band-rules.ts", "lib/band-info.ts", "components/BandMenu.tsx", "components/BandRoles.tsx", "components/BandUser.tsx", "components/AdminHome.tsx", "components/Nav.tsx", "app/admin/page.tsx"]) {
    const s = read(f);
    assert.ok(!/[A-Za-z0-9._-]+@(?!example\.test)[A-Za-z0-9.-]+\.[a-z]{2,}/.test(s), "e-mail in " + f);
    assert.ok(!/token/i.test(s.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")), "token in the code of " + f);
  }
});

done();
