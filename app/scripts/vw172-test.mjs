// VW172: check the book-run rules and one local S2 dry-run fixture.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { installTsResolveHook } from "./ts-resolve-hook.mjs";

installTsResolveHook();
const { pointerTakesPage, pickReaderCandidate } = await import("../lib/book-run-rules.ts");
const { passCounts } = await import("../lib/book-runs.ts");
const openRunBody = async (...counts) => (await import("../lib/open-run-text.ts")).openRunBody(...counts);
const app = join(import.meta.dirname, "..");
const src = (file) => readFile(join(app, file), "utf8");
const sha = (body) => createHash("sha256").update(body).digest("hex");
let passed = 0;
let failed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed++;
    console.log(`FAIL  ${name}`);
    console.error(error);
  }
}

const ptr = (accepted, verdict) => ({ accepted, verdict });
await check("Only accepted PASS and FAIL pointers give pages", () => {
  for (const [accepted, verdict, take] of [[true, "PASS", true], [true, "FAIL", true], [false, "PASS", false], [false, "FAIL", false], [true, undefined, false], [true, "UNKNOWN", false], [true, "fail", false], ["true", "PASS", false]]) {
    assert.equal(pointerTakesPage(ptr(accepted, verdict)), take, `${accepted}, ${verdict}`);
  }
});

const newId = "20261104T001500-0800";
const oldId = "20261103T001500-0800";
const cand = (source, pageRunId, bookRunId, verdict, open = true) => ({ source, pageRunId, bookRunId, verdict, open });
const bookFail = cand("book-store", "new-book-page", newId, "FAIL");
const bookPass = cand("book-store", "old-book-page", oldId, "PASS");
const pilotPass = cand("pilot-run", "old-pilot-page", null, "PASS");
const pilotFail = cand("pilot-run", "new-pilot-page", null, "FAIL");
const pick = (books, pilots, mark = null) => pickReaderCandidate(books, pilots, mark, (c) => c.open);

