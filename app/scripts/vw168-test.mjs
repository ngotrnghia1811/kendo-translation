// Unit VW168 (Q-A 5:1.8): Show password button and Remember me checkbox on the sign-in form.
// Made-up users, a made-up PocketBase answer, and a fake cookie jar. No server, no real data.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { checker, installAppHooks, madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
const read = (rel) => readFileSync(path.resolve(app, rel), "utf8");
const { root } = await madeUpRoot("vw168-");
process.env.VIEWER_CONFIG = path.join(root, "missing-config.json");
process.env.VIEWER_RUN_SOURCE = "pocketbase";
process.env.VIEWER_POCKETBASE_URL = "https://pb.example.test";
process.env.VIEWER_MONITOR = "off";
installAppHooks(app);

// The fake cookie jar: name -> { value, options }. It records every set and delete.
const jar = new Map();
globalThis.vw168Jar = jar;
registerHooks({ resolve(specifier, context, next) {
  if (specifier !== "next/headers") return next(specifier, context);
  const src = `const jar = globalThis.vw168Jar;
export async function cookies() { return {
  get: (n) => (jar.has(n) ? { name: n, value: jar.get(n).value } : undefined),
  set: (n, value, options) => { jar.set(n, { value, options }); },
  delete: (n) => { jar.delete(n); },
}; }
export async function headers() { return new Headers(); }`;
  return { url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true };
} });

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const tokenOf = (id, secondsLeft) => `test.${b64({ id, exp: Math.floor(Date.now() / 1000) + secondsLeft })}.fake`;
const FIVE_DAYS = 432000;
const calls = [];
let fresh = tokenOf("usr000000000001", FIVE_DAYS);
const users = {
  usr000000000001: { id: "usr000000000001", email: "reader@example.test", name: "Made Up Reader", role: "reader", approved: true },
  adm000000000001: { id: "adm000000000001", email: "admin@example.test", name: "Made Up Admin", role: "admin", approved: true },
};
let loginUser = users.usr000000000001;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  calls.push(`${init.method ?? "GET"} ${u}`);
  if (u.includes("/auth-with-password")) return json({ token: fresh, record: loginUser });
  if (u.includes("/auth-refresh")) return json({ token: fresh, record: loginUser });
  const m = u.match(/\/api\/collections\/users\/records\/([A-Za-z0-9]+)$/);
  if (m && users[m[1]]) return json(users[m[1]]);
  if (u.includes("/user_settings/records")) return json({ items: [] });
  return json({ message: "not found" }, 404);
};

const session = await import("../lib/htv-session.ts");
const remember = await import("../lib/htv-remember.ts");
const loginRoute = await import("../app/api/htv/login/route.ts");
const logoutRoute = await import("../app/api/htv/logout/route.ts");
const viewRoute = await import("../app/api/htv/view/route.ts");

