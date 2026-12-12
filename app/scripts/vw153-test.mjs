// Unit VW153 (Q-A 3:29.6 and 3:29.7). Use made-up records and a separate SQLite database.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, htmlText, installAppHooks, madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
const read = (rel) => readFileSync(path.resolve(app, rel), "utf8");
const { root } = await madeUpRoot("vw153-");
process.env.VIEWER_CONFIG = path.join(root, "missing-config.json");
process.env.VIEWER_RUN_SOURCE = "pocketbase";
process.env.VIEWER_POCKETBASE_URL = "https://pb.example.test";
process.env.VIEWER_MONITOR = "off";
installAppHooks(app);
const jar = new Map();
globalThis.vw153Jar = jar;
registerHooks({ resolve(specifier, context, next) {
  if (specifier !== "next/headers") return next(specifier, context);
  const src = `export async function cookies() { return { get: (n) => ({ value: globalThis.vw153Jar.get(n) }) }; }
export async function headers() { return new Headers(); }`;
  return { url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true };
} });

const issueRoute = await import("../app/api/issues/route.ts");
const adminRoute = await import("../app/api/admin/issues/route.ts");
const pictureRoute = await import("../app/api/admin/issues/[id]/picture/route.ts");
const monitorRoute = await import("../app/api/monitor/issues/route.ts");
const monitorPicture = await import("../app/api/monitor/issues/[id]/picture/route.ts");
const { default: monitorPage } = await import("../app/monitor/issues/page.tsx");
const { default: adminPage } = await import("../app/admin/issues/page.tsx");
const { default: Admin } = await import("../components/AdminIssues.tsx");
const { default: Local } = await import("../components/LocalIssues.tsx");
const { parseLocalIssue } = await import("../lib/visual-issues-local-rules.ts");
const { canReportIssues, listIssues } = await import("../lib/visual-issues.ts");
const { requireReaderOrLink } = await import("../lib/view-link-server.ts");
const { LINK_COOKIE, LINK_KEY_HEADER } = await import("../lib/view-link.ts");
const { VIEW_COOKIE } = await import("../lib/view-as.ts");

const { check, done } = checker();
const nativeFetch = globalThis.fetch;
const stamp = "2026-07-10 07:59:59.123Z";
const pst = "2026-07-09 23:59:59.123 PST";
const address = "/read/made_up?view=one&mode=full";
const links = [
  { id: "link00000000001", key: "A".repeat(43), name: "Made Up Link", off: 0, ends: "" },
  { id: "link00000000002", key: "B".repeat(43), name: "Second Link", off: 0, ends: "" },
  { id: "link00000000003", key: "C".repeat(43), name: "Off Link", off: 1, ends: "" },
  { id: "link00000000004", key: "D".repeat(43), name: "Ended Link", off: 0, ends: "2026-07-09 01:00:00.000Z" },
];
const [first, second, off, ended] = links;
const oldMigration = "../data/scripts/pocketbase/pb_migrations/1793300017_v2_visual_issues.js";
const newMigration = "../data/scripts/pocketbase/pb_migrations/1793300021_v2_issue_links.js";
const migration = read(newMigration);
const db = new DatabaseSync(":memory:");
let now = stamp;
db.function("fixture_now", () => now);
db.exec(`CREATE TABLE view_links(id TEXT PRIMARY KEY, key TEXT, name TEXT, off INTEGER, ends TEXT);
CREATE TABLE visual_issues(id INTEGER PRIMARY KEY, issue_link_id TEXT, link_name TEXT, page_url TEXT, comment TEXT, theme TEXT);`);
for (const l of links) db.prepare("INSERT INTO view_links VALUES (?, ?, ?, ?, ?)").run(l.id, l.key, l.name, l.off, l.ends);