await check("An open book FAIL gives Agent text", () => {
  assert.equal(pick([bookFail], [])?.cand, bookFail);
});
await check("The book choice names the newest open book run", () => {
  assert.equal(pick([bookPass], [])?.why, "newest open book run");
});
await check("An open book FAIL wins over a pilot PASS", () => {
  assert.equal(pick([bookFail], [pilotPass])?.cand, bookFail);
});
await check("A newer open book FAIL wins over an older book PASS", () => {
  for (const books of [[bookPass, bookFail], [bookFail, bookPass]]) assert.equal(pick(books, [])?.cand, bookFail);
});
await check("A closed book run falls back to a pilot PASS", () => {
  assert.deepEqual(pick([{ ...bookFail, open: false }], [pilotPass]), { cand: pilotPass, why: "newest open PASS" });
});
await check("A pilot FAIL alone gives no Agent text", () => {
  assert.equal(pick([], [pilotFail]), null);
});
await check("An open run mark wins over a newer book run", () => {
  assert.deepEqual(pick([bookFail, bookPass], [pilotFail], bookPass.pageRunId), { cand: bookPass, why: "run mark" });
  assert.deepEqual(pick([bookFail], [pilotFail], pilotFail.pageRunId), { cand: pilotFail, why: "run mark" });
});
await check("A book candidate needs a book run ID", () => {
  for (const book of [bookPass, bookFail]) assert.equal(pick([{ ...book, bookRunId: null }], []), null);
});
await check("Counts separate accepted PASS, accepted FAIL and all pointers", () => {
  const pointers = [ptr(true, "PASS"), ptr(true, "PASS"), ptr(true, "FAIL"), ptr(false, "FAIL"), ptr(true, undefined)];
  assert.deepEqual(passCounts({ pointers }), { pass: 2, fail: 1, total: 5 });
});
await check("The Details view keeps both verdict counts", async () => {
  assert.match(await src("lib/book-detail-rules.ts"), /failPages: number/);
  const detail = await src("lib/book-status-details.ts");
  assert.match(detail, /\{ pass, fail, total \} = passCounts\(/);
  assert.match(detail, /failPages: fail/);
});

const close = "You can close the run again.";
await check("The Open dialog says all pages and names both verdict counts", async () => {
  assert.equal(await openRunBody(225, 16, 241), `Readers see the Agent text of all 241 pages after the next S2 run. This counts 225 pages with the verdict PASS and 16 pages with the verdict FAIL. ${close}`);
});
await check("The Open dialog names the partial and other page counts", async () => {
  assert.equal(await openRunBody(2, 1, 4), `Readers see the Agent text of 3 of 4 pages after the next S2 run. This counts 2 pages with the verdict PASS and 1 page with the verdict FAIL. The other pages were not accepted by the run. ${close}`);
  assert.equal(await openRunBody(0, 1, 2), `Readers see the Agent text of 1 of 2 pages after the next S2 run. This counts 1 page with the verdict FAIL. The other pages were not accepted by the run. ${close}`);
  assert.equal(await openRunBody(0, 0, 2), `Readers see the Agent text of 0 of 2 pages after the next S2 run. The other pages were not accepted by the run. ${close}`);
});
await check("The Open dialog names the verdict of one page", async () => {
  for (const [pass, fail, verdict] of [[1, 0, "PASS"], [0, 1, "FAIL"]]) {
    assert.equal(await openRunBody(pass, fail, 1), `Readers see the Agent text of the page after the next S2 run. The page has the verdict ${verdict}. ${close}`);
  }
});
await check("The Open dialog omits a verdict count of zero", async () => {
  for (const [pass, fail, verdict] of [[2, 0, "PASS"], [0, 2, "FAIL"]]) {
    assert.equal(await openRunBody(pass, fail, 2), `Readers see the Agent text of all 2 pages after the next S2 run. All 2 pages have the verdict ${verdict}. ${close}`);
  }
  assert.equal(await openRunBody(0, 0, 0), `Readers see no Agent text after the next S2 run. ${close}`);
});
await check("The Open dialog uses the new text and keeps both titles", async () => {
  const table = await src("components/BookRunsTable.tsx");
  assert.match(table, /import \{ openRunBody \} from "@\/lib\/open-run-text"/);
  assert.match(table, /openBody=\{openRunBody\(ask\.row\.passPages, ask\.row\.failPages, ask\.row\.totalPages\)\}/);
  assert.ok(!table.includes("The number counts the pages with the verdict PASS"));
  for (const verb of ["Open", "Close"]) assert.ok(table.includes(verb + " the run ${ask.row.runText} of ${bookName} to readers?"));
});

await check("S2 gives the book candidate the verdict from its pointer", async () => {
  assert.match(await src("scripts/sync-runs.mjs"), /bookCandsByPage\.get\(p\.pageId\)\.push\(\{[^\n]+verdict: p\.verdict,/);
});

const book = "fixture_book";
const page = (n) => `${book}/p00${n}`;
const runId = (n) => `20261104T08150${n}Z`;
const pilot = (n) => `pilot-run/${book}_p00${n}/${runId(n)}`;
const fields = {
  page_runs: ["started_utc", "status", "snapshot", "finished"],
  catalog_items: ["translated", "placement"],
  reader_pages: ["search_ja", "search_en"],
  own_translations: ["facts"],
};
const host = "127.0.0.1";
const auth = "/api/collections/_superusers/auth-with-password";
const tmp = await realpath(process.env.TMPDIR);
assert.doesNotMatch(tmp, /^\/(?:private\/)?tmp(?:\/|$)/, "Use the unit folder, not /tmp");
const root = await mkdtemp(join(tmp, "vw172-test-"));

async function fixture(dir, missing = false) {
  const save = async (rel, value) => {
    const file = join(dir, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(value));
  };
  const folder = `book-store/${book}`;
  await save(`${folder}/status.json`, { run_id: "2026-11-04T00:15:00-08:00" });
  for (const [n, verdict] of missing ? [[3, "FAIL"], [4, "FAIL"]] : [[1, "PASS"], [2, "FAIL"], [3, "FAIL"]]) {
    if (n !== 4) {
      await save(`${pilot(n)}/summary.json`, { qa: { QA_3: { verdict } } });
      await save(`${pilot(n)}/results/TS_3.json`, {});
      await save(`${pilot(n)}/results/ED_3.json`, {});
    }
    if (n !== 3) await save(`${folder}/pages/p00${n}.json`, { page_id: page(n), accepted: true, verdict, folder: pilot(n) });
  }
}

const admin = ["fixture", "example.invalid"].join("@");
const password = randomBytes(24).toString("hex");
const token = randomBytes(24).toString("hex");
const calls = [];
let opens = [];
let stored = [];
let refused = false;
const server = createServer(async (req, res) => {
  const pathname = req.url.split("?")[0];
  calls.push({ method: req.method, pathname });
  const reply = (status, value) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));
  if (req.method === "POST" && pathname === auth) {
    let body = "";
    for await (const chunk of req) body += chunk;
    const input = JSON.parse(body);
    if (input.identity === admin && input.password === password) return reply(200, { token });
  }
  if (req.method !== "GET" || req.headers.authorization !== token) {
    refused = true;
    return reply(405, {});
  }
  const [, , , collection, type] = pathname.split("/");
  if (type !== "records") return reply(200, { fields: (fields[collection] ?? []).map((name) => ({ name })) });
  const items = collection === "reader_opens" ? opens : collection === "reader_pages" ? stored : [];
  return reply(200, { totalPages: 1, items });
});

function s2(args, input = "") {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(app, "scripts/sync-runs.mjs"), ...args], {
      cwd: app, env: { PATH: process.env.PATH, TMPDIR: tmp, LANG: "C" },
      stdio: ["pipe", "pipe", "pipe"], timeout: 15_000,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (data) => { stdout += data; });
    child.stderr.on("data", (data) => { stderr += data; });
    child.stdin.on("error", (error) => { if (error.code !== "EPIPE") reject(error); });
    child.on("error", reject);
    child.on("close", (status) => {
      for (const value of [admin, password, token]) {
        stdout = stdout.replaceAll(value, "<private>");
        stderr = stderr.replaceAll(value, "<private>");
      }
      resolve({ status, stdout, stderr });
    });
    child.stdin.end(`${input}\n`);
  });
}

