// Unit VW166 (Q-A 5:1.5 "All places", Q-A 5:1.6 "Count in the admin menu"). Source tests and function tests with made-up data. No server, no PocketBase.
// Part A: the waiting line ends "for full access." on every screen. Part B: the admin sees "Readers (N)" in the menu and on the Admin home card.
// The mutation check (tools/aki-main/VW166/mutants.mjs with vw166-mutants.json) changes copies of the source files and shows that this test fails for each change.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, htmlText, installAppHooks } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
const read = (rel) => readFileSync(path.join(app, rel), "utf8");
process.env.VIEWER_CONFIG = path.join(process.env.TMPDIR ?? "/nonexistent", "vw166-missing-config.json");
process.env.VIEWER_RUN_SOURCE = "pocketbase";
process.env.VIEWER_POCKETBASE_URL = "https://pb.example.test";
process.env.VIEWER_MONITOR = "off";
installAppHooks(app);
const jar = new Map();
globalThis.vw166Jar = jar;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier !== "next/headers") return next(specifier, context);
    const src = `export async function cookies() { return { get: (n) => ({ value: globalThis.vw166Jar.get(n) }) }; }
export async function headers() { return new Headers(); }`;
    return { url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true };
  },
});

const NEW = "Your account waits for approval by an admin for full access.";
// The old sentence is built from two pieces, so that this file does not hold it as one text.
const OLD = "Your account waits for approval by an admin" + ".";

const types = await import("../lib/reader-types.ts");
const rules = await import("../lib/waiting-readers-rules.ts");
const waiting = await import("../lib/waiting-readers.ts");
const bandRules = await import("../lib/band-rules.ts");
const { bandData } = await import("../lib/band-info.ts");
const { default: AdminHome } = await import("../components/AdminHome.tsx");
const { BandMenuItems } = await import("../components/BandMenu.tsx");

const { check, done } = checker();
const nativeFetch = globalThis.fetch;

// ---------------------------------------------------------------- Part A: the text

await check("A1: the constant WAITING is the new sentence and ends with 'for full access.'", () => {
  assert.equal(types.WAITING, NEW);
  assert.ok(types.WAITING.endsWith("for full access."));
});

await check("A2: every screen that shows the line uses the constant (read, search, profile, dictionary, ReaderBook)", () => {
  const sites = [
    ["app/read/page.tsx", "@/lib/reader-types"],
    ["app/search/page.tsx", "@/lib/reader-types"],
    ["app/profile/page.tsx", "@/lib/reader-types"],
    ["app/dictionary/page.tsx", "@/lib/reader-types"],
    ["components/ReaderBook.tsx", "@/lib/reader-types"],
  ];
  for (const [file, from] of sites) {
    const text = read(file);
    assert.ok(text.includes("{WAITING}"), `${file}: shows {WAITING}`);
    assert.match(text, new RegExp(`import \\{[^}]*\\bWAITING\\b[^}]*\\} from "${from.replace(/[/]/g, "\\/")}"`), `${file}: imports WAITING from ${from}`);
  }
  assert.match(read("lib/profile-rules.ts"), /import \{ WAITING \} from "\.\/reader-types"/);
});

await check("A3: the 403 text of lib/htv-api.ts is the same sentence as the constant", () => {
  const m = read("lib/htv-api.ts").match(/!g\.user\.approved\) return jsonResponse\(\{ error: "([^"]+)" \}, 403\)/);
  assert.ok(m, "the 403 line for a reader that waits is there");
  assert.equal(m[1], types.WAITING);
});

await check("A4: the 2 checks of scripts/smoke.mjs use the new sentence", () => {
  const lines = read("scripts/smoke.mjs").split("\n").filter((l) => l.includes("text.includes(\"Your account waits for approval"));
  assert.equal(lines.length, 2);
  for (const l of lines) assert.ok(l.includes(`text.includes("${NEW}")`), l.slice(0, 80));
});

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name.startsWith(".")) continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

await check("A5: no source file of the app holds the old sentence without 'for full access'", () => {
  const bad = [];
  for (const file of walk(app)) {
    const text = readFileSync(file, "utf8");
    let at = text.indexOf(OLD);
    while (at !== -1) {
      bad.push(path.relative(app, file));
      at = text.indexOf(OLD, at + 1);
    }
  }
  // README.md and the docs hold the sentence too. aki-main edits them, so this test reads source files only (.ts, .tsx, .mjs).
  assert.deepEqual(bad, []);
});

// ---------------------------------------------------------------- Part B: the label