class RecordCollection {
  constructor(opts) {
    Object.assign(this, { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null }, opts);
    this.fields = Object.assign([...(opts.fields ?? [])], { getByName(name) { return this.find((f) => f.name === name); }, add(field) { this.push(field); } });
  }
}
class TextField { constructor(opts) { Object.assign(this, opts); } }
const tables = new Map();
let up, down;
runInNewContext(read(oldMigration), { migrate: (u) => { up = u; }, Collection: RecordCollection });
up({ findCollectionByNameOrId: (name) => { if (name === "users") return { id: "users" }; throw new Error("missing"); }, save: (c) => tables.set(c.name, c) });
const issues = tables.get("visual_issues");
const ruleNames = ["listRule", "viewRule", "updateRule", "deleteRule"];
const oldRules = ruleNames.map((name) => issues[name]);
const oldCreate = issues.createRule;
const oldPictureMax = issues.fields.getByName("picture").maxSize;
const fixture = {
  findCollectionByNameOrId(name) { if (!tables.has(name)) throw new Error("missing"); return tables.get(name); },
  save: (c) => tables.set(c.name, c),
  db: () => ({ newQuery: (sql) => ({ execute: () => db.exec(sql.replaceAll("'now'", "fixture_now()")) }) }),
};
runInNewContext(migration, { migrate: (u, d) => { up = u; down = d; }, Collection: RecordCollection, TextField });
up(fixture);
const sender = () => tables.get("issue_link_sender");
const count = (id) => Number(db.prepare(`${sender().viewQuery.replaceAll("'now'", "fixture_now()")} WHERE l.id = ?`).get(id).sent_today);
const active = (l) => l && !l.off && (!l.ends || Date.parse(l.ends.replace(" ", "T")) > Date.parse(now.replace(" ", "T")));
const reset = () => { jar.clear(); now = stamp; db.exec("DELETE FROM visual_issues; DELETE FROM _v2_issue_link_quota"); sent.length = 0; seen.length = 0; };
const callJson = (v, status = 200) => Response.json(v, { status });
const accountId = "user00000000001";
let accountRole = "reader";
let accountApproved = true; // unit VW167 (Q-A 5:1.7): a reader can be approved or can wait for approval
const account = (role, view, approved = true) => {
  accountRole = role;
  accountApproved = approved;
  const claims = Buffer.from(JSON.stringify({ id: accountId, exp: 4_000_000_000 })).toString("base64url");
  jar.set("htv_token", `test.${claims}.fake`);
  if (view) jar.set(VIEW_COOKIE, view);
};
const sent = [];
const seen = [];
let fakeFailure = false;
let fakeRace = false;
globalThis.fetch = async (url, init) => {
  const u = new URL(url);
  const headers = new Headers(init?.headers);
  const l = links.find((row) => row.key === headers.get(LINK_KEY_HEADER));
  const method = init?.method ?? "GET";
  seen.push(`${method} ${u.pathname}`);
  if (u.pathname.includes("/users/records/")) return callJson({ id: accountId, name: "Made Up Admin", role: accountRole, approved: accountApproved });
  if (u.pathname.includes("/catalog_items/records")) return callJson({ items: active(l) ? [{ id: "book" }] : [] });
  if (u.pathname.endsWith("/issue_link_sender/records")) return callJson({ items: active(l) ? [{ id: l.id, name: l.name, sent_today: count(l.id) }] : [] });
  if (u.pathname.endsWith("/visual_issues/records") && method === "POST") {
    const r = Object.fromEntries(init.body);
    if (fakeFailure) return callJson({ message: first.key }, 400);
    if (l) {
      if (fakeRace) db.prepare("UPDATE _v2_issue_link_quota SET sent=20 WHERE link_id=?").run(l.id);
      try {
        db.prepare("INSERT INTO visual_issues(issue_link_id, link_name, page_url, comment, theme) VALUES(?,?,?,?,?)")
          .run(r.issue_link_id, r.link_name, r.page_url, r.comment, r.theme);
      } catch { return callJson({ message: "Not saved" }, 400); }
    }
    sent.push({ ...r, id: `issue-${sent.length}`, created: stamp, screen_width: Number(r.screen_width), expand: r.user ? { user: { name: "Made Up Admin" } } : {} });
    return callJson({ id: sent.at(-1).id });
  }
  if (u.pathname.endsWith("/visual_issues/records") && headers.has("authorization")) {
    assert.ok(["sender_role", "link_name", "viewed_as"].every((f) => u.searchParams.get("fields").split(",").includes(f)));
    return callJson({ totalItems: sent.length, items: sent });
  }
  throw new Error("Unexpected PocketBase request");
};

