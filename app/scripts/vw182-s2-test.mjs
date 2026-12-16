import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checker } from "./vw-test-kit.mjs";

const app = fileURLToPath(new URL("../", import.meta.url));
const unit = await realpath(process.env.VW182_UNIT);
const tmp = await realpath(process.env.TMPDIR);
assert.equal(tmp, join(unit, "tmp"));
const dir = await mkdtemp(join(tmp, "vw182-s2-"));
const { check: test, done } = checker();
const book = "fixture_book", runId = "20261104T081500Z", stageCol = "reader_page_stages";
const fields = { page_runs: ["started_utc", "status", "snapshot", "finished"], catalog_items: ["translated", "placement"], reader_pages: ["search_ja", "search_en"], own_translations: ["facts"] };
const state = {
  reader_opens: [{ source: "book-store", book, run_id: "20261104T001500-0800" }], run_marks: [],
  [stageCol]: [{ id: "prior-ts0", page_id: `${book}/p001`, stage: "ts0", run_id: "prior", rows: [], extras: [] }],
};
const calls = [], writes = [];
let id = 0;
const server = createServer(async (req, res) => {
  const [col, type, recordId] = new URL(req.url, "http://127.0.0.1").pathname.split("/").slice(3);
  const send = (status, body) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
  calls.push(col);
  if (type === "auth-with-password") return send(200, { token: "fixture" });
  if (type !== "records") return send(200, { fields: (fields[col] ?? []).map((name) => ({ name })) });
  const rows = (state[col] ??= []);
  if (req.method === "GET") return send(200, { totalPages: 1, items: rows });
  let text = "";
  for await (const chunk of req) text += chunk;
  const body = text ? JSON.parse(text) : {};
  const i = rows.findIndex((r) => r.id === recordId);
  writes.push({ method: req.method, col, body });
  if (req.method === "POST") { const row = { ...body, id: `new-${++id}` }; rows.push(row); return send(200, row); }
  if (i < 0) return send(404, {});
  if (req.method === "PATCH") return send(200, (rows[i] = { ...rows[i], ...body }));
  if (req.method === "DELETE") { rows.splice(i, 1); return send(200, {}); }
  return send(405, {});
});
const run = (apply) => new Promise((resolve, reject) => {
  writes.length = 0;
  const args = [join(app, "scripts/sync-runs.mjs"), "--url", "http://127.0.0.1:8092", "--superuser", ["fixture", "example.invalid"].join("@"), "--data", dir, "--v1-dir", join(dir, "v1"), "--book", book];
  if (apply) args.push("--apply");
  const child = spawn(process.execPath, args, { cwd: app, env: { PATH: process.env.PATH, TMPDIR: tmp, HOME: process.env.HOME, LANG: "C" }, stdio: ["pipe", "pipe", "pipe"], timeout: 15000 });
  let out = "", err = "";
  child.stdout.on("data", (chunk) => { out += chunk; });
  child.stderr.on("data", (chunk) => { err += chunk; });
  child.on("error", reject);
  child.on("close", (status) => resolve({ status, out, err }));
  child.stdin.on("error", (error) => { if (error.code !== "EPIPE") reject(error); });
  child.stdin.end("fixture\n");
});
const save = async (rel, data) => {
  const file = join(dir, rel);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data));
};
const line = (item_id, text, reading_order) => ({ item_id, text, reading_order });
async function fixturePage(p, early) {
  const page = `${book}/${p}`, pilot = `pilot-run/${book}_${p}/${runId}`;
  const ed = (text) => ({ lines: [{ item_id: "ED/L1", ja_refs: ["TS3/L1"], text, order: 1 }] });
  const files = { TS_3: { lines: [line("TS3/L1", "甲。", 1)] }, ED_3: ed("ED3"), ED_0: ed("ED0"), ED_2: ed("ED2"), ...early };
  for (const [stage, value] of Object.entries(files)) await save(`${pilot}/results/${stage}.json`, { after_program_step: value });
  await save(`${pilot}/summary.json`, { qa: { QA_3: { verdict: "PASS" } } });
  await save(`book-store/${book}/pages/${p}.json`, { page_id: page, accepted: true, verdict: "PASS", folder: pilot });
  state.run_marks.push({ page_id: page, run_id: runId });
}