await check("B1: readersLabel: Readers for 0, null, undefined and bad numbers, Readers (N) for 1 or more", () => {
  for (const v of [0, null, undefined, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "3"]) assert.equal(rules.readersLabel(v), "Readers", String(v));
  assert.equal(rules.readersLabel(1), "Readers (1)");
  assert.equal(rules.readersLabel(2), "Readers (2)");
  assert.equal(rules.readersLabel(12), "Readers (12)");
});

await check("B2: withWaitingCount changes only the item of /admin/readers and keeps the order and the other labels", () => {
  const out = rules.withWaitingCount(bandRules.ADMIN_ITEMS, 3);
  assert.deepEqual(out.map((i) => i.href), bandRules.ADMIN_ITEMS.map((i) => i.href));
  assert.deepEqual(out.map((i) => i.label), ["Readers (3)", "Human versions", "Visual issues", "Links"]);
  assert.deepEqual(rules.withWaitingCount(bandRules.ADMIN_ITEMS, 0).map((i) => i.label), ["Readers", "Human versions", "Visual issues", "Links"]);
  assert.equal(bandRules.ADMIN_ITEMS[0].label, "Readers", "the shared list is not changed");
});

await check("B3: adminMenuGroups shows 'Readers (N)' in the group Admin, and no count for 0, null or no argument", () => {
  const label = (g) => g.find((x) => x.title === "Admin").items.find((i) => i.href === "/admin/readers").label;
  assert.equal(label(bandRules.adminMenuGroups(false, 2)), "Readers (2)");
  assert.equal(label(bandRules.adminMenuGroups(true, 5)), "Readers (5)");
  for (const v of [0, null, undefined]) assert.equal(label(bandRules.adminMenuGroups(false, v)), "Readers");
  assert.equal(label(bandRules.adminMenuGroups(false)), "Readers");
  const html = renderToStaticMarkup(h(BandMenuItems, { groups: bandRules.adminMenuGroups(false, 2), path: "/admin" }));
  assert.ok(htmlText(html).includes("Readers (2)"), htmlText(html));
});

await check("B4: the card of the Admin home shows 'Readers (N)' in its title and keeps its text", () => {
  const html = renderToStaticMarkup(h(AdminHome, { monitor: false, waiting: 2 }));
  const cards = [...html.matchAll(/<a[^>]*data-admin-card[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs)].map((m) => [m[1], htmlText(m[2]).trim()]);
  const readers = cards.find(([href]) => href === "/admin/readers");
  assert.ok(readers, JSON.stringify(cards));
  assert.ok(readers[1].startsWith("Readers (2)"), readers[1]);
  assert.ok(readers[1].includes("The accounts: who can sign in and which role each one has."), readers[1]);
  const none = renderToStaticMarkup(h(AdminHome, { monitor: false }));
  assert.ok(!none.includes("Readers ("), "no count without the prop");
  const zero = renderToStaticMarkup(h(AdminHome, { monitor: false, waiting: 0 }));
  assert.ok(!zero.includes("Readers ("), "no count for 0");
});

await check("B5: the page /admin and the band hand the count on (source)", () => {
  const page = read("app/admin/page.tsx");
  assert.match(page, /waitingReadersOfSession\(s\)/);
  assert.match(page, /<AdminHome monitor=\{monitor\} waiting=\{waiting\} \/>/);
  assert.match(read("components/BandRoles.tsx"), /adminMenuGroups\(monitor, info\.waitingReaders\)/);
  assert.match(read("lib/band-rules.ts"), /waitingReaders\?: number \| null/);
});

// ---------------------------------------------------------------- the count helper with a fake fetch

const calls = [];
function fake(handler) {
  calls.length = 0;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  };
}
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

await check("C1: a real number: totalItems is the count, also 0 and a big number", async () => {
  for (const n of [0, 1, 7, 1234]) {
    fake(() => json({ page: 1, perPage: 1, totalItems: n, items: n ? [{ id: "x" }] : [] }));
    assert.equal(await waiting.waitingReaderCount("tok.en.value"), n);
  }
});

await check("C2: one GET with the token, perPage 1, fields id, and the filter role reader, approved false, disabled false", async () => {
  fake(() => json({ totalItems: 2, items: [] }));
  assert.equal(await waiting.waitingReaderCount("tok.en.value"), 2);
  assert.equal(calls.length, 1, "exactly one call");
  const { url, init } = calls[0];
  const u = new URL(url);
  assert.equal(u.origin, "https://pb.example.test");
  assert.equal(u.pathname, "/api/collections/users/records");
  assert.equal(init.method, "GET");
  assert.equal(new Headers(init.headers).get("authorization"), "tok.en.value");
  assert.equal(u.searchParams.get("perPage"), "1");
  assert.equal(u.searchParams.get("page"), "1");
  assert.equal(u.searchParams.get("fields"), "id");
  assert.equal(u.searchParams.get("skipTotal"), "false");
  const filter = u.searchParams.get("filter");
  assert.equal(filter, 'role="reader" && approved=false && disabled=false');
  for (const part of ["role", "approved", "disabled"]) assert.ok(filter.includes(part), part);
});