const origin = "https://viewer.example.test";
const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" });
function request(fields = {}, headers = { origin, host: "viewer.example.test" }) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ picture: png, comment: "Caption is wrong.", page_url: origin + address + "#top", screen_width: "390", theme: "dark", ...fields })) {
    if (value !== undefined) form.set(key, value);
  }
  return new Request(origin + "/api/issues", { method: "POST", headers, body: form });
}
const rows = () => Number(db.prepare("SELECT COUNT(*) AS n FROM visual_issues").get().n);
const metaOf = (html) => [...html.matchAll(/<p[^>]*data-issue-meta[^>]*>(.*?)<\/p>/gs)].map((m) => htmlText(m[1]).trim());
const card = (row) => renderToStaticMarkup(h(Admin, { issues: [row], total: 1, titles: {} }));

await check("L1: root tool for all reader page kinds and staff, not a signed-in reader", async () => {
  reset();
  jar.set(LINK_COOKIE, first.key);
  for (const slug of ["/read", "/read/made_up", "/search", "/dictionary"]) {
    assert.equal((await requireReaderOrLink(slug)).link, true, slug);
    assert.equal(await canReportIssues(), true, slug);
  }
  const layout = read("app/layout.tsx");
  assert.match(layout, /issueToolFlags\(monitor\)/);
  assert.equal([...layout.matchAll(/<VisualIssueTool/g)].length, 1);
  assert.match(read("lib/visual-issues-local.ts"), /canReportIssues\(\)/);
  jar.delete(LINK_COOKIE);
  for (const role of ["translator", "admin"]) {
    account(role, role === "admin" ? "reader" : undefined);
    assert.equal(await canReportIssues(), true, role);
  }
  // Unit VW167 (Q-A 5:1.7) changed these lines on purpose: an approved reader has the icon, a reader that waits for approval has none, with or without a link.
  account("reader");
  assert.equal(await canReportIssues(), true);
  account("reader", undefined, false);
  assert.equal(await canReportIssues(), false);
  jar.set(LINK_COOKIE, first.key);
  assert.equal(await canReportIssues(), false);
});

await check("L2/L3: cookie chooses sender name and ID, and form cannot choose metadata", async () => {
  reset();
  jar.set(LINK_COOKIE, first.key);
  const response = await issueRoute.POST(request({ issue_link_id: second.id, link_name: second.name, sender_role: "admin", viewed_as: "reader", state: "resolved", user: accountId, resolve_note: "test", created: "test" }));
  assert.equal(response.status, 200);
  assert.equal(rows(), 1);
  const r = sent[0];
  assert.equal(r.issue_link_id, first.id);
  assert.equal(r.link_name, first.name);
  assert.equal(r.sender_role, "link visitor");
  assert.equal(r.state, "open");
  assert.equal(r.page_url, address);
  for (const field of ["viewed_as", "user", "resolve_note", "updated"]) assert.equal(r[field], undefined, field);
  assert.equal(r.created, stamp);
  assert.deepEqual(seen, ["GET /api/collections/issue_link_sender/records", "POST /api/collections/visual_issues/records"]);
});

