import assert from "node:assert/strict";
import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire, registerHooks } from "node:module";
import path from "node:path";
import { installAppHooks } from "./vw-test-kit.mjs";

const app = process.cwd();
const unit = realpathSync(process.env.VW175_UNIT ?? ".");
assert.ok(path.dirname(realpathSync(app)) === unit || (process.env.VW175_CHECK && realpathSync(app).startsWith(path.join(unit, "tmp") + path.sep)));
assert.equal(path.basename(unit), "VW175");
installAppHooks(app, "/read");
const jar = new Map();
globalThis.vw175Jar = jar;
registerHooks({
  resolve(id, ctx, next) {
    if (id !== "next/headers") return next(id, ctx);
    const src = `export async function cookies(){return {get(n){const value=globalThis.vw175Jar.get(n);return value===undefined?undefined:{name:n,value}}}}; export async function headers(){return new Headers()}`;
    return { url: `data:text/javascript,${encodeURIComponent(src)}`, shortCircuit: true };
  },
});
const code = (file) => readFileSync(path.join(app, file), "utf8");
let failures = 0;
let passes = 0;
const wanted = process.env.VW175_CHECK;
async function check(name, run) {
  if (wanted && wanted !== name) return;
  try { await run(); passes++; console.log(`PASS ${name}`); }
  catch (e) { failures++; console.log(`FAIL ${name}: ${e.message}`); }
}
const flags = () => import("../lib/book-flags.ts");
const layout = () => import("../lib/reader-layout.ts");
const settings = () => import("../lib/htv-settings.ts");
const stages = () => import("../lib/htv-stages.ts");
const defaults = { ed0: false, ed1: false, ed2: false, ed3: true, placeholder: true, image: true, human: true, ts0: false, ts1: false, ts2: false };