await check("C3: a fault gives null: a non-OK answer, no number, a text number, a negative or half number, a thrown error, bad JSON", async () => {
  for (const status of [400, 401, 403, 404, 500, 503]) {
    fake(() => json({ totalItems: 5 }, status));
    assert.equal(await waiting.waitingReaderCount("t"), null, String(status));
  }
  for (const body of [{}, { totalItems: "3" }, { totalItems: -1 }, { totalItems: 1.5 }, { totalItems: null }, { items: [1, 2] }, [], null, "text"]) {
    fake(() => json(body));
    assert.equal(await waiting.waitingReaderCount("t"), null, JSON.stringify(body));
  }
  fake(() => { throw new Error("network down"); });
  assert.equal(await waiting.waitingReaderCount("t"), null);
  fake(() => new Response("not json", { status: 200 }));
  assert.equal(await waiting.waitingReaderCount("t"), null);
});

// ---------------------------------------------------------------- the band reads the count for a real admin only

const accountId = "acc000000000001";
function account(role, view) {
  const claims = Buffer.from(JSON.stringify({ id: accountId, exp: 4_000_000_000 })).toString("base64url");
  jar.clear();
  jar.set("htv_token", `test.${claims}.fake`);
  if (view) jar.set("htv_view_as", view);
  return role;
}
let accountRole = "admin";
let countCalls = 0;
let countAnswer = () => json({ totalItems: 3, items: [] });
function pbForBand() {
  fake((url) => {
    const u = new URL(url);
    if (u.pathname === `/api/collections/users/records/${accountId}`) return json({ id: accountId, name: "Made Up", email: "made.up@example.test", role: accountRole, approved: true, disabled: false });
    if (u.pathname === "/api/collections/users/records") {
      countCalls++;
      return countAnswer();
    }
    throw new Error("Unexpected PocketBase request " + u.pathname);
  });
}

await check("D1: bandData gives an admin the count in band.waitingReaders (one count call)", async () => {
  accountRole = "admin";
  account("admin");
  countCalls = 0;
  countAnswer = () => json({ totalItems: 3, items: [] });
  pbForBand();
  const d = await bandData();
  assert.equal(d.band.role, "admin");
  assert.equal(d.band.waitingReaders, 3);
  assert.equal(countCalls, 1);
});

await check("D2: a fault of the count gives null and the band is still the band of an admin", async () => {
  accountRole = "admin";
  account("admin");
  countAnswer = () => json({ message: "no" }, 500);
  pbForBand();
  const d = await bandData();
  assert.equal(d.band.signedIn, true);
  assert.equal(d.band.role, "admin");
  assert.equal(d.band.waitingReaders, null);
  assert.equal(d.view.admin, true);
});

await check("D3: a translator, a reader and a signed-out person make no count call and get no count", async () => {
  for (const role of ["translator", "reader"]) {
    accountRole = role;
    account(role);
    countCalls = 0;
    pbForBand();
    const d = await bandData();
    assert.equal(d.band.role, role);
    assert.equal(d.band.waitingReaders, undefined, role);
    assert.equal(countCalls, 0, role);
  }
  jar.clear();
  countCalls = 0;
  pbForBand();
  const d = await bandData();
  assert.equal(d.band.signedIn, false);
  assert.equal(countCalls, 0);
});

await check("D4: an admin in a view (View as reader) makes no count call and the band has no count", async () => {
  accountRole = "admin";
  account("admin", "reader");
  countCalls = 0;
  countAnswer = () => json({ totalItems: 9, items: [] });
  pbForBand();
  const d = await bandData();
  assert.equal(d.band.role, "reader");
  assert.equal(d.band.waitingReaders, undefined);
  assert.equal(countCalls, 0);
  assert.equal(bandRules.hasAdminMenu(d.band), false, "the Admin menu is hidden in a view");
});

await check("D5: source: the helper asks the real role before it calls the count, and the band files hold no token", () => {
  const text = read("lib/waiting-readers.ts");
  const at = text.indexOf("waitingReaderCount(s.token)");
  assert.ok(at > 0);
  const before = text.slice(Math.max(0, at - 90), at);
  assert.match(before, /s\.realRole === "admin"/);
  assert.match(read("lib/band-info.ts"), /waitingReadersOfSession\(s\)/);
  for (const f of ["lib/band-info.ts", "app/admin/page.tsx"]) assert.ok(!/token/i.test(read(f).replace(/\/\/.*$/gm, "")), "token in the code of " + f);
});

globalThis.fetch = nativeFetch;
done();
