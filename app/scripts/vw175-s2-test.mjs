import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("../", import.meta.url));
const unit = await realpath(process.env.VW175_UNIT ?? ".");
const tmp = await realpath(process.env.TMPDIR);
assert.ok(tmp.startsWith(`${unit}/tmp`));
const dir = await mkdtemp(join(tmp, "vw175-s2-"));
const runId = "20261104T081500Z", book = "fixture_book", neighbor = "fixture_book_next", page = `${book}/p001`;
const remove = `${book}/p002`, keep = `${neighbor}/p002`, pilot = `pilot-run/${book}_p001/${runId}`;
const stageCol = "reader_page_stages";
const entry = (id, page_id, item_id) => ({ id, page_id, item_id, n: 2, run_id: "old" });
const stage = (id, page_id, name = "ed0") => ({ id, page_id, stage: name, run_id: "old", rows: [], extras: [] });
const state = {
  reader_pages: [entry("drop-page", remove, book), entry("keep-page", keep, neighbor)],
  [stageCol]: [stage("drop-stage", remove), stage("keep-stage", keep), stage("update-stage", page, "ed2")],
};
const fields = { page_runs: ["started_utc", "status", "snapshot", "finished"], catalog_items: ["translated", "placement"], reader_pages: ["search_ja", "search_en"], own_translations: ["facts"] };
const writes = [];
let idCount = 0;
const server = createServer(async (req, res) => {
  const [col, type, id] = new URL(req.url, "http://127.0.0.1").pathname.split("/").slice(3);
  const reply = (status, body) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
  if (type === "auth-with-password") return reply(200, { token: "test-token" });
  if (type !== "records") return reply(200, { fields: (fields[col] ?? []).map((name) => ({ name })) });
  const rows = (state[col] ??= []);
  if (req.method === "GET") return reply(200, { totalPages: 1, items: rows });
  let text = "";
  for await (const chunk of req) text += chunk;
  const body = text ? JSON.parse(text) : {};
  const index = rows.findIndex((r) => r.id === id);
  writes.push({ method: req.method, col, id, body });
  if (req.method === "POST") { const row = { ...body, id: `new-${++idCount}` }; rows.push(row); return reply(200, row); }
  if (index < 0) return reply(404, {});
  if (req.method === "PATCH") return reply(200, (rows[index] = { ...rows[index], ...body }));
  if (req.method === "DELETE") { rows.splice(index, 1); return reply(200, {}); }
  return reply(405, {});
});
const run = (apply) => new Promise((resolve, reject) => {
  writes.length = 0;
  const args = [join(app, "scripts/sync-runs.mjs"), "--url", "http://127.0.0.1:8092", "--superuser", ["fixture", "example.invalid"].join("@"), "--data", dir, "--v1-dir", join(dir, "v1"), "--book", book];
  if (apply) args.push("--apply");
  const child = spawn(process.execPath, args, { cwd: app, env: { PATH: process.env.PATH, TMPDIR: tmp, LANG: "C" }, stdio: ["pipe", "pipe", "pipe"], timeout: 15000 });
  let out = "", err = "";
  child.stdout.on("data", (chunk) => { out += chunk; });
  child.stderr.on("data", (chunk) => { err += chunk; });
  child.on("error", reject);
  child.on("close", (status) => resolve({ status, out, err }));
  child.stdin.on("error", (e) => { if (e.code !== "EPIPE") reject(e); });
  child.stdin.end("fixture-password\n");
});
const save = async (rel, data) => {
  const file = join(dir, rel);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data));
};
let passed = 0, failed = 0;
async function check(name, fn) {
  if (process.env.VW175_CHECK && process.env.VW175_CHECK !== name) return;
  try { await fn(); passed++; console.log(`PASS ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); }
}
try {
  const ja = { item_id: "ts3/L03", text: "甲。", reading_order: 1 };
  const ed = (text) => ({ lines: [{ item_id: "ed/L09", ja_refs: [ja.item_id], text, order: 1 }] });
  await save(`${pilot}/results/TS_3.json`, { after_program_step: { lines: [ja] } });
  await save(`${pilot}/results/ED_3.json`, { after_program_step: ed("ED3") });
  await save(`${pilot}/results/ED_0.json`, { after_program_step: ed("ED0") });
  await save(`${pilot}/results/ED_2.json`, { model_result: ed("ED2") });
  await save(`${pilot}/summary.json`, { qa: { QA_3: { verdict: "PASS" } } });
  await save(`book-store/${book}/status.json`, { run_id: "2026-11-04T00:15:00-08:00" });
  await save(`book-store/${book}/pages/p001.json`, { page_id: page, accepted: true, verdict: "PASS", folder: pilot });
  state.reader_opens = [{ source: "book-store", book, run_id: "20261104T001500-0800" }];
  state.run_marks = [{ page_id: page, run_id: runId }];
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(8092, "127.0.0.1", resolve); });
  const dry = await run(false);
  assert.equal(dry.status, 0, dry.err);
  await check("S2 dry stage plan", () => {
    assert.equal(writes.length, 0);
    assert.match(dry.out, /reader_stages\n  to create: 1/);
    for (const label of [`${page} ED_0`, `${page} ED_2`, `${page} ED_1: no lines`, `${remove} ed0`]) assert.ok(dry.out.includes(label), label);
  });
  await save(`${pilot}/results/ED_1.json`, { after_program_step: { lines: [] } });
  await rm(join(dir, `${pilot}/results/ED_2.json`));
  const missing = await run(false);
  assert.equal(missing.status, 0, missing.err);
  await check("S2 skips empty and missing files", () => {
    assert.match(missing.out, /ED_1: no lines/);
    assert.match(missing.out, /ED_2: no lines/);
    assert.equal(writes.length, 0);
  });
  await save(`${pilot}/results/ED_2.json`, { model_result: ed("ED2") });
  const applied = await run(true);
  assert.equal(applied.status, 0, applied.err);
  await check("S2 creates and updates stages", () => {
    assert.deepEqual(writes.filter((w) => w.col === stageCol && w.method !== "DELETE").map((w) => [w.method, w.body.stage, w.body.run_id, w.body.rows[0].text]), [["POST", "ed0", runId, "ED0"], ["PATCH", "ed2", runId, "ED2"]]);
    assert.ok(applied.out.includes(`${page} ED_1: no lines`));
  });
  await check("S2 scoped stage cleanup", () => {
    const deleted = writes.filter((w) => w.method === "DELETE").map((w) => [w.col, w.id]);
    assert.deepEqual(deleted, [["reader_pages", "drop-page"], [stageCol, "drop-stage"]]);
    assert.ok(state[stageCol].some((row) => row.id === "keep-stage"));
  });
  await check("S2 never writes flags", () => assert.ok(!writes.some((w) => w.col === "book_flags")));
  const repeated = await run(true);
  assert.equal(repeated.status, 0, repeated.err);
  await check("S2 stage apply is idempotent", () => {
    assert.deepEqual(writes.filter((w) => w.col === stageCol), []);
    assert.match(repeated.out, /  same: 2/);
  });
} finally {
  await new Promise((resolve) => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
}
console.log(`${passed} passed, ${failed} failed`);
process.exitCode = failed || !passed ? 1 : 0;