await check("ten defaults", async () => assert.deepEqual((await flags()).mergeBookFlags(null), defaults));
await check("typed flags", async () => assert.deepEqual((await flags()).mergeBookFlags({ ed0: true, ed1: "true", ed3: false, other: true }), { ...defaults, ed0: true, ed3: false }));
await check("role flags", async () => {
  const { visibleFor } = await flags();
  for (const [key, id] of Object.entries({ ed0: "agent_ed0", ed1: "agent_ed1", ed2: "agent_ed2", ed3: "agent", placeholder: "v1en", image: "image", human: "human" })) {
    for (const role of ["reader", "translator", "admin", "view link", "admin as reader"]) {
      for (const value of [true, false]) {
        const effective = role === "view link" || role === "admin as reader" ? "reader" : role;
        assert.equal(visibleFor(effective, { ...defaults, [key]: value }, id), effective !== "reader" || value);
      }
    }
  }
});
await check("original stays", async () => assert.equal((await flags()).visibleFor("reader", Object.fromEntries(Object.keys(defaults).map((k) => [k, false])), "ja"), true));
await check("component ids", async () => {
  const { COMPONENT_NAMES } = await layout();
  assert.equal(Object.keys(COMPONENT_NAMES).length, 13);
  assert.deepEqual(Object.keys(COMPONENT_NAMES).slice(2, 6), ["agent", "agent_ed0", "agent_ed1", "agent_ed2"]);
  assert.deepEqual([0, 1, 2].map((i) => COMPONENT_NAMES[`agent_ed${i}`]), ["AI translation ED_0", "AI translation ED_1", "AI translation ED_2"]);
});
await check("saved settings", async () => {
  const { sanitizeReader } = await settings();
  const old = sanitizeReader({ components: ["agent", "ja"], shown: { book: ["agent"] } });
  assert.ok(old.components.includes("agent_ed0"));
  assert.deepEqual(old.shown.book, ["agent"]);
  assert.deepEqual(sanitizeReader({ shown: { book: ["agent_ed0", "unknown", "agent_ed2"] } }).shown.book, ["agent_ed0", "agent_ed2"]);
});
await check("menu visibility", async () => {
  const { componentRows, effectiveSettings, workHas } = await layout();
  const { panelFlags } = await flags();
  const index = { images: true, agentPages: [1], humanPages: [], v1Pages: [] };
  const draw = { ids: ["ja"], missing: [], others: [], first: true };
  const read = { ...index, agentPages: [], panelFlags: panelFlags("reader", { ...defaults, ed3: false }) };
  const staff = { ...index, panelFlags: panelFlags("translator", defaults) };
  const list = (i) => componentRows(i, effectiveSettings({}, "page"), null, draw, null, true, "book").rows.map((r) => r.id);
  assert.equal(workHas(read).agent, false);
  assert.ok(!list(read).includes("agent") && !list(read).includes("agent_ed0"));
  assert.ok(list(staff).includes("agent") && list(staff).includes("agent_ed0"));
});
const oldPanelIds = ["image", "ja", "agent", "human", "v1en", "v1zh", "enorig"];
const earlyPanelIds = ["agent_ed0", "agent_ed1", "agent_ed2"];
const emptyBook = { images: true, agentPages: [], humanPages: [], v1Pages: [] };
const oldAvailability = (work) => oldPanelIds.map((id) => work[id]);
await check("menu at default flags keeps today's list", async () => {
  const { componentRows, effectiveSettings, workHas } = await layout();
  const { panelFlags } = await flags();
  const index = { ...emptyBook, panelFlags: panelFlags("reader", defaults) };
  assert.deepEqual(oldAvailability(workHas(emptyBook)), [true, true, false, false, false, false, false]);
  assert.deepEqual(oldAvailability(workHas(index)), oldAvailability(workHas(emptyBook)));
  const draw = { ids: ["ja"], missing: [], others: [], first: true };
  assert.deepEqual(componentRows(index, effectiveSettings({}, "page"), null, draw, null, true, "book").rows.map((r) => r.id), ["image", "ja"]);
});
await check("staff default menu preserves old availability", async () => {
  const { workHas } = await layout();
  const { panelFlags } = await flags();
  const work = workHas({ ...emptyBook, panelFlags: panelFlags("translator", defaults) });
  assert.deepEqual(oldAvailability(work), oldAvailability(workHas(emptyBook)));
  assert.deepEqual(earlyPanelIds.map((id) => work[id]), [true, true, true]);
});
await check("Reader default menu includes present translations", async () => {
  const { workHas } = await layout();
  const { panelFlags } = await flags();
  const work = workHas({ ...emptyBook, agentPages: [1], humanPages: [1], v1Pages: [1], panelFlags: panelFlags("reader", defaults) });
  assert.deepEqual([work.agent, work.human, work.v1en, work.v1zh], [true, true, true, true]);
});

const ts = { after_program_step: { lines: [{ item_id: "ts3/L03", text: "甲。", reading_order: 1 }, { item_id: "ts3/L08", text: "乙。", reading_order: 2 }] } };
const ed = (...lines) => ({ after_program_step: { lines } });
const piece = (ref, text, order, ...more) => ({ item_id: "ed0/L08", ja_refs: [ref, ...more], text, order });
const align = async (...lines) => (await stages()).stageRows("book/p001", ts, ed(...lines));
await check("align by refs", async () => assert.deepEqual(await align(piece("ts0/L07", "second", 2, "ts0/L03"), piece("ts0/L03", "first", 1)), [{ key: "book/p001/ts3/L03-L03", text: "first second", aligned: true }]));
await check("nearest earlier", async () => assert.deepEqual(await align(piece("ts0/L07", "between", 2), piece("ts0/L01", "before", 1)), [{ key: "book/p001/ts3/L03-L03", text: "before between", aligned: true }]));
await check("exact twin", async () => assert.deepEqual(await align(piece("ts1/L08", "twin", 1)), [{ key: "book/p001/ts3/L08-L08", text: "twin" }]));
await check("first ED_0 reference needs no note", async () => assert.deepEqual(await align(piece("ts0/L03", "x", 1)), [{ key: "book/p001/ts3/L03-L03", text: "x" }]));
await check("empty stage", async () => assert.equal(await align(), null));
await check("stage model result", async () => assert.deepEqual((await stages()).stageRows("book/p001", ts, { after_program_step: { lines: [] }, model_result: { lines: [piece("ts3/L08", "fallback", 1)] } }), [{ key: "book/p001/ts3/L08-L08", text: "fallback" }]));
// Unit VW178: a page of titles and captions has no TS_3 line. The ED lines of such a page have no line group. TS_3 model_result has no item IDs and is never the TS side.
const titlesOnly = { after_program_step: { lines: [], block_title: [{ item_id: "ts3/T01", text: "題", reading_order: 1 }] }, model_result: { lines: [], block_title: [{ text: "題", reading_order: 1 }] } };
await check("caption page has no stage rows", async () => assert.equal((await stages()).stageRows("book/p230", titlesOnly, ed(piece("ts1/C01", "caption", 1))), null));
await check("TS_3 model result without item IDs gives no rows and no error", async () => assert.equal((await stages()).stageRows("book/p230", { after_program_step: { lines: [] }, model_result: { lines: [{ text: "甲。", reading_order: 1 }] } }, ed(piece("ts1/L01", "x", 1))), null));