const bookOpen = { source: "book-store", book, run_id: newId };
const pilotOpen = { source: "pilot-run", book, run_id: runId(3) };
async function plan(data, openRows, records = []) {
  opens = openRows;
  stored = records;
  calls.length = 0;
  refused = false;
  const { status, stdout, stderr } = await s2(["--url", `http://${host}:8092`, "--superuser", admin, "--data", data, "--v1-dir", join(data, "v1")], password);
  assert.equal(status, 0, stderr);
  assert.equal(refused, false);
  assert.deepEqual(calls[0], { method: "POST", pathname: auth });
  assert.ok(calls.length > 1 && calls.slice(1).every((call) => call.method === "GET"));
  return stdout;
}
const readerRows = (text) => text.split("\n").filter((line) => line.startsWith(`reader_pages | ${book}/`));

try {
  const data = join(root, "data");
  const missing = join(root, "missing");
  await fixture(data);
  await fixture(missing, true);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(8092, host, resolve);
  });
  const opened = await plan(data, [bookOpen, pilotOpen]);
  await check("S2 plans both book pages with the new reason", () => {
    const rows = readerRows(opened);
    assert.deepEqual(rows.map((line) => line.split(" | ").slice(1, 4)), [1, 2].map((n) => [page(n), runId(n), `newest open book run (book run ${newId})`]));
  });
  await check("S2 reports PASS and FAIL in separate columns", () => {
    assert.ok(opened.includes("PASS pages | FAIL pages | other pages"));
    assert.ok(opened.includes(`book runs | ${book} | current | ${newId} | open | 1 | 1 | 0 | 2 | 0 | 0`));
    assert.ok(opened.includes("pages of open book runs that give the Agent text: 2"));
  });
  await check("S2 plans no Agent text from a closed book run or a pilot FAIL", async () => {
    assert.deepEqual(readerRows(await plan(data, [pilotOpen])), []);
  });
  await check("S2 keeps a stored open book FAIL when its folder is absent", async () => {
    const record = { id: "madeuprecord", item_id: book, page_id: page(4), run_id: runId(4) };
    const kept = await plan(missing, [bookOpen], [record]);
    assert.deepEqual(readerRows(kept), []);
    assert.ok(kept.includes("on the server only (kept): 1"));
    assert.ok(kept.includes("PASS or FAIL pointers without a finished page run folder: 1"));
    const closed = await plan(missing, [], [record]);
    assert.ok(closed.includes(`reader_pages | ${page(4)} | ${runId(4)} | remove agent text (run not open)`));
  });
  await check("S2 help names both book verdicts and keeps the pilot rule", async () => {
    const { status, stdout } = await s2(["--help"]);
    assert.equal(status, 0);
    assert.match(stdout, /accepted true and verdict "PASS" or "FAIL"/);
    assert.match(stdout, /newest open pilot run with PASS/);
    assert.match(stdout, /^  --book NAME\s+Sync one exact book slug\./m);
  });
} finally {
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  await rm(root, { recursive: true });
}

await check("All API route hashes match the approved route set with VW175", async () => {
  const rel = "app/api";
  const routes = (await readdir(join(app, rel), { recursive: true })).map((f) => `${rel}/${f}`).filter((f) => /\/route\.[^/]+$/.test(f)).sort();
  assert.equal(routes.length, 66);
  const manifest = await Promise.all(routes.map(async (f) => `${sha(await readFile(join(app, f)))}  app/${f}\n`));
  assert.equal(sha(manifest.join("")), "28eeb5270ef9d77cb67b0442c1abd59c27a97db64a85a835ae0e4152cd6c5945");
});
await check("Unit files add no e-mail address or token literal", async () => {
  const files = ["lib/book-run-rules.ts", "lib/book-runs.ts", "lib/book-detail.ts", "lib/book-detail-rules.ts", "lib/open-run-text.ts", "components/BookRunsTable.tsx", "scripts/sync-runs.mjs", "scripts/vw77e-test.mjs", "scripts/vw110-test.mjs", "scripts/vw170-s2-test.mjs", "scripts/vw172-test.mjs", "scripts/vw172-mutants.mjs"];
  const addresses = [];
  for (const file of files) {
    const text = await src(file);
    for (const [address] of text.matchAll(/[\w.%+-]+@[\w.-]+\.[a-z]{2,}/gi)) addresses.push(`${file}:${address}`);
    assert.ok(!/(?:token|password|api[_-]?key)["']?\s*[:=]\s*["'][\w.-]{16,}["']/i.test(text), `Credential literal in ${file}`);
  }
  assert.equal(sha(addresses.sort().join("\n")), "106a253c555d8e128d26e3900a5526aad45710452da97cb846f134135bd5a9ab");
});

console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