await check("L3: visitor cannot list, read a picture, resolve or delete", async () => {
  reset();
  jar.set(LINK_COOKIE, first.key);
  await assert.rejects(adminPage(), /redirect \/read/);
  const res = await adminRoute.POST(new Request(origin + "/api/admin/issues", { method: "POST", headers: { origin, host: "viewer.example.test", "content-type": "application/json" }, body: JSON.stringify({ id: "issue0000000001" }) }));
  assert.equal(res.status, 401);
  assert.equal((await pictureRoute.GET(new Request(origin), { params: Promise.resolve({ id: "issue0000000001" }) })).status, 401);
  assert.equal(issueRoute.GET, undefined);
  assert.equal(issueRoute.PATCH, undefined);
  assert.equal(issueRoute.DELETE, undefined);
  assert.equal(adminRoute.DELETE, undefined);
  assert.deepEqual(seen, []);
});

await check("L3 scope: local POST PATCH picture and list give 404 with Monitor off", async () => {
  reset();
  jar.set(LINK_COOKIE, first.key);
  assert.equal((await monitorRoute.POST(request())).status, 404);
  assert.equal((await monitorRoute.PATCH(new Request(origin, { method: "PATCH" }))).status, 404);
  assert.equal((await monitorPicture.GET(new Request(origin), { params: Promise.resolve({ id: "20200101-000000-aaaaaa" }) })).status, 404);
  await assert.rejects(monitorPage(), /notFound/);
  assert.deepEqual(seen, []);
});

await check("L3: link requires same origin and signed-in reader cannot send", async () => {
  reset();
  jar.set(LINK_COOKIE, first.key);
  assert.equal((await issueRoute.POST(request({}, { host: "viewer.example.test" }))).status, 403);
  assert.equal((await issueRoute.POST(request({}, { origin: "https://other.example.test", host: "viewer.example.test" }))).status, 403);
  account("reader", undefined, false); // unit VW167 (Q-A 5:1.7): only a reader that waits for approval is refused
  assert.equal((await issueRoute.POST(request())).status, 403);
  assert.equal(rows(), 0);
});

await check("L3/L4: off, ended, or unknown link cannot send", async () => {
  for (const link of [off, ended, { key: "E".repeat(43) }]) {
    reset();
    jar.set(LINK_COOKIE, link.key);
    assert.equal(await canReportIssues(), false);
    assert.equal((await issueRoute.POST(request())).status, 401);
    assert.equal(rows(), 0);
    assert.equal(seen.some((s) => s.startsWith("POST ")), false);
  }
});

await check("L4: 20th passes, 21st has plain text and stores nothing", async () => {
  reset();
  jar.set(LINK_COOKIE, first.key);
  for (let i = 1; i <= 20; i++) assert.equal((await issueRoute.POST(request())).status, 200, `send ${i}`);
  const denied = await issueRoute.POST(request());
  assert.equal(denied.status, 429);
  assert.deepEqual(await denied.json(), { error: "This link sent 20 issues today. Try again tomorrow (PST)." });
  assert.equal(rows(), 20);
  assert.equal(count(first.id), 20);
  assert.equal(seen.filter((s) => s.startsWith("POST ")).length, 20);
});

await check("L4: link counts are separate and reset at midnight PST in July", async () => {
  reset();
  db.prepare("INSERT INTO _v2_issue_link_quota VALUES (?, '2026-07-09', 20)").run(first.id);
  jar.set(LINK_COOKIE, second.key);
  assert.equal((await issueRoute.POST(request())).status, 200);
  assert.equal(count(second.id), 1);
  jar.set(LINK_COOKIE, first.key);
  assert.equal((await issueRoute.POST(request())).status, 429);
  now = "2026-07-10 08:00:00.000Z";
  assert.equal((await issueRoute.POST(request())).status, 200);
  assert.equal(count(first.id), 1);
  assert.equal(count(second.id), 0);
});

await check("L4: SQLite blocks the last-slot race and a delete does not restore quota", async () => {
  reset();
  jar.set(LINK_COOKIE, first.key);
  db.prepare("INSERT INTO _v2_issue_link_quota VALUES (?, '2026-07-09', 19)").run(first.id);
  fakeRace = true;
  try { assert.equal((await issueRoute.POST(request())).status, 429); } finally { fakeRace = false; }
  assert.equal(rows(), 0);
  assert.equal(count(first.id), 20);
  db.prepare("DELETE FROM visual_issues").run();
  assert.equal(count(first.id), 20);
});

