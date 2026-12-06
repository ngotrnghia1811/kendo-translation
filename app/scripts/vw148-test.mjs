// Unit VW148 (Q-A 3:16.2 to 3:16.4): test the Admin blog preview without a server.
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import path from "node:path";
import { checker, installAppHooks, madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app);
globalThis.fetch = async () => { throw new Error("Network is disabled in VW148 tests."); };
globalThis.__vw148 = { session: null, pageCalls: [] };
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "./htv-session" || specifier === "@/lib/htv-session") {
      const fake = `export const getSession = async () => globalThis.__vw148.session;
        export const READER_SIGN_IN_PATH = '/sign-in';
        export const requireAdmin = async (url) => {
          globalThis.__vw148.pageCalls.push(url);
          if (globalThis.__vw148.session?.user.role !== 'admin') throw new Error('Not an admin');
          return globalThis.__vw148.session;
        };`;
      return { url: "data:text/javascript," + encodeURIComponent(fake), shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { contentTypeFor, BLOG_RULE_LINE, BLOG_RULE_ERROR, rewriteRuleLine, RESPONSE_HEADERS } = await import("../lib/blog-preview.ts");
const { readBlogFile, checkBlogFolder } = await import("../lib/blog-preview-load.ts");
const { loadConfig } = await import("../lib/config.ts");
const route = await import("../app/admin/blog/view/[...path]/route.ts");
const { default: page } = await import("../app/admin/blog/page.tsx");
const { default: AdminHome } = await import("../components/AdminHome.tsx");
const { adminMenuGroups, monitorMenuGroups, MONITOR_ITEMS, activeRole, itemOpen } = await import("../lib/band-rules.ts");
const req = createRequire(path.join(app, "package.json"));
const { createElement } = req("react");
const { renderToStaticMarkup } = req("react-dom/server");
const { check, done } = checker();

const { base, root, w } = await madeUpRoot("vw148-");
const blog = path.join(root, "blog");
const config = path.join(root, "viewer.json");
process.env.VIEWER_CONFIG = config;
const configFile = (extra) => w("viewer.json", { translatorDataDir: root, ...extra });
const files = new Map([
  ["index.html", "text/html; charset=utf-8"],
  ["preview.css", "text/css; charset=utf-8"],
  ["grid.js", "text/javascript; charset=utf-8"],
  ...["01-hero-panel", "02-overview", "03-pipeline", "04-forward", "05-backward", "06-phases", "07-example-p034"].map((s) => [`figures/kendo-${s}.png`, "image/png"]),
]);
const prefix = '\uFEFF<!doctype html>\r\n<p>file: 剣道</p>\r\n';
const suffix = '\r\n<p>file:</p>\n';
const policy = "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'";
const html = prefix + BLOG_RULE_LINE + suffix;
const servedHtml = `${prefix}<meta http-equiv="Content-Security-Policy" content="${policy}">${suffix}`;
const missing = { ok: false, status: 404 };
const session = (role) => { globalThis.__vw148.session = role ? { user: { role }, realRole: role, view: null } : null; };
const get = (segments, url = segments.join("/")) => route.GET(new Request(`http://localhost/admin/blog/view/${url}`), { params: Promise.resolve({ path: segments }) });

try {
  for (const rel of files.keys()) await w(`blog/${rel}`, rel === "index.html" ? html : rel);

  await check("allow only the ten names and give the exact content types", () => {
    for (const [rel, type] of files) assert.equal(contentTypeFor(rel), type, rel);
    for (const rel of ["index.HTML", "figures/kendo-01-hero-panel.PNG", "figures/x.png", "figures/kendo-08-extra.png", "build_preview.py", ".scratch/x", "backup/index.html", "screenshots/kendo-01-hero-panel.png", "x/grid.js"]) {
      assert.equal(contentTypeFor(rel), null, rel);
    }
  });
  await check("reject invalid path segments", () => {
    for (const rel of ["", "../index.html", "./index.html", "figures/../index.html", "figures/./kendo-01-hero-panel.png", "%2e%2e", "%252e%252e", "index%2ehtml", "figures%2fkendo-01-hero-panel.png", "figures%5ckendo-01-hero-panel.png", "figures\\kendo-01-hero-panel.png", "index.html\0", "figures/", "index.html/", "figures//kendo-01-hero-panel.png", "figures/kendo-01-hero-panel.png/x", "figures/" + "a".repeat(10000)]) {
      assert.equal(contentTypeFor(rel), null, rel);
    }
  });
  await check("rewrite one exact line and preserve all other bytes", () => {
    assert.deepEqual(rewriteRuleLine(html), { ok: true, html: servedHtml });
  });
  await check("refuse a missing or repeated rule line", () => {
    assert.deepEqual(rewriteRuleLine("No rule."), { ok: false });
    assert.deepEqual(rewriteRuleLine(html + BLOG_RULE_LINE), { ok: false });
  });
  await check("use the fixed file headers", () => {
    assert.deepEqual(RESPONSE_HEADERS, { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
  });
  await check("read the allowed bytes live and keep the source intact", async () => {
    for (const [rel, contentType] of files) {
      const file = await readBlogFile(blog, rel);
      assert.equal(file.ok, true, rel);
      assert.deepEqual(Buffer.from(file.bytes), Buffer.from(rel === "index.html" ? servedHtml : rel));
      assert.equal(file.contentType, contentType);
    }
    assert.equal(await fs.readFile(path.join(blog, "index.html"), "utf8"), html);
    await w("blog/grid.js", "new contents");
    assert.equal(Buffer.from((await readBlogFile(blog, "grid.js")).bytes).toString(), "new contents");
    const odd = Buffer.concat([Buffer.from([0xff]), Buffer.from(html), Buffer.from([0x80])]);
    await fs.writeFile(path.join(blog, "index.html"), odd);
    assert.deepEqual(Buffer.from((await readBlogFile(blog, "index.html")).bytes), Buffer.concat([Buffer.from([0xff]), Buffer.from(servedHtml), Buffer.from([0x80])]));
    await w("blog/index.html", html);
  });
  await check("refuse an outside target and aliases inside the folder", async () => {
    const test = path.join(root, "links");
    await w("outside/preview.css", "outside");
    await w("links/build_preview.py", "work file");
    await w("links/index.html", html);
    await fs.symlink(path.join(root, "outside/preview.css"), path.join(test, "preview.css"));
    await fs.symlink("build_preview.py", path.join(test, "grid.js"));
    assert.deepEqual(await readBlogFile(test, "preview.css"), missing);
    assert.deepEqual(await readBlogFile(test, "grid.js"), missing);
    await fs.unlink(path.join(test, "grid.js"));
    await fs.symlink("index.html", path.join(test, "grid.js"));
    assert.deepEqual(await readBlogFile(test, "grid.js"), missing);
    await fs.symlink("/", path.join(root, "disk-link"));
    assert.deepEqual(await checkBlogFolder(path.join(root, "disk-link")), { ok: false, reason: "The blog folder was not found." });
  });
  await check("refuse work files non-files and files above the size limit", async () => {
    const test = path.join(root, "limits");
    await w("limits/build_preview.py", "work file");
    await w("limits/.scratch/x", "work file");
    await w("limits/preview.css", "");
    await fs.mkdir(path.join(test, "grid.js"));
    for (const rel of ["build_preview.py", ".scratch/x", "grid.js"]) assert.deepEqual(await readBlogFile(test, rel), missing);
    await fs.truncate(path.join(test, "preview.css"), 8 * 1024 * 1024);
    assert.equal((await readBlogFile(test, "preview.css")).ok, true);
    await fs.truncate(path.join(test, "preview.css"), 8 * 1024 * 1024 + 1);
    const oversize = await readBlogFile(test, "preview.css");
    assert.equal(oversize.ok, false);
    assert.equal(oversize.status, 404);
  });
  await check("show a path-free reason for a missing folder or index", async () => {
    const absent = path.join(root, "absent");
    assert.deepEqual(await readBlogFile(absent, "index.html"), missing);
    assert.deepEqual(await checkBlogFolder(absent), { ok: false, reason: "The blog folder was not found." });
    assert.deepEqual(await checkBlogFolder(path.join(root, "limits")), { ok: false, reason: "index.html is missing or cannot be read." });
    assert.deepEqual(await checkBlogFolder(blog), { ok: true });
  });
  await check("validate configuration and follow its file stamp", async () => {
    await configFile({});
    assert.equal((await loadConfig()).blogPreviewDir, null);
    for (const blogPreviewDir of ["relative", "/", "/a/..", 42, null, "", " ", "/bad\0path"]) {
      await configFile({ blogPreviewDir });
      await assert.rejects(loadConfig, /the key blogPreviewDir/);
    }
    await configFile({ blogPreviewDir: blog });
    assert.equal((await loadConfig()).blogPreviewDir, blog);
    await configFile({ blogPreviewDir: `${blog}-changed` });
    assert.equal((await loadConfig()).blogPreviewDir, `${blog}-changed`);
  });
  await check("Monitor off precedes sign-in for files and page", async () => {
    await configFile({ monitor: true, blogPreviewDir: blog });
    session(null);
    process.env.VIEWER_MONITOR = "off";
    globalThis.__vw148.pageCalls.length = 0;
    try {
      assert.equal((await get(["index.html"])).status, 404);
      await assert.rejects(page, /notFound/);
      assert.deepEqual(globalThis.__vw148.pageCalls, []);
    } finally {
      delete process.env.VIEWER_MONITOR;
    }
  });
  await check("file route requires an effective Admin session and exports GET only", async () => {
    for (const [role, status] of [[null, 401], ["reader", 403], ["translator", 403], ["admin", 200]]) {
      session(role);
      assert.equal((await get(["index.html"])).status, status, role);
    }
    assert.deepEqual(Object.keys(route), ["GET"]);
  });
  await check("file route returns exact headers and live text", async () => {
    const index = await get(["index.html"]);
    assert.equal(index.headers.get("content-security-policy"), `${policy}; frame-ancestors 'self'`);
    assert.equal(index.headers.get("content-type"), files.get("index.html"));
    assert.deepEqual(Buffer.from(await index.arrayBuffer()), Buffer.from(servedHtml));
    for (const [rel, type] of files) {
      const response = await get(rel.split("/"));
      assert.equal(response.status, 200, rel);
      for (const [name, value] of Object.entries(RESPONSE_HEADERS)) assert.equal(response.headers.get(name), value, name);
      assert.equal(response.headers.get("content-type"), type, rel);
      if (rel !== "index.html") assert.equal(response.headers.get("content-security-policy"), null, rel);
    }
  });
  await check("file route rejects disputed URL shapes and a missing folder key", async () => {
    assert.equal((await get(["figures/kendo-01-hero-panel.png"])).status, 404);
    for (const [segments, url] of [[[], ""], [["index.html"], "index.html/"], [["index.html"], "%69ndex.html"], [["../index.html"], "..%2Findex.html"], [["figures/kendo-01-hero-panel.png"], "figures%2Fkendo-01-hero-panel.png"], [["figures", ""], "figures/"], [["grid.js\0"], "grid.js%00"], [["%2e%2e"], "%252e%252e"], [["figures", "kendo-01-hero-panel.png", "x"], undefined]]) {
      assert.equal((await get(segments, url)).status, 404, url);
    }
    await configFile({ monitor: true });
    assert.equal((await get(["index.html"])).status, 404);
    await configFile({ monitor: true, blogPreviewDir: blog });
  });
  await check("bad rule line fails closed in the file route and page", async () => {
    await w("blog/index.html", "No rule.");
    try {
      const response = await get(["index.html"]);
      assert.equal(response.status, 500);
      assert.equal(await response.text(), BLOG_RULE_ERROR);
      const markup = renderToStaticMarkup(await page());
      assert.match(markup, /role="alert"/);
      assert.ok(markup.includes(BLOG_RULE_ERROR));
      assert.doesNotMatch(markup, /<iframe/);
    } finally {
      await w("blog/index.html", html);
    }
  });
  await check("only Admin Monitor navigation gets a seventh item", () => {
    const groups = adminMenuGroups(true);
    assert.equal(groups[2].title, "Monitor (this Mac only)");
    assert.equal(groups[2].items.length, 7);
    assert.deepEqual(groups[2].items.at(-1), { href: "/admin/blog", label: "Blog preview" });
    assert.equal(adminMenuGroups(false).length, 2);
    assert.equal(MONITOR_ITEMS.length, 6);
    assert.equal(monitorMenuGroups()[0].items.length, 6);
    assert.equal(itemOpen("/admin/blog", "/admin/blog"), true);
    assert.equal(itemOpen("/admin/blog", "/admin"), false);
    assert.equal(activeRole("/admin/blog", true), "admin");
  });
  await check("card text appears once and only with Monitor on", () => {
    const markup = (monitor) => renderToStaticMarkup(createElement(AdminHome, { monitor }));
    assert.equal([...markup(true).matchAll(/href="\/admin\/blog"/g)].length, 1);
    assert.match(markup(true), /Blog preview/);
    assert.match(markup(true), /The MAC-RAG blog as a local preview\. It is not published\./);
    assert.doesNotMatch(markup(false), /Blog preview|\/admin\/blog/);
  });
  await check("page uses the exact frame and visible red configuration alert", async () => {
    const pageHtml = () => page().then(renderToStaticMarkup);
    const markup = await pageHtml();
    assert.match(markup, /<iframe src="\/admin\/blog\/view\/index\.html" title="MAC-RAG blog preview" sandbox="allow-scripts allow-same-origin"/);
    assert.deepEqual(globalThis.__vw148.pageCalls.at(-1), "/admin/blog");
    for (const payload of [{}, { blogPreviewDir: `${blog}-absent` }]) {
      await configFile(payload);
      const broken = await pageHtml();
      assert.match(broken, /role="alert" class="text-red-700"/);
      assert.doesNotMatch(broken, /<iframe/);
      assert.ok(!broken.includes(root));
    }
  });
} finally {
  await fs.rm(base, { recursive: true, force: true });
}
done();
