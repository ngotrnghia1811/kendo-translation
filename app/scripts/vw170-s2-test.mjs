// VW170: use two local PocketBase stubs. Send dry runs only.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const host = "127.0.0.1";
const target = `http://${host}:8092`;
const source = `http://${host}:8093`;
const auth = "/api/collections/_superusers/auth-with-password";
const records = (collection) => `/api/collections/${collection}/records`;
const appDir = fileURLToPath(new URL("../", import.meta.url));
const script = join(appDir, "scripts/sync-runs.mjs");
const oldRun = "20261103T081500Z";
const newRun = "20261104T081500Z";
const oldBookRun = "20261103T001500-0800";
const newBookRun = "20261104T001500-0800";
const book = "fixture_book";
const page = `${book}/p001`;
const fields = {
  page_runs: ["started_utc", "status", "snapshot", "finished"],
  catalog_items: ["translated", "placement"],
  reader_pages: ["search_ja", "search_en"],
  own_translations: ["facts"],
};

async function fixture(dir) {
  const save = async (rel, value) => {
    const file = join(dir, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(value));
  };
  for (const [run, bookDir, day] of [[oldRun, `archive/${oldBookRun}/`, "03"], [newRun, "", "04"]]) {
    const pilot = `pilot-run/${book}_p001/${run}`;
    await save(`${pilot}/summary.json`, { qa: { QA_3: { verdict: "PASS" } } });
    await save(`${pilot}/results/TS_3.json`, {});
    await save(`${pilot}/results/ED_3.json`, {});
    const folder = `book-store/${book}/${bookDir}`;
    await save(`${folder}status.json`, { run_id: `2026-11-${day}T00:15:00-08:00` });
    await save(`${folder}pages/p001.json`, { page_id: page, accepted: true, verdict: "PASS", folder: pilot });
  }
}

function checkSourceCalls(calls) {
  assert.deepEqual(calls.filter(({ method }) => method === "POST"), [{ method: "POST", path: auth }]);
  assert.deepEqual(calls[0], { method: "POST", path: auth });
  for (const call of calls.slice(1)) assert.equal(call.method, "GET");
}