await check("L4: link reports retain the comment and picture limits", async () => {
  reset();
  jar.set(LINK_COOKIE, first.key);
  assert.equal((await issueRoute.POST(request({ comment: "" }))).status, 400);
  assert.equal((await issueRoute.POST(request({ comment: "x".repeat(5001) }))).status, 400);
  assert.equal((await issueRoute.POST(request({ picture: new Blob([new Uint8Array(4000001)]) }))).status, 413);
  const edge = new Uint8Array(4000000);
  edge.set(new Uint8Array(await png.arrayBuffer()));
  assert.equal((await issueRoute.POST(request({ comment: "x".repeat(5000), picture: new Blob([edge]) }))).status, 200);
  assert.equal(rows(), 1);
});

await check("L5: migration is safe twice and soft down keeps data", () => {
  up(fixture);
  for (const [field, max] of Object.entries({ issue_link_id: 15, link_name: 120, sender_role: 20, viewed_as: 20 })) {
    assert.equal(issues.fields.filter((f) => f.name === field).length, 1);
    assert.equal(issues.fields.getByName(field).max, max);
  }
  assert.equal(issues.fields.getByName("picture").maxSize, 4000000);
  const current = rows();
  down(fixture);
  assert.equal(issues.createRule, oldCreate);
  assert.equal(issues.fields.getByName("picture").maxSize, oldPictureMax);
  assert.equal(sender().listRule, null);
  assert.equal(rows(), current);
  up(fixture);
});

await check("L5: rules preserve old access and bind the link create to the active sender", () => {
  assert.deepEqual(ruleNames.map((name) => issues[name]), oldRules);
  assert.ok(issues.createRule.includes(oldCreate));
  assert.ok(issues.createRule.includes('@request.auth.id = ""'));
  for (const f of ["user", "id", "resolve_note", "created", "updated", "viewed_as"]) assert.ok(issues.createRule.includes(`@request.body.${f}:isset = false`), f);
  for (const rule of [issues.createRule, sender().listRule]) {
    assert.match(rule, /view_links:sender\.key \?= @request.headers.x_kendo_view_key/);
    assert.match(rule, /view_links:sender\.off \?= false/);
    assert.match(rule, /view_links:sender\.ends \?> @now/);
  }
  assert.match(issues.createRule, /view_links:sender\.id \?= @request.body.issue_link_id/);
  assert.match(issues.createRule, /view_links:sender\.name \?= @request.body.link_name/);
  assert.match(sender().listRule, /view_links:sender\.id \?= id/);
  assert.doesNotMatch(sender().viewQuery, /\bkey\b/);
  for (const name of ["viewRule", "createRule", "updateRule", "deleteRule"]) assert.equal(sender()[name], null, name);
});

await check("Metadata: live sender role, link name, viewed-as, exact PST and full query in one line", async () => {
  reset();
  jar.set(LINK_COOKIE, first.key);
  assert.equal((await issueRoute.POST(request({ comment: "Viewed as: reader.\nLink comment" }))).status, 200);
  account("admin", "reader");
  assert.equal((await issueRoute.POST(request())).status, 200);
  assert.equal(sent[1].sender_role, "admin");
  assert.equal(sent[1].viewed_as, "reader");
  assert.match(sent[1].comment, /^Viewed as: reader\./);
  const listed = await listIssues("fake");
  const [link, admin] = listed.issues;
  assert.equal(link.linkName, first.name);
  const linkLines = metaOf(card(link));
  const adminLines = metaOf(card(admin));
  assert.equal(linkLines.length, 1);
  assert.match(linkLines[0], /Sent by Link: Made Up Link \(link visitor\)/);
  assert.doesNotMatch(linkLines[0], /Viewed as/);
  assert.equal(adminLines.length, 1);
  assert.match(adminLines[0], /Sent by Made Up Admin \(admin\)\. Viewed as reader\./);
  for (const line of [linkLines[0], adminLines[0]]) {
    assert.ok(line.includes(pst));
    assert.ok(line.includes(address));
  }
});