const examples = [
  ["left_foot_full", "p010", "20261121T151356Z-r41"], ["left_foot_full", "p040", "20261123T051430Z-r41"],
  ["men_full", "p010", "20261205T184548Z-r41"], ["men_full", "p014", "20261205T230855Z-r41"],
  ["zen_living_full", "p009", "20261213T074106Z-r41"], ["lifelong_full", "p011", "20261209T011252Z-r41"],
];
const realRoot = process.env.VW175_RUN_ROOT ?? "/Users/nghiango-mbp/git_repo/git_upload/reimplementation-folder/kendo-translation-translator";
const partOf = (json) => json?.after_program_step?.lines?.length ? json.after_program_step : json?.model_result ?? json?.after_program_step;
const suffix = (id) => id.slice(id.lastIndexOf("/") + 1);
const number = (id) => Number(/^L(\d+)$/i.exec(suffix(id))?.[1] ?? NaN);
let zero = 0, noTwin = 0, different = 0;
for (const [book, page, run] of examples) await check(`real rows ${book}/${page}`, async () => {
  const { sentenceGroups, groupKey, pyStrip } = await import("../lib/htv-groups.ts");
  const root = path.join(realRoot, "data/pilot-run", `${book}_${page}`, run, "results");
  const read = (name) => {
    try { return JSON.parse(readFileSync(path.join(root, `${name}.json`), "utf8")); }
    catch (e) { if (e.code === "ENOENT") return null; throw e; }
  };
  const ts3 = read("TS_3");
  const groups = sentenceGroups(ts3.after_program_step);
  const all = groups.map((g) => g.ts_ids);
  const { stageRows } = await stages();
  const metrics = [];
  for (const n of [0, 1, 2]) {
    const edn = read(`ED_${n}`), p = partOf(edn), tsn = partOf(read(`TS_${n}`));
    const actual = stageRows(`${book}/${page}`, ts3, edn);
    let misses = 0, pieces = 0;
    if (!p?.lines?.length) {
      zero++;
      assert.equal(actual, null);
      metrics.push(`ED_${n}: 0 lines, 0 rows, 0 without twin, 0 aligned rows`);
      continue;
    }
    if (tsn?.lines && JSON.stringify(tsn.lines.map((r) => r.text)) !== JSON.stringify(ts3.after_program_step.lines.map((r) => r.text))) different++;
    const expected = groups.map(() => []);
    const moved = new Set();
    for (const part of ["lines", "block_title"]) {
      (p[part] ?? []).forEach((item, i) => {
        const text = pyStrip(item.text ?? "");
        if (!text) return;
        const refs = item.ja_refs ?? [];
        const candidates = refs.map((ref) => groups.findIndex((g) => g.part === part && g.ts_ids.some((id) => suffix(id) === suffix(ref))));
        const hit = candidates.findIndex((idx) => idx !== -1);
        let idx = candidates[hit];
        if (hit === -1) {
          if (part === "block_title") return;
          misses++;
          let best = -Infinity;
          idx = 0;
          all.forEach((ids, j) => {
            if (groups[j].part !== "lines") return;
            for (const id of ids) {
              const num = number(id);
              if (num < number(refs[0] ?? "") && num > best) { best = num; idx = j; }
            }
          });
        }
        if (hit !== 0) moved.add(idx);
        expected[idx].push([Number(item.order ?? 1e6), i, text]);
        if (part === "lines") pieces++;
      });
    }
    const rows = expected.flatMap((parts, i) => parts.length ? [{ key: groupKey(`${book}/${page}`, groups[i]),
      text: parts.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((r) => r[2]).join(" "), ...(moved.has(i) ? { aligned: true } : {}) }] : []);
    assert.deepEqual(actual, rows);
    assert.equal(pieces, p.lines.filter((r) => pyStrip(r.text ?? "")).length);
    noTwin += misses;
    metrics.push(`ED_${n}: ${pieces} lines, ${rows.length} rows, ${misses} without twin, ${actual.filter((row) => row.aligned).length} aligned rows`);
  }
  console.log(`${book}/${page} ${run} | ${metrics.join(" | ")}`);
});
await check("real row coverage", () => assert.ok(zero && noTwin && different));
// Unit VW178: the S2 dry run of kodass200_full stopped on these 4 caption pages (TypeError in shortId). Each ED_0 to ED_2 gives null and no error.
await check("real caption pages kodass200_full p230 to p233", async () => {
  const { stageRows } = await stages();
  const read = (dir, name) => JSON.parse(readFileSync(path.join(dir, `${name}.json`), "utf8"));
  for (const [page, run] of [["p230", "20261212T110453Z-r41"], ["p231", "20261212T114315Z-r41"], ["p232", "20261212T120734Z-r41"], ["p233", "20261212T123126Z-r41"]]) {
    const dir = path.join(realRoot, "data/pilot-run", `kodass200_full_${page}`, run, "results");
    const ts3 = read(dir, "TS_3");
    for (const n of [0, 1, 2]) assert.equal(stageRows(`kodass200_full/${page}`, ts3, read(dir, `ED_${n}`)), null, `${page} ED_${n}`);
  }
});