export async function testS2(check = null) {
  const tmp = await realpath(process.env.TMPDIR);
  assert.doesNotMatch(tmp, /^\/(?:private\/)?tmp(?:\/|$)/, "Use the unit folder, not /tmp");
  const dir = await mkdtemp(join(tmp, "vw170-s2-"));
  await fixture(dir);
  const runCheck = check ?? (async (name, fn) => { await fn(); console.log(`PASS  ${name}`); });
  const admins = ["target@example.invalid", "source@example.invalid"];
  const values = Array.from({ length: 4 }, () => randomBytes(24).toString("hex"));
  const [targetPass, sourcePass, targetToken, sourceToken] = values;
  const calls = [[], []];
  const authFailures = [false, false];
  let sourceRedirect = false;
  let targetMissing = "";
  let echoFailure = false;
  const openRows = (runIds) => runIds.map((run_id) => ({ source: "book-store", book, run_id }));
  const reply = (res, code, value) => res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(value));
  const serve = (i) => createServer(async (req, res) => {
    const { method, url: path } = req;
    calls[i].push({ method, path });
    const token = i ? sourceToken : targetToken;
    if (method === "POST" && path === auth) {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { identity, password } = JSON.parse(body);
      if (identity !== admins[i] || password !== values[i] || req.headers.authorization) {
        authFailures[i] = true;
        return reply(res, 401, {});
      }
      if (i && sourceRedirect) return res.writeHead(307, { Location: `${target}${auth}` }).end();
      if (i && echoFailure) return reply(res, 400, { message: password, data: { token: { message: token } } });
      return reply(res, 200, { token });
    }
    if (method !== "GET" || req.headers.authorization !== token) return reply(res, 405, {});
    const pathname = path.split("?")[0];
    const [, , , collection, type] = pathname.split("/");
    if (!i && collection === targetMissing) return reply(res, 404, {});
    if (type !== "records") return reply(res, 200, { fields: (fields[collection] ?? []).map((name) => ({ name })) });
    const items = collection === "reader_opens" ? openRows(i ? [oldBookRun, newBookRun] : [newBookRun])
      : collection === "run_marks" ? [{ page_id: page, run_id: i ? oldRun : newRun }] : [];
    return reply(res, 200, { totalPages: 1, items });
  });
  const servers = [serve(0), serve(1)];
  const start = (server, port) => new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  const normalArgs = ["--url", target, "--superuser", admins[0], "--data", dir, "--v1-dir", join(dir, "v1")];
  const fromSource = ["--opens-from", source, "--opens-superuser", admins[1]];
  const run = (extra = [], { env = {}, input = targetPass, args = normalArgs } = {}) => new Promise((resolve, reject) => {
    calls.forEach((rows) => { rows.length = 0; });
    authFailures.fill(false);
    const child = spawn(process.execPath, [script, ...args, ...extra], {
      cwd: appDir, env: { PATH: process.env.PATH, TMPDIR: tmp, LANG: "C", ...env },
      stdio: ["pipe", "pipe", "pipe"], timeout: 15000,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (data) => { stdout += data; });
    child.stderr.on("data", (data) => { stderr += data; });
    child.stdin.on("error", (error) => { if (error.code !== "EPIPE") reject(error); });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
    child.stdin.end(`${input}\n`);
  });
  const both = () => ({ input: `${targetPass}\n${sourcePass}` });
  let basePlan;
  let sourcePlan;
  try {
    await start(servers[0], 8092);
    await start(servers[1], 8093);
    if (!check) console.log(`Local HTTP fixture PID ${process.pid} on ports 8092 and 8093`);
    await runCheck("S2 keeps the same dry-run plan without the flags", async () => {
      const r = await run();
      assert.equal(r.status, 0);
      assert.equal(calls[1].length, 0);
      assert.ok(r.stdout.includes(`reader_pages | ${page} | ${newRun} | run mark (open) |`));
      basePlan = r.stdout;
      const bytes = r.stdout.replaceAll(dir, "<data>");
      const hash = createHash("sha256").update(bytes).digest("hex");
      assert.equal(hash, "82492615b2c36c92b8b73334e1a2771a7503da0031d646035368d4428e48a58d");
    });
    await runCheck("S2 shows both new options in help", async () => {
      const r = await run(["--help"], { args: [] });
      assert.equal(r.status, 0);
      assert.match(r.stdout, /--opens-from URL/);
      assert.match(r.stdout, /--opens-superuser EMAIL/);
    });
    await runCheck("S2 needs a source email before it calls either server", async () => {
      const r = await run(fromSource.slice(0, 2));
      assert.equal(r.status, 2);
      assert.equal(r.stderr, "Error: Name the source superuser with --opens-superuser EMAIL or the env variable PB_OPENS_SUPERUSER_EMAIL.\n");
      assert.equal(calls[0].length + calls[1].length, 0);
    });
    await runCheck("S2 uses the same HTTP rule for the source URL", async () => {
      const r = await run(["--opens-from", "http://example.invalid", "--opens-superuser", admins[1]]);
      assert.equal(r.status, 2);
      assert.match(r.stderr, /Plain http is only allowed for 127\.0\.0\.1 or localhost\./);
      for (const url of [`http://invalid-userinfo@${host}:8093`, `${source}/other`, `${source}?other=1`, `${source}#other`]) {
        const bad = await run(["--opens-from", url, "--opens-superuser", admins[1]]);
        assert.equal(bad.status, 2);
        assert.match(bad.stderr, /^Error: The opens source URL must name the PocketBase origin/);
        assert.ok(!(bad.stdout + bad.stderr).includes("invalid-userinfo"));
      }
      assert.equal(calls[0].length + calls[1].length, 0);
    });
    await runCheck("S2 refuses a distinct source with offline mode", async () => {
      const r = await run([...fromSource, "--offline"], both());
      assert.equal(r.status, 2);
      assert.equal(r.stderr, "Error: The opens source needs a server connection. Do not use --opens-from with --offline.\n");
      assert.equal(calls[0].length + calls[1].length, 0);
    });
    await runCheck("S2 uses the target alone when both URLs match", async () => {
      const r = await run(["--opens-from", `${target}/`]);
      assert.equal(r.status, 0);
      assert.equal(r.stdout, `The opens source is the target (${target}). S2 uses the target.\n${basePlan}`);
      assert.equal(calls[0].filter(({ method }) => method === "POST").length, 1);
      assert.equal(calls[1].length, 0);
    });
    await runCheck("S2 uses both source lists and ignores both target lists", async () => {
      const r = await run(fromSource, both());
      sourcePlan = r;
      assert.equal(r.status, 0);
      assert.ok(r.stdout.includes(`Opens and run marks come from ${source} (2 opens, 1 marks). The lists of ${target} are not used.`));
      assert.ok(r.stdout.includes(`book runs | ${book} | archive | ${oldBookRun} | open |`));
      assert.ok(r.stdout.includes(`reader_pages | ${page} | ${oldRun} | run mark (open) |`));
      for (const c of ["reader_opens", "run_marks"]) {
        assert.ok(calls[1].some(({ method, path }) => method === "GET" && path.startsWith(`${records(c)}?`)));
        assert.ok(!calls[0].some(({ path }) => path.split("?")[0] === records(c)));
        assert.ok(calls[0].some(({ method, path }) => method === "GET" && path === `/api/collections/${c}`));
      }
      for (const call of calls[0].slice(1)) assert.equal(call.method, "GET");
    });
    await runCheck("S2 sends one exact sign-in POST to the source and only GETs after it", () => {
      checkSourceCalls(calls[1]);
      assert.ok(!authFailures.some(Boolean));
      assert.throws(() => checkSourceCalls([{ method: "POST", path: `${auth}/other` }]));
      assert.throws(() => checkSourceCalls([{ method: "POST", path: auth }, { method: "POST", path: auth }]));
      for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
        assert.throws(() => checkSourceCalls([{ method: "POST", path: auth }, { method, path: records("reader_opens") }]));
      }
    });
    await runCheck("S2 does not expose a fixture password or token", () => {
      assert.ok(sourcePlan);
      assert.ok(values.every((value) => !(sourcePlan.stdout + sourcePlan.stderr).includes(value)), "S2 exposed a fixture credential");
    });
    await runCheck("S2 accepts the source email from the environment", async () => {
      const r = await run(fromSource.slice(0, 2), { ...both(), env: { PB_OPENS_SUPERUSER_EMAIL: admins[1] } });
      assert.equal(r.status, 0);
      checkSourceCalls(calls[1]);
    });
    await runCheck("S2 still requires the target collections", async () => {
      for (const name of ["reader_opens", "run_marks"]) {
        targetMissing = name;
        try {
          const r = await run(fromSource, both());
          assert.notEqual(r.status, 0);
          assert.ok(r.stderr.includes(name));
        } finally { targetMissing = ""; }
      }
    });
    await runCheck("S2 does not follow a source sign-in redirect", async () => {
      sourceRedirect = true;
      try {
        const r = await run(fromSource, both());
        assert.notEqual(r.status, 0);
        assert.equal(calls[0].filter(({ method }) => method === "POST").length, 1);
        checkSourceCalls(calls[1]);
      } finally { sourceRedirect = false; }
    });
    await runCheck("S2 does not print the source sign-in response on error", async () => {
      echoFailure = true;
      try {
        const r = await run(fromSource, both());
        assert.notEqual(r.status, 0);
        assert.ok(r.stderr.includes("Source"));
        assert.ok(values.every((value) => !(r.stdout + r.stderr).includes(value)), "S2 exposed a fixture credential");
        checkSourceCalls(calls[1]);
      } finally { echoFailure = false; }
    });
  } finally {
    await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await testS2();
  console.log("S2 dry-run stubs closed. 13 checks passed.");
}