await check("Metadata: local card matches the live order and preserves legacy records", () => {
  const raw = { sent_by: "Made Up Admin", sent_by_role: "admin", viewed_as: "reader", created_utc: stamp.replace(" ", "T"), created_pst: "2026-07-09 23:59 PST", page_url: address, comment: "Caption is wrong.", screen_width: 390, theme: "dark" };
  const props = (r) => ({ issues: [parseLocalIssue("20260709-235959-aaaaaa", r)], skipped: 0, hidden: 0, titles: {} });
  const local = metaOf(renderToStaticMarkup(h(Local, props(raw))));
  assert.deepEqual(local, metaOf(card({ ...sent[1], userName: raw.sent_by, sentByRole: raw.sent_by_role, viewedAs: raw.viewed_as, pageUrl: address, screenWidth: 390 })));
  assert.equal(local.length, 1);
  assert.ok(local[0].includes(pst));
  const oldLocal = metaOf(renderToStaticMarkup(h(Local, props({ created_pst: raw.created_pst }))));
  assert.ok(oldLocal[0].includes(raw.created_pst));
  const oldLive = metaOf(card({ id: "old", comment: "Viewed as: reader.\nOld report", created: stamp, pageUrl: "/read", userName: "Reader Name", state: "open", screenWidth: 0 }));
  assert.match(oldLive[0], /Sent by Reader Name\. Viewed as reader\./);
});

await check("Metadata and static: key is absent from stored text, markup, errors and logs", async () => {
  reset();
  jar.set(LINK_COOKIE, first.key);
  const encoded = "%41" + first.key.slice(1);
  for (const fields of [{ page_url: `/read?name=${encoded}` }, { comment: first.key }]) {
    const answer = await issueRoute.POST(request(fields));
    assert.equal(answer.status, 400);
    assert.equal((await answer.text()).includes(first.key), false);
  }
  assert.equal(rows(), 0);
  fakeFailure = true;
  try {
    const answer = await issueRoute.POST(request());
    assert.equal((await answer.text()).includes(first.key), false);
  } finally { fakeFailure = false; }
  assert.equal((await issueRoute.POST(request())).status, 200);
  const row = (await listIssues("fake")).issues[0];
  assert.equal(JSON.stringify(sent[0]).includes(first.key) || card(row).includes(first.key), false);
  for (const file of ["lib/visual-issue-link.ts", "lib/visual-issues.ts"]) {
    assert.match(read(file), /^import "server-only";/);
    assert.doesNotMatch(read(file), /\bconsole\.|\blogger\./);
  }
  for (const file of ["app/layout.tsx", "components/IssueMeta.tsx", "components/VisualIssueTool.tsx", "components/VisualIssueEditor.tsx"]) {
    assert.doesNotMatch(read(file), /LINK_KEY_HEADER|linkKeyOfCookie|X-Kendo-View-Key/);
  }
});