const { check, done } = checker();
const SESSION_ONLY = remember.SESSION_ONLY_COOKIE;
const post = (url, body, headers = {}) => new Request(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
const login = (body, headers) => loginRoute.POST(post("http://localhost/api/htv/login", { email: "reader@example.test", password: "made-up-password", ...body }, headers));
const flagsOf = (o) => ({ httpOnly: o.httpOnly, sameSite: o.sameSite, path: o.path, secure: o.secure });

await check("form source: the Show button, the checkbox, the body, and the VW165 headings", () => {
  const s = read("components/HtvSignIn.tsx");
  assert.ok(/<button\s+type="button"/.test(s), "toggle button has type=button");
  assert.ok(s.includes("aria-pressed={showPassword}"), "aria-pressed");
  assert.ok(s.includes('"Hide password" : "Show password"'), "aria-label both ways");
  assert.ok(s.includes('{showPassword ? "Hide" : "Show"}'), "button text both ways");
  assert.ok(s.includes('type={showPassword ? "text" : "password"}'), "input type switches");
  assert.ok(s.includes('autoComplete="current-password"'), "autoComplete stays");
  assert.ok(s.includes("useState(false)") && /\[showPassword, setShowPassword\] = useState\(false\)/.test(s), "hidden at first");
  assert.ok(/\[remember, setRemember\] = useState\(true\)/.test(s), "ticked at first");
  assert.ok(s.includes('type="checkbox"') && s.includes("Remember me") && s.includes("Stay signed in on this device."), "checkbox, label, hint");
  assert.ok(s.includes("JSON.stringify({ email, password, remember })"), "body holds remember");
  assert.ok(/setPassword\(""\);\s*setShowPassword\(false\);/.test(s), "a failed sign-in hides the password again");
  assert.ok(s.includes("focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"), "focus ring of VW165");
  assert.ok(/variant === "reader" \? "Sign in to read" : "Sign in to Translator Mode"/.test(s), "headings");
  assert.ok(s.includes("No account yet?"), "sign-up line stays");
});

await check("pure: wantsRemember counts only the boolean false as no", () => {
  assert.equal(remember.wantsRemember(false), false);
  for (const v of [true, undefined, null, "false", 0, "", "no", {}]) assert.equal(remember.wantsRemember(v), true, String(v));
});

await check("pure: withoutMaxAge removes the key and keeps the other flags, with no change to the input", () => {
  const input = { httpOnly: true, sameSite: "lax", path: "/", secure: true, maxAge: 99 };
  const out = remember.withoutMaxAge(input);
  assert.equal("maxAge" in out, false);
  assert.deepEqual(out, { httpOnly: true, sameSite: "lax", path: "/", secure: true });
  assert.equal(input.maxAge, 99);
});

await check("pure: cookieOptions keeps maxAge = max(60, seconds left) and drops it for session-only", () => {
  const token = tokenOf("usr000000000001", 1000);
  const http = new Request("http://localhost/x");
  const https = new Request("http://localhost/x", { headers: { "x-forwarded-proto": "https" } });
  for (const req of [http, https]) {
    const keep = session.cookieOptions(req, token);
    const only = session.cookieOptions(req, token, true);
    assert.ok(Math.abs(keep.maxAge - 1000) <= 2, `maxAge ${keep.maxAge}`);
    assert.equal("maxAge" in only, false);
    assert.deepEqual(flagsOf(only), flagsOf(keep));
    assert.equal(keep.httpOnly, true);
    assert.equal(keep.sameSite, "lax");
    assert.equal(keep.path, "/");
  }
  assert.equal(session.cookieOptions(https, token, true).secure, true);
  assert.equal(session.cookieOptions(http, token, true).secure, false);
  assert.equal(session.cookieOptions(http, "bad.token").maxAge, 60, "the floor of 60 stays");
  assert.equal(session.cookieOptions(http, token, false).maxAge, session.cookieOptions(http, token).maxAge);
});

await check("login, unticked: session cookie without maxAge, marker set without maxAge", async () => {
  jar.clear();
  fresh = tokenOf("usr000000000001", FIVE_DAYS);
  const r = await login({ remember: false }, { "x-forwarded-proto": "https" });
  assert.equal(r.status, 200);
  const t = jar.get(session.COOKIE_NAME);
  assert.equal(t.value, fresh);
  assert.equal("maxAge" in t.options, false, "no maxAge key");
  assert.deepEqual(flagsOf(t.options), { httpOnly: true, sameSite: "lax", path: "/", secure: true });
  const m = jar.get(SESSION_ONLY);
  assert.equal(m.value, "1");
  assert.equal("maxAge" in m.options, false);
  assert.deepEqual(flagsOf(m.options), flagsOf(t.options));
});

await check("login, ticked, missing, or not the boolean false: maxAge from the token, a leftover marker is deleted", async () => {
  for (const body of [{ remember: true }, {}, { remember: "false" }, { remember: null }, { remember: 0 }]) {
    jar.clear();
    jar.set(SESSION_ONLY, { value: "1", options: {} });
    fresh = tokenOf("usr000000000001", FIVE_DAYS);
    const r = await login(body);
    assert.equal(r.status, 200, JSON.stringify(body));
    const t = jar.get(session.COOKIE_NAME);
    assert.ok(t.options.maxAge > FIVE_DAYS - 10 && t.options.maxAge <= FIVE_DAYS, `${JSON.stringify(body)} maxAge ${t.options.maxAge}`);
    assert.equal(jar.has(SESSION_ONLY), false, `${JSON.stringify(body)}: marker deleted`);
  }
});

await check("login: the answer holds no token and no password, and an empty password still gives 400", async () => {
  jar.clear();
  const r = await login({ remember: false });
  const text = await r.text();
  assert.ok(!text.includes(fresh) && !text.includes("made-up-password"));
  assert.equal((await login({ password: "" })).status, 400);
});

await check("refresh: a session-only sign-in stays session-only (token cookie and view cookie)", async () => {
  jar.clear();
  loginUser = users.adm000000000001;
  const old = tokenOf("adm000000000001", 86400);
  fresh = tokenOf("adm000000000001", FIVE_DAYS);
  jar.set(session.COOKIE_NAME, { value: old, options: {} });
  jar.set(SESSION_ONLY, { value: "1", options: {} });
  jar.set("htv_view_as", { value: "reader", options: {} });
  const r = await session.refreshSession(new Request("http://localhost/api/htv/refresh", { method: "POST" }));
  assert.equal(r.refreshed, true);
  assert.equal(jar.get(session.COOKIE_NAME).value, fresh);
  assert.equal("maxAge" in jar.get(session.COOKIE_NAME).options, false, "token cookie stays session-only");
  assert.equal("maxAge" in jar.get("htv_view_as").options, false, "view cookie stays session-only");
  assert.equal(jar.get(SESSION_ONLY).value, "1", "the marker stays");
});

await check("refresh: a remembered sign-in keeps its maxAge (token cookie and view cookie)", async () => {
  jar.clear();
  const old = tokenOf("adm000000000001", 86400);
  fresh = tokenOf("adm000000000001", FIVE_DAYS);
  jar.set(session.COOKIE_NAME, { value: old, options: {} });
  jar.set("htv_view_as", { value: "reader", options: {} });
  const r = await session.refreshSession(new Request("http://localhost/api/htv/refresh", { method: "POST" }));
  assert.equal(r.refreshed, true);
  assert.ok(jar.get(session.COOKIE_NAME).options.maxAge > FIVE_DAYS - 10);
  assert.ok(jar.get("htv_view_as").options.maxAge > FIVE_DAYS - 10);
  assert.equal(jar.has(SESSION_ONLY), false, "a refresh never creates the marker");
});

await check("view route: the view cookie of a session-only admin has no maxAge, else it has one", async () => {
  const adminToken = tokenOf("adm000000000001", FIVE_DAYS);
  for (const only of [true, false]) {
    jar.clear();
    jar.set(session.COOKIE_NAME, { value: adminToken, options: {} });
    if (only) jar.set(SESSION_ONLY, { value: "1", options: {} });
    const r = await viewRoute.POST(post("http://localhost/api/htv/view", { view: "reader" }));
    assert.equal(r.status, 200);
    assert.equal("maxAge" in jar.get("htv_view_as").options, !only, `session-only ${only}`);
  }
});

await check("sign out: the token cookie, the view cookie, and the marker are all deleted", async () => {
  jar.clear();
  jar.set(session.COOKIE_NAME, { value: tokenOf("usr000000000001", FIVE_DAYS), options: {} });
  jar.set("htv_view_as", { value: "reader", options: {} });
  jar.set(SESSION_ONLY, { value: "1", options: {} });
  const r = await logoutRoute.POST(new Request("http://localhost/api/htv/logout", { method: "POST" }));
  assert.equal(r.status, 200);
  assert.deepEqual([...jar.keys()], []);
});

await check("source: ReaderSignUp and the profile code keep their old form (no remember)", () => {
  assert.ok(!/remember/i.test(read("components/ReaderSignUp.tsx")), "ReaderSignUp unchanged");
  assert.ok(read("components/ReaderSignUp.tsx").includes('post("/api/htv/login", { email, password })'));
  assert.ok(read("app/api/profile/password/route.ts").includes("clearTokenCookie()"), "password change still signs out through clearTokenCookie");
  assert.ok(!/console\./.test(read("lib/htv-remember.ts")), "no console line in the helper");
});

process.exit(done() ? 1 : 0);
