// VW167 (plan item P79, Q-A 5:1.7, Q-A 3:99.5 row 1): server-free tests of "the visual issue icon for an approved reader".
// Owner ask of 2026-12-11 (batch 67): the icon is for an approved reader, a translator, an admin, and a view-only link visitor. A reader that waits for approval gets none.
//   part 1  canReportIssue(role, approved): the table
//   part 2  the migration 1793300022: a fake PocketBase object runs up and down (the old rule is the rule of 1793300021)
//   part 3  the routes with a fake PocketBase (a local http server on 127.0.0.1) and a fake cookie: canReportIssues and POST /api/issues for each kind of person
//   part 4  the sources: the three places that pass the flag
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw167-test.mjs. The last line is "<n> passed, <m> failed". Made-up data only. No real PocketBase, no network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import vm from "node:vm";
import { registerHooks } from "node:module";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
if (!process.env.TMPDIR) throw new Error("Set TMPDIR to a folder of the unit.");
installAppHooks(app, "/read");
// A fake of next/headers: the cookie "htv_token" comes from globalThis.__vw167Cookie.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/headers") {
      const src = `export async function cookies(){ return { get(n){ const v = globalThis.__vw167Cookie; return n === "htv_token" && v ? { name: n, value: v } : undefined; } }; } export async function headers(){ return new Headers(); }`;
      return { url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { check, done } = checker();
const read = (rel) => readFileSync(path.join(app, rel), "utf8");
const R = await import("../lib/visual-issue-rules.ts");

// ---------------------------------------------------------------- part 1: the rule

await check("canReportIssue: translator and admin yes, a reader only when approved is true, everything else no", () => {
  assert.equal(R.canReportIssue("translator"), true);
  assert.equal(R.canReportIssue("admin"), true);
  assert.equal(R.canReportIssue("translator", false), true);
  assert.equal(R.canReportIssue("admin", false), true);
  assert.equal(R.canReportIssue("reader", true), true, "an approved reader");
  assert.equal(R.canReportIssue("reader", false), false, "a reader that waits for approval");
  assert.equal(R.canReportIssue("reader"), false, "a reader with no flag");
  assert.equal(R.canReportIssue("reader", undefined), false);
  for (const v of [null, undefined, "qa", "", "Admin", "READER"]) {
    assert.equal(R.canReportIssue(v, true), false, String(v) + " with approved true");
    assert.equal(R.canReportIssue(v), false, String(v));
  }
  for (const flag of ["true", 1, "yes", {}]) assert.equal(R.canReportIssue("reader", flag), false, "a flag that is not the boolean true: " + String(flag));
});

// ---------------------------------------------------------------- part 2: the migration

const migrationsDir = path.join(app, "..", "data", "scripts", "pocketbase", "pb_migrations");
function loadMigration(file, expose) {
  const src = readFileSync(path.join(migrationsDir, file), "utf8");
  const sandbox = {
    migrate(up, down) {
      sandbox.up = up;
      sandbox.down = down;
    },
    console: { log() {} },
  };
  // The constants of the file are read in the same script, so that the test never copies the rule text.
  vm.runInNewContext(src + `\n__out = { ${expose} };`, sandbox);
  return sandbox;
}
const m21 = loadMigration("1793300021_v2_issue_links.js", "CREATE_RULE, STAFF_CREATE, LINK_CREATE");
const m22 = loadMigration("1793300022_v2_issue_readers.js", "OLD_RULE, NEW_RULE, OLD_STAFF_CREATE, NEW_STAFF_CREATE, LINK_CREATE");
const fakeApp = (rule) => {
  const issues = { createRule: rule, listRule: "L", viewRule: "V", updateRule: "U", deleteRule: "D" };
  const saved = [];
  return { issues, saved, findCollectionByNameOrId: (n) => (n === "visual_issues" ? issues : (() => { throw new Error("not found"); })()), save: (c) => saved.push(c) };
};

await check("migration 1793300022: the old rule is exactly the create rule of 1793300021, and the files exist in order", () => {
  const o = vm.runInNewContext("__out", m22);
  const p = vm.runInNewContext("__out", m21);
  assert.equal(o.OLD_RULE, p.CREATE_RULE);
  assert.equal(o.OLD_STAFF_CREATE, p.STAFF_CREATE);
  assert.equal(o.LINK_CREATE, p.LINK_CREATE, "the link part is the same text");
});

await check("migration 1793300022 up: the create rule gets the approved reader, nothing else changes, one save", () => {
  const o = vm.runInNewContext("__out", m22);
  const a = fakeApp(o.OLD_RULE);
  m22.up(a);
  assert.equal(a.saved.length, 1);
  assert.equal(a.issues.createRule, o.NEW_RULE);
  assert.deepEqual([a.issues.listRule, a.issues.viewRule, a.issues.updateRule, a.issues.deleteRule], ["L", "V", "U", "D"]);
  assert.ok(o.NEW_RULE.includes('(@request.auth.role = "reader" && @request.auth.approved = true)'));
  assert.ok(o.NEW_RULE.includes("@request.body.user = @request.auth.id"), "the sender is the own user");
  assert.ok(o.NEW_RULE.includes('@request.body.state = "open"'));
  assert.ok(o.NEW_RULE.includes("@request.body.resolve_note:isset = false"));
  assert.ok(o.NEW_RULE.includes("@request.body.sender_role = @request.auth.role"), "the sender role is the real role");
  assert.ok(o.NEW_RULE.includes(o.LINK_CREATE), "the link branch is unchanged");
  assert.equal(o.NEW_RULE, o.OLD_RULE.replace(o.OLD_STAFF_CREATE, o.NEW_STAFF_CREATE), "only the staff part changed");
  assert.notEqual(o.NEW_RULE, o.OLD_RULE);
});

await check("migration 1793300022 down: the old rule comes back; an unexpected rule stops up and down with a clear message", () => {
  const o = vm.runInNewContext("__out", m22);
  const a = fakeApp(o.NEW_RULE);
  m22.down(a);
  assert.equal(a.issues.createRule, o.OLD_RULE);
  assert.equal(a.saved.length, 1);
  for (const [fn, bad] of [["up", o.NEW_RULE], ["up", "other"], ["down", o.OLD_RULE], ["down", ""]]) {
    const b = fakeApp(bad);
    assert.throws(() => m22[fn](b), /Unexpected visual issues create rule\./, fn + " with " + bad.slice(0, 12));
    assert.equal(b.saved.length, 0, "nothing saved after the stop");
  }
});

// ---------------------------------------------------------------- part 3: the routes with a fake PocketBase

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const USERS = {
  rdr000000000001: { id: "rdr000000000001", email: "reader1@example.test", name: "Made Up Reader", role: "reader", approved: true },
  rdw000000000001: { id: "rdw000000000001", email: "reader2@example.test", name: "Made Up Waiting Reader", role: "reader", approved: false },
  trn000000000001: { id: "trn000000000001", email: "translator1@example.test", name: "Made Up Translator", role: "translator", approved: true },
  adm000000000001: { id: "adm000000000001", email: "admin1@example.test", name: "Made Up Admin", role: "admin", approved: true },
};
const tokenOf = (id) => `${b64u({ alg: "HS256" })}.${b64u({ id, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig-${id}`;
const asUser = (id) => (globalThis.__vw167Cookie = id ? tokenOf(id) : undefined);
const seen = [];
const server = http.createServer((rq, rs) => {
  const chunks = [];
  rq.on("data", (c) => chunks.push(c));
  rq.on("end", async () => {
    const body = Buffer.concat(chunks);
    const url = new URL(rq.url, "http://x");
    const entry = { method: rq.method, path: url.pathname, token: rq.headers.authorization ?? "", form: null };
    seen.push(entry);
    const send = (status, obj) => {
      rs.writeHead(status, { "Content-Type": "application/json" });
      rs.end(JSON.stringify(obj));
    };
    let m;
    if ((m = /^\/api\/collections\/users\/records\/([A-Za-z0-9]+)$/.exec(url.pathname)) && rq.method === "GET") {
      const u = USERS[m[1]];
      if (!u || rq.headers.authorization !== tokenOf(m[1])) return send(404, { message: "not found" });
      return send(200, u);
    }
    if (url.pathname === "/api/collections/visual_issues/records" && rq.method === "POST") {
      entry.form = await new Response(body, { headers: { "content-type": rq.headers["content-type"] ?? "" } }).formData();
      return send(200, { id: "issue0000000001" });
    }
    return send(404, { message: "not found: " + rq.method + " " + url.pathname });
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
process.env.VIEWER_CONFIG = path.join(process.env.TMPDIR, "vw167-no-config.json");
process.env.VIEWER_RUN_SOURCE = "pocketbase";
process.env.VIEWER_POCKETBASE_URL = `http://127.0.0.1:${server.address().port}`;
const reset = () => (seen.length = 0);
const posts = () => seen.filter((s) => s.method === "POST" && s.path === "/api/collections/visual_issues/records");

const V = await import("../lib/visual-issues.ts");
const issuesRoute = await import("../app/api/issues/route.ts");
function issueRequest(over = {}) {
  const fields = { comment: "The button is too small.", page_url: "/read/made_up_book", screen_width: "1280", theme: "light", ...over };
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) form.set(k, v);
  form.set("picture", new Blob([PNG], { type: "image/png" }), "issue.png");
  return new Request("http://localhost/api/issues", { method: "POST", headers: { origin: "http://localhost", host: "localhost" }, body: form });
}

await check("canReportIssues: approved reader true, waiting reader false, translator true, admin true, no session false", async () => {
  reset();
  for (const [id, want] of [["rdr000000000001", true], ["rdw000000000001", false], ["trn000000000001", true], ["adm000000000001", true], [null, false]]) {
    asUser(id);
    assert.equal(await V.canReportIssues(), want, String(id));
  }
});

await check("POST /api/issues: an approved reader stores an issue for the own user, state open, sender role reader, with the token of the reader", async () => {
  reset();
  asUser("rdr000000000001");
  const r = await issuesRoute.POST(issueRequest({ user: "adm000000000001", state: "resolved", sender_role: "admin", resolve_note: "x" }));
  assert.equal(r.status, 200);
  assert.equal(posts().length, 1);
  const p = posts()[0];
  assert.equal(p.token, tokenOf("rdr000000000001"));
  assert.equal(p.form.get("user"), "rdr000000000001", "the client cannot choose the user");
  assert.equal(p.form.get("state"), "open");
  assert.equal(p.form.get("sender_role"), "reader");
  assert.equal(p.form.get("resolve_note"), null);
});

await check("POST /api/issues: a reader that waits for approval gets 403 with the plain line, and nothing is stored", async () => {
  reset();
  asUser("rdw000000000001");
  const r = await issuesRoute.POST(issueRequest());
  assert.equal(r.status, 403);
  assert.equal((await r.json()).error, "Your account can read only.");
  assert.equal(posts().length, 0);
});

await check("POST /api/issues: translator and admin still store an issue, no session still gives 401, a JSON body still gives 415", async () => {
  for (const [id, role] of [["trn000000000001", "translator"], ["adm000000000001", "admin"]]) {
    reset();
    asUser(id);
    assert.equal((await issuesRoute.POST(issueRequest())).status, 200, role);
    assert.equal(posts()[0].form.get("sender_role"), role);
  }
  reset();
  asUser(null);
  assert.equal((await issuesRoute.POST(issueRequest())).status, 401);
  assert.equal(posts().length, 0);
  asUser("rdr000000000001");
  const json = await issuesRoute.POST(new Request("http://localhost/api/issues", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost", host: "localhost" }, body: "{}" }));
  assert.equal(json.status, 415);
});

await check("POST /api/issues: the checks of the picture and the comment still apply to an approved reader", async () => {
  reset();
  asUser("rdr000000000001");
  assert.equal((await issuesRoute.POST(issueRequest({ comment: "" }))).status, 400);
  assert.equal((await issuesRoute.POST(issueRequest({ comment: "a".repeat(5001) }))).status, 400);
  assert.equal((await issuesRoute.POST(new Request("http://localhost/api/issues", { method: "POST", headers: { origin: "https://evil.example", host: "localhost" }, body: new FormData() }))).status, 403);
  assert.equal(posts().length, 0);
});

// ---------------------------------------------------------------- part 4: the sources

await check("sources: canReportIssues passes the flag of the user, the route and the guard use approvedReader, the layout asks issueToolFlags", () => {
  assert.match(read("lib/visual-issues.ts"), /canReportIssue\(s\.realRole, s\.user\.approved\)/);
  assert.match(read("app/api/issues/route.ts"), /guard\(req, \{ mutating: false, write: true, approvedReader: true \}\)/);
  assert.match(read("lib/htv-api.ts"), /opts\.write && s\.realRole === "reader" && !\(opts\.approvedReader && s\.user\.approved\)/);
  assert.match(read("app/layout.tsx"), /issueToolFlags\(monitor\)/);
  assert.match(read("lib/visual-issues-local.ts"), /canReportIssues\(\)/);
  const other = ["app/api/htv/save/route.ts", "app/api/htv/comments/route.ts", "app/api/htv/comments/[id]/route.ts"];
  for (const f of other) assert.ok(!read(f).includes("approvedReader"), "a route that changes reading data stays closed to a reader: " + f);
});

await new Promise((resolve) => server.close(resolve));
done();