await check("reader API uses effective role", () => assert.match(code("app/api/read/page/route.ts"), /loadReaderPages\([^\n]+g\.user\.role/));
await check("server page reuses flags", () => assert.match(code("app/read/[slug]/page.tsx"), /loadReaderPages\([^\n]+index\.panelFlags/));
await check("Admin PUT guard", () => assert.match(code("app/api/admin/book-flags/route.ts"), /guard\(req, \{ mutating: true, admin: true \}\)/));
await check("Admin actor", () => assert.match(code("app/api/admin/book-flags/route.ts"), /saveBookFlag\(g\.token, book, flag, value, g\.user\.id\)/));
await check("ten controls", async () => {
  const { BOOK_FLAG_KEYS } = await flags();
  assert.deepEqual(BOOK_FLAG_KEYS, Object.keys(defaults));
  assert.match(code("components/BookFlagCard.tsx"), /BOOK_FLAG_KEYS\.map/);
});
await check("Admin words and links", () => {
  const card = code("components/BookFlagCard.tsx");
  for (const word of ["What Readers see", "On for Readers", "Off for Readers", "no page has it yet", "Not available", "Open as a Reader", "aria-pressed", "flex-wrap"]) assert.ok(card.includes(word), word);
  assert.match(code("components/LiveAdminBooks.tsx"), /\/admin\/books\//);
});

const book = "fixture_book", pageId = `${book}/p001`, rowKey = `${pageId}/ts3/L01-L01`;
const people = { r: "reader", t: "translator", a: "admin" };
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
function signIn(id, as) {
  jar.clear();
  if (id) jar.set("htv_token", `${b64({ alg: "HS256" })}.${b64({ id, exp: Math.floor(Date.now() / 1000) + 3600 })}.fixture`);
  if (as) jar.set("htv_view_as", as);
}

const initialRecord = { id: "flag", book, updated: "2026-12-14 16:05:06.000Z", expand: { updated_by: { name: "Fixture Admin" } }, ...defaults };
const readerRecord = { page_id: pageId, item_id: book, n: 1, run_id: "run", agree: [rowKey],
  extras: [{ kind: "line_caption", ja: "日本語", en: "Hidden ED3 caption" }], rows: [{ key: rowKey, ja: "日本語", ed3: "Hidden ED3 text" }] };
const stageRecords = [0, 1, 2].map((n) => ({ page_id: pageId, stage: `ed${n}`, run_id: "run", rows: [{ key: rowKey, text: `ED${n} text` }], extras: [] }));
let flagRecord = null, flagFailure = false, writeFailure = false;
let countFixture = false, unavailableCount = "";
const seen = [];
process.env.VIEWER_CONFIG = path.join(unit, "tmp/no-vw175-config.json");
process.env.VIEWER_RUN_SOURCE = "pocketbase";
process.env.VIEWER_POCKETBASE_URL = "http://127.0.0.1:8092";
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(input), method = options?.method ?? "GET";
  assert.equal(url.origin, "http://127.0.0.1:8092");
  const segs = url.pathname.split("/"), col = segs[3];
  const body = options?.body ? JSON.parse(options.body) : null;
  seen.push({ col, method, body, filter: url.searchParams.get("filter") });
  const list = (items = []) => Response.json({ items, totalPages: 1 });
  if (col === "users") return Response.json({ id: segs[5], role: people[segs[5]], name: "Fixture Admin", approved: true });
  if (col === "catalog_items") return list([{ item_id: book, kind: "book", title_en: "Fixture book", pages: 1 }]);
  if (countFixture) {
    const next = `${book}/p002`, other = `${book}_other/p001`;
    if (col === unavailableCount) return Response.json({}, { status: 503 });
    if (col === "reader_pages") return list([readerRecord, readerRecord, { ...readerRecord, n: 2, page_id: next, run_id: "web-ja" }]);
    if (col === "reader_versions") return list([{ page_id: next }, { page_id: next }, { page_id: other }]);
    if (col === "reader_page_stages") return list([...stageRecords, stageRecords[0], { page_id: other, stage: "ed0" }]);
    if (col === "v1_placeholders") return list([{ page_id: next }, { page_id: next }, { page_id: other }]);
  }
  if (col === "reader_pages") return list([readerRecord]);
  if (col === "reader_versions") return list([{ page_id: pageId, rows: [{ key: rowKey, agree: true, ed3Text: "Hidden ED3 copy" }] }]);
  if (col === "reader_page_stages") return list(stageRecords.filter((r) => (url.searchParams.get("filter") ?? "").includes(r.stage)));
  if (col === "book_flags") {
    if (flagFailure || (writeFailure && method !== "GET")) return Response.json({}, { status: 503 });
    if (method !== "GET") {
      flagRecord = { ...initialRecord, ...flagRecord, ...body };
      return Response.json(flagRecord);
    }
    return list(flagRecord ? [flagRecord] : []);
  }
  return list();
};
const pb = () => import("../lib/pb.ts");
const reader = () => import("../lib/reader-data.ts");
const readerApi = () => import("../app/api/read/page/route.ts");
const adminApi = () => import("../app/api/admin/book-flags/route.ts");
const adminPath = `http://viewer.invalid/api/admin/book-flags?book=${book}`;
const put = (body) => new Request(adminPath, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const requestPage = () => new Request(`http://viewer.invalid/api/read/page?ids=${pageId}`);

try {
  await check("missing flag defaults", async () => {
    flagRecord = null;
    assert.deepEqual(await (await pb()).readBookFlags("fixture", book), defaults);
  });
  await check("failed flag defaults", async () => {
    flagFailure = true;
    try { assert.deepEqual(await (await pb()).readBookFlags("fixture", book), defaults); }
    finally { flagFailure = false; }
  });
  await check("no default stage read", async () => {
    flagRecord = null;
    seen.length = 0;
    const pages = await (await reader()).loadReaderPages("fixture", book, [1], 3, "reader");
    assert.equal(seen.filter((r) => r.col === "book_flags").length, 1);
    assert.equal(seen.filter((r) => r.col === "reader_page_stages").length, 0);
    assert.equal(pages[0].rows[0].agent.text, "Hidden ED3 text");
  });
  await check("Reader stage and staff stage", async () => {
    flagRecord = { ...initialRecord, ed1: true };
    const { loadReaderPages } = await reader();
    seen.length = 0;
    const [data] = await loadReaderPages("fixture", book, [1], 3, "reader");
    assert.deepEqual(Object.keys(data.stages), ["ed1"]);
    assert.deepEqual(data.stages.ed1.rows, [{ key: rowKey, text: "ED1 text" }]);
    assert.equal(seen.filter((r) => r.col === "reader_page_stages").length, 1);
    for (const role of ["translator", "admin"]) {
      const [staff] = await loadReaderPages("fixture", book, [1], 3, role);
      assert.deepEqual(Object.keys(staff.stages), ["ed0", "ed1", "ed2"]);
    }
  });
  await check("hidden ED3 API payload", async () => {
    flagRecord = { ...initialRecord, ed3: false };
    for (const [id, as] of [["r"], ["a", "reader"], ["a"]]) {
      signIn(id, as);
      const response = await (await readerApi()).GET(requestPage());
      assert.equal(response.status, 200);
      const payload = await response.text();
      assert.equal(payload.includes("Hidden ED3"), id === "a" && !as);
      assert.ok(payload.includes("日本語"));
    }
    signIn();
  });
  await check("view link API follows Reader flags", async () => {
    flagRecord = { ...initialRecord, ed3: false, ed1: true };
    signIn();
    jar.set("htv_link", "x".repeat(43));
    try {
      const response = await (await readerApi()).GET(requestPage());
      assert.equal(response.status, 200);
      const text = await response.text();
      assert.match(text, /ED1 text/);
      assert.doesNotMatch(text, /Hidden ED3|ED0 text|ED2 text/);
    } finally { signIn(); }
  });
  await check("server and offline payload use flags", async () => {
    assert.match(code("lib/offline-copy-server.ts"), /loadReaderPages\([^\n]+index\.panelFlags/);
    const policy = { ...defaults, ed3: false, image: false };
    flagRecord = { ...initialRecord, ...policy };
    const data = await (await reader()).loadReaderPages("fixture", book, [1], 3, policy);
    assert.doesNotMatch(JSON.stringify(data), /Hidden ED3/);
    const image = await (await import("../lib/offline-copy-server.ts")).offlineImage({ token: "fixture", user: { role: "reader" } }, book, "p001");
    assert.equal(image.status, 404);
  });
  await check("search payload uses flags", async () => {
    flagRecord = { ...initialRecord, ed3: false };
    const { loadBookSearch, loadSearch } = await import("../lib/search-data.ts");
    const user = { role: "reader", approved: true };
    const all = await loadSearch("fixture", user, "Hidden ED3", "pages", 1);
    assert.equal(all.counts.pages, 0);
    assert.equal((await loadBookSearch("fixture", user, book, "Hidden ED3")).total, 0);
    assert.equal((await loadBookSearch("fixture", user, book, "日本語")).total, 2);
  });
  await check("Admin route role denials", async () => {
    const { PUT } = await adminApi();
    const body = { book, flag: "ed0", value: true };
    for (const [id, as, status] of [[null, null, 401], ["r", null, 403], ["a", "reader", 403], ["t", null, 403]]) {
      signIn(id, as);
      assert.equal((await PUT(put(body))).status, status);
    }
    signIn();
  });
  await check("Admin counts distinct pages and failed reads stay unknown", async () => {
    const { bookFlagCounts } = await pb();
    countFixture = true;
    try {
      assert.deepEqual(await bookFlagCounts("fixture", book), {
        total: 2, counts: { ed0: 1, ed1: 1, ed2: 1, ed3: 1, human: 1, placeholder: 1, ts0: 0, ts1: 0, ts2: 0 },
      });
      unavailableCount = "reader_versions";
      const outcome = await bookFlagCounts("fixture", book);
      assert.equal(outcome.total, null);
      assert.equal(outcome.counts.human, null);
      assert.equal(outcome.counts.ed3, 1);
    } finally { countFixture = false; unavailableCount = ""; }
  });
  await check("Admin creates and patches flags", async () => {
    const { GET, PUT } = await adminApi();
    signIn("a");
    flagRecord = null;
    seen.length = 0;
    const noChange = await (await GET(new Request(adminPath))).json();
    assert.equal(noChange.lastChange, "No change yet. Readers see the defaults.");
    assert.equal((await PUT(put({ book, flag: "ed0", value: "yes" }))).status, 400);
    const first = await PUT(put({ book, flag: "ed0", value: true }));
    assert.equal(first.status, 200);
    assert.equal((await first.json()).lastChange, "Last change: Fixture Admin on 2026-12-14 08:05:06 PST");
    assert.deepEqual(seen.find((r) => r.method === "POST").body, { book, ...defaults, ed0: true, updated_by: "a" });
    assert.equal((await PUT(put({ book, flag: "image", value: false }))).status, 200);
    assert.deepEqual(seen.find((r) => r.method === "PATCH").body, { image: false, updated_by: "a" });
    writeFailure = true;
    try {
      const failure = await PUT(put({ book, flag: "ed0", value: false }));
      assert.equal(failure.status, 503);
      assert.match((await failure.json()).error, /Could not save what Readers see/);
    } finally { writeFailure = false; signIn(); }
  });
  await check("Admin static markup", async () => {
    const req = createRequire(path.join(app, "package.json"));
    const { createElement } = req("react");
    const { renderToStaticMarkup } = req("react-dom/server");
    const { default: Card } = await import("../components/BookFlagCard.tsx");
    const initial = { flags: defaults, lastChange: "No change yet. Readers see the defaults." };
    const html = renderToStaticMarkup(createElement(Card, { book, initial, total: 5, counts: { ed0: 0, ed3: 3 } }));
    const buttons = [...html.matchAll(/<button[^>]*>.*?<\/button>/g)].map((m) => m[0]);
    assert.equal(buttons.length, 10);
    ["ED_0", "ED_1", "ED_2", "ED_3", "Placeholder", "Image", "Human version", "TS_0", "TS_1", "TS_2"].forEach((label, i) => assert.match(buttons[i], new RegExp(label)));
    assert.match(buttons[0], /0 of 5 pages.*Off for Readers.*no page has it yet/);
    assert.doesNotMatch(buttons[0], /\bdisabled=/);
    assert.match(buttons[1], /Not available/);
    assert.match(buttons[3], /3 of 5 pages.*On for Readers/);
    assert.match(html, /No change yet.*href="\/read\/fixture_book"[^>]*>Open as a Reader/);
  });
} finally {
  globalThis.fetch = originalFetch;
}
await check("route scope", () => {
  const probe = (dir, rel = "") => Object.fromEntries(readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const key = path.join(rel, e.name), file = path.join(dir, e.name);
    return e.isDirectory() ? Object.entries(probe(file, key)) : [[key, createHash("sha256").update(readFileSync(file)).digest("hex")]];
  }));
  const before = probe(path.join(unit, "archive/app/api"));
  const after = probe(path.join(app, "app/api"));
  delete before["read/page/route.ts"];
  delete after["read/page/route.ts"];
  delete after["admin/book-flags/route.ts"];
  assert.deepEqual(after, Object.fromEntries(Object.entries(before).map(([file, hash]) => [file, file === "read/image-en/[slug]/[page]/route.ts" ? "58ece472d0fda9d9f607df8923f1a55d1e179f84b52605ff5d597691c2f80a0a" : hash])));
});
console.log(`${passes} passed, ${failures} failed`);
process.exitCode = failures || !passes ? 1 : 0;