// Run this part only when the caller names the binary and approves fixture port 8093.
const binary = process.env.VW153_POCKETBASE;
if (binary) await check("L3/L4/L5: PocketBase applies the migration and enforces sender and quota rules", async () => {
  const data = path.join(root, "pb_data");
  const hooks = path.join(root, "empty_hooks");
  mkdirSync(hooks);
  const flags = [`--dir=${data}`, `--hooksDir=${hooks}`, `--migrationsDir=${path.dirname(path.resolve(app, newMigration))}`];
  const cmd = (...args) => execFileSync(binary, [...args, ...flags], { encoding: "utf8", timeout: 10000, stdio: "pipe", input: args[1] === "down" ? "y\n" : "" });
  assert.match(cmd("migrate", "up"), /Applied 1793300021_v2_issue_links\.js/);
  const db = new DatabaseSync(path.join(data, "data.db"));
  const put = db.prepare("INSERT INTO view_links(id, key, name, off, ends) VALUES(?, ?, ?, ?, ?)");
  for (const l of links) put.run(l.id, l.key, l.name, l.off, l.ends);
  const base = "http://127.0.0.1:8093";
  const server = spawn(binary, ["serve", ...flags, "--automigrate=false", "--http=127.0.0.1:8093"], { stdio: ["ignore", "pipe", "pipe"] });
  const exited = once(server, "close");
  let startup = "";
  server.stdout.on("data", (chunk) => { if (startup.length < 2000) startup += chunk; });
  server.stderr.on("data", (chunk) => { if (startup.length < 2000) startup += chunk; });
  try {
    for (let i = 0; i < 40; i++) {
      if (server.exitCode !== null || startup.includes("Server started")) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(startup.includes("Server started") && server.exitCode === null, "Fixture port did not open: " + startup.split("\n")[0]);
    const record = (collection, link, init = {}, tail = "") => nativeFetch(`${base}/api/collections/${collection}/records${tail}`, {
      ...init, headers: { [LINK_KEY_HEADER]: link.key }, signal: AbortSignal.timeout(5000),
    });
    const send = async (link, data = {}) => {
      const form = new FormData();
      const picture = new Blob([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/VxkAAAAASUVORK5CYII=", "base64")], { type: "image/png" });
      for (const [k, v] of Object.entries({ comment: "Made up.", page_url: address, screen_width: "390", theme: "dark", state: "open", issue_link_id: link.id, link_name: link.name, sender_role: "link visitor", ...data })) form.set(k, v);
      form.set("picture", picture, "issue.png");
      return record("visual_issues", link, { method: "POST", body: form }, "?fields=id");
    };
    const items = async (collection, link) => {
      const response = await record(collection, link);
      assert.equal(response.status, 200);
      return (await response.json()).items;
    };
    const denied = async (resp) => assert.equal((await resp).ok, false);
    const senderRows = await items("issue_link_sender", first);
    assert.equal(senderRows.length, 1);
    assert.equal(senderRows[0].id, first.id);
    assert.equal(senderRows[0].name, first.name);
    assert.equal(JSON.stringify(senderRows).includes(first.key), false);
    assert.equal((await items("issue_link_sender", off)).length, 0);
    assert.equal((await items("issue_link_sender", ended)).length, 0);
    for (const fields of [{ issue_link_id: second.id, link_name: second.name }, { user: accountId }, { state: "resolved" }, { resolve_note: "x" }, { created: stamp }, { viewed_as: "reader" }]) await denied(send(first, fields));
    const saved = await send(first);
    assert.equal(saved.status, 200);
    const { id } = await saved.json();
    assert.deepEqual(await items("visual_issues", first), []);
    for (const method of ["GET", "PATCH", "DELETE"]) await denied(record("visual_issues", first, { method }, `/${id}`));
    db.prepare("UPDATE _v2_issue_link_quota SET sent=19 WHERE link_id=?").run(first.id);
    const results = await Promise.all([send(first), send(first)]);
    assert.equal(results.filter((r) => r.ok).length, 1);
    await denied(send(first));
    assert.equal((await send(second)).status, 200);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM visual_issues").get().n, 3);
  } finally {
    server.kill();
    await exited;
    db.close();
  }
  assert.match(cmd("migrate", "down", "1"), /Reverted 1793300021_v2_issue_links\.js/);
  assert.match(cmd("migrate", "up"), /Applied 1793300021_v2_issue_links\.js/);
  const reopened = new DatabaseSync(path.join(data, "data.db"), { readOnly: true });
  try { assert.equal(reopened.prepare("SELECT COUNT(*) AS n FROM visual_issues").get().n, 3); } finally { reopened.close(); }
});

db.close();
done();