try {
  await save(`book-store/${book}/status.json`, { run_id: "2026-11-04T00:15:00-08:00" });
  await fixturePage("p001", Object.fromEntries([0, 1, 2].map((n) => [`TS_${n}`, {
    lines: [line(`TS${n}/L1`, `TS${n}`, 2)], block_title: [line(`TS${n}/T1`, "題", 1)],
  }])));
  await fixturePage("p002", {
    TS_0: { lines: [], block_title: [line("TS0/T1", "題", 1)] },
    TS_2: { lines: [line("TS2/L1", "大".repeat(1_800_000), 1)] },
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(8092, "127.0.0.1", resolve); });
  const dry = await run(false);
  await test("dry run plans early TS without writes", () => {
    assert.equal(dry.status, 0, dry.err);
    assert.match(dry.out, /reader_stages\n  to create: 6/);
    assert.match(dry.out, /  to update: 1 \(fixture_book\/p001 TS_0\)/);
    for (const n of [0, 1, 2]) assert.ok(dry.out.includes(`${book}/p001 TS_${n}`));
    assert.deepEqual(writes, []);
  });
  const applied = await run(true);
  await test("apply writes all TS stages with own rows and run id", () => {
    assert.equal(applied.status, 0, applied.err);
    assert.deepEqual(writes.filter((w) => w.col === stageCol && /^ts/.test(w.body.stage)).map((w) => [w.method, w.body.stage]), [["PATCH", "ts0"], ["POST", "ts1"], ["POST", "ts2"]]);
    for (const n of [0, 1, 2]) {
      const record = state[stageCol].find((r) => r.page_id === `${book}/p001` && r.stage === `ts${n}`);
      assert.deepEqual(record && [record.run_id, record.rows, record.extras], [runId, [
        { key: `TS${n}/T1`, text: "題", part: "block_title" }, { key: `TS${n}/L1`, text: `TS${n}`, part: "lines" },
      ], []]);
    }
  });
  await test("zero-line TS does not write a record", () => {
    assert.ok(!(state[stageCol] ?? []).some((r) => r.page_id === `${book}/p002` && r.stage === "ts0"));
    assert.ok(applied.out.includes(`${book}/p002 TS_0: no lines`));
  });
  await test("missing TS file is not an error and writes no record", () => {
    assert.equal(applied.status, 0, applied.err);
    assert.ok(!(state[stageCol] ?? []).some((r) => r.page_id === `${book}/p002` && r.stage === "ts1"));
    assert.ok(applied.out.includes(`${book}/p002 TS_1: no lines`));
  });
  await test("TS rows over 5 MB write no record", () => {
    assert.ok(!(state[stageCol] ?? []).some((r) => r.page_id === `${book}/p002` && r.stage === "ts2"));
    assert.match(applied.out, /p002 TS_2: .*5\s*MB/i);
  });
  await test("ED stages and skip counts stay unchanged", () => {
    const ed = (state[stageCol] ?? []).filter((r) => r.stage.startsWith("ed"));
    assert.deepEqual(ed.map((r) => [r.page_id, r.stage, r.run_id, r.rows[0].text, r.rows[0].key]).sort(), ["p001", "p002"].flatMap((p) => [0, 2].map((n) => [`${book}/${p}`, `ed${n}`, runId, `ED${n}`, `${book}/${p}/ts3/L1-L1`])));
    for (const p of ["p001", "p002"]) assert.ok(applied.out.includes(`${book}/${p} ED_1: no lines`));
  });
  const repeat = await run(true);
  await test("second apply leaves all seven stages unchanged", () => {
    assert.equal(repeat.status, 0, repeat.err);
    assert.match(repeat.out, /reader_stages\n(?:.*\n)*?  same: 7/);
    assert.ok(!writes.some((w) => w.col === stageCol));
  });
  await test("S2 never requests book flags", () => assert.ok(!calls.includes("book_flags")));
} finally {
  await new Promise((resolve) => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
}
done();
