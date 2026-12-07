import assert from "node:assert/strict";
import { readFileSync, promises as fs } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import path from "node:path";
import { checker, installAppHooks, jl, madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app, "/monitor/book_issues");
const { loadBookIssues } = await import("../lib/issues-load.ts");

if (process.argv[2] === "--measure") {
  const root = process.argv[3];
  assert.ok(root && process.env.TMPDIR);
  const cfg = path.join(process.env.TMPDIR, "vw145-measure.json");
  await fs.writeFile(cfg, JSON.stringify({ translatorDataDir: root, allowedDataRoots: [await fs.realpath(path.join(root, "pilot-run"))] }));
  process.env.VIEWER_CONFIG = cfg;
  for (let i = 1; i <= 3; i++) {
    const start = performance.now();
    const model = await loadBookIssues("100_practice_full", root);
    console.log(`Run ${i}: ${((performance.now() - start) / 1000).toFixed(3)} s, ${model.callFiles} call files, ${model.totals.tries} tries, ${model.totals.failedTries} failed tries.`);
  }
  process.exit(0);
}

const { issueCause, shortIssueError } = await import("../lib/issues-causes.ts");
const { HISTORY_BATCH, HISTORY_LIMIT, issueHistoryRows, issueStepsHref, issueStepsPage } = await import("../lib/issues-rules.ts");
const { DETAIL_TABS } = await import("../lib/tabs.ts");
const IssuesTab = (await import("../components/IssuesTab.tsx")).default;
const req = createRequire(path.join(app, "package.json"));
const { createElement: h } = req("react");
const { renderToStaticMarkup } = req("react-dom/server");
const read = (p) => readFileSync(path.join(app, p), "utf8");
const { check, done } = checker();
const { root, base, w } = await madeUpRoot("vw145-");
const slug = "book_issues";
const store = `book-store/${slug}`;
const run = (page) => `pilot-run/${slug}_${page}/20260701T012345Z-test`;
const start = "2026-07-01T01:23:45Z";
const address = ["made-up", "example.invalid"].join("@");
const pageText = "Invented page text: the paper lantern walked up the hill.";
const text = `429 Too many requests. ${address}\n${pageText}`;
const cardA = "claude-7f6d8610";
const cardB = "claude-028c2ffe";
const cardC = "claude-aade7ca8";
const model = "claude-sonnet-5-5";
const attempt = (card, error, extra = {}) => ({ card, model: `${card}/${model}`, error, seconds: 2.5, step: 0, tokens: { input: 10, output: 5, reasoning: 2, cache_read: 1, cache_write: 3, text: pageText }, ...extra });
const call = (attempts, extra = {}) => ({ kind: "model", tag: "TL_1", box: "TL_1", ok: true, started_utc: start, attempts, ...extra });

await w(`${store}/status.json`, { state: "stopped", stop_reason: "pause", stop_text: pageText, last_accepted_page: `${slug}/p002` });
await w(`${store}/history.jsonl`, jl([
  { event: "page-done", page: `${slug}/p002`, utc: start },
  { event: "stopped", reason: "forward-failure", text: `invalid JSON, ${pageText}`, utc: "2026-07-01T01:22:00Z" },
  { event: "stopped", reason: "pause", text: `${address} ${pageText}`, after_page: `${slug}/p002`, utc: start },
  { event: "filter-wait-stopped", page: `${slug}/p002`, utc: "2026-07-01T01:30:00Z" },
]));
await w(`${store}/archive/old/history.jsonl`, jl([{ event: "stopped", reason: "ctrl-c", utc: "2026-06-01T00:00:00Z" }]));
await w(`${run("p001")}/calls.jsonl`, jl([
  call([attempt(cardA, text), attempt(cardB, "sign-in expired"), attempt(cardC, null)]),
  call([attempt(cardA, "content filter", { blocked: true, model: "google/antigravity-gemini-4-hydrogen-high" }), attempt(cardA, null, { image_dropped: true, step: 1 })]),
  call([attempt(cardA, "Usage limit reached", { usage_limit: true })], { ok: false, quota_waits: [{ stopped: true }] }),
  call([attempt(cardA, "no JSON object in the reply")], { ok: false, tag: "box-critic.QA_3", box: "QA_3" }),
  call([attempt(cardA, "timeout"), attempt(cardA, null)]),
  call([attempt(cardA, null)], { kind: "voyage", ok: false }),
  call([{ ...attempt(cardA, "unknown"), model: pageText, card: address }]),
  call([{ blocked: true }, { blocked: false }], { ok: false, error: "invalid JSON" }),
  call([attempt(cardA, text)], { started_utc: null }),
]) + "{broken synthetic row\n");
await w(`${run("p001")}/summary.json`, { status: "completed", qa: { QA_3: { verdict: "PASS" } } });
await w(`${run("p002")}/calls.jsonl`, jl(Array.from({ length: 1005 }, (_, i) => call([attempt(cardC, "5-hour limit")], {
  ok: false, box: "TS_0", tag: "TS_0", started_utc: i === 1004 ? "2026-07-01T02:00:01.250Z" : "2026-07-01T00:00:00Z",
}))));
await w(`${run("p002")}/summary.json`, { status: "completed", qa: { QA_3: { verdict: "FAIL" } } });
await w(`${run("p003")}/run.json`, {});
await w(`${run("p004")}/calls.jsonl`, "");
await w(`${run("p004")}/summary.json`, ["invalid summary shape"]);
await w(`pilot-run/${slug}_extra_p001/unrelated/calls.jsonl`, jl([call([attempt(cardA, "429")], { ok: false })]));

if (process.env.VW145_FIXTURES) await fs.cp(root, process.env.VW145_FIXTURES, { recursive: true });
const data = await loadBookIssues(slug, root);
const display = renderToStaticMarkup(h(IssuesTab, { slug, issues: data }));
const group = (cause, card) => data.causes.find((row) => row.cause === cause && row.card === card);
const cases = [
  ["rate limit", "5-hour limit resets at 14:00", "Rate limit"],
  ["sign-in", "HTTP 401. Please sign in again.", "Sign-in expired"],
  ["content filter", "Request blocked by the provider", "Content filter"],
  ["JSON", "no JSON object in the reply", "Invalid JSON"],
  ["quota", "Usage limit reached", "Quota"],
  ["unknown", "Provider process closed unexpectedly", "Other"],
];
for (const [name, input, cause] of cases) await check(`cause: ${name}`, () => assert.equal(issueCause(input), cause));
await check("cause: recorded blocked flag", () => assert.equal(issueCause(null, true), "Content filter"));
await check("cause: recorded usage flag", () => assert.equal(issueCause(null, false, true), "Quota"));
await check("privacy: project an error string", () => assert.equal(shortIssueError("Rate limit", text), "HTTP 429: Too many requests."));
await check("privacy: do not copy unknown text", () => assert.equal(shortIssueError("Other", `${address} ${pageText}`), "The record has no safe error text to show."));
await check("privacy: allow only known cards and model shapes", () => {
  const row = data.history.find((r) => r.cause === "Other" && r.card === null);
  assert.ok(row);
  assert.equal(row.model, null);
  for (const secret of [address, pageText, cardA, cardB, cardC]) assert.ok(!JSON.stringify(data).includes(secret));
});
await check("history: shows the Antigravity model name", () => {
  assert.match(display, /google\/antigravity-gemini-4-hydrogen-high/);
});
await check("book scope: call files and tries", () => assert.deepEqual([data.callFiles, data.totals.calls, data.totals.tries, data.totals.failedTries, data.totals.failedCalls], [3, 1013, 1018, 1015, 1008]));
await check("counts: include rows below the history limit", () => assert.equal(group("Rate limit", "uonlp").failedTries, 1005));
await check("counts: levels separate the box critic", () => assert.deepEqual([data.levels["Level 0"].calls, data.levels["Level 1"].calls, data.levels["Level 3"].calls, data.levels["Box critic"].calls], [1005, 7, 0, 1]));
await check("outcomes: next card failed", () => assert.equal(group("Rate limit", "ngotr").outcomes["Next card failed"], 1));
await check("outcomes: next card ok", () => assert.equal(group("Sign-in expired", "ntngh").outcomes["Next card ok"], 1));
await check("outcomes: fallback", () => assert.equal(group("Content filter", "ngotr").outcomes.Fallback, 1));
await check("outcomes: waited", () => assert.equal(group("Quota", "ngotr").outcomes.Waited, 1));
await check("outcomes: call failed", () => assert.equal(group("Invalid JSON", "ngotr").outcomes["Call failed"], 1));
await check("outcomes: same-card retry", () => assert.equal(group("Other", "ngotr").outcomes["Next try ok"], 1));
await check("history: newest call first", () => assert.equal(data.history[0].epoch, Date.parse("2026-07-01T02:00:01Z") / 1000));
await check("history: sent limit is 1000", () => assert.equal(data.history.length, HISTORY_LIMIT === 1000 ? 1000 : -1));
await check("history: first 200, then 200 more", () => {
  assert.deepEqual([HISTORY_BATCH, issueHistoryRows(data.history, null, false, HISTORY_BATCH).rows.length, issueHistoryRows(data.history, null, false, 2 * HISTORY_BATCH).rows.length], [200, 200, 400]);
  assert.equal((display.match(/data-issue-try="true"/g) ?? []).length, 200);
  assert.match(display, /Show more/);
});
await check("history: cause and failed-call filters", () => {
  const failedByQuota = issueHistoryRows(data.history, "Quota", true, 200);
  assert.deepEqual(failedByQuota.rows.map((r) => r.cause), ["Quota"]);
  assert.equal(issueHistoryRows(data.history, "Sign-in expired", true, 200).rows.length, 0);
  assert.equal(issueHistoryRows(data.history, "Sign-in expired", false, 200).rows.length, 1);
});
await check("history: shows try seconds and all token fields", () => {
  assert.match(display, /2\.5 s/);
  assert.match(display, /Input 10 · Output 5 · Reasoning 2 · Cache read 1 · Cache write 3/);
});
await check("stops: current, earlier, and archived", () => {
  assert.equal(data.currentStop.reason, "Pause");
  assert.equal(data.currentStop.afterPage, "p002");
  assert.deepEqual(data.earlierStops.map((s) => s.reason), ["Content filter", "Forward pass failed", "Interrupted"]);
});
await check("pages: FAIL first", () => assert.deepEqual(data.pages.map((p) => [p.page, p.fail]), [["p002", true], ["p001", false]]));
await check("files: broken lines count, missing calls do not", () => {
  assert.deepEqual(data.fileProblems, [{ file: "calls.jsonl", count: 1 }, { file: "summary.json", count: 1 }]);
  assert.match(display, /Could not read calls\.jsonl\./);
});
await check("display: fixed PST even in July", () => assert.match(display, /2026-06-30 18:00 PST/));
await check("display: four sections and the time limit note", () => {
  for (const label of ["Stops", "Cause and card", "Counts by level", "History", "Pages with an issue", "The records do not give a time for each try."]) assert.ok(display.includes(label), label);
});
await check("display: empty state", () => {
  assert.match(renderToStaticMarkup(h(IssuesTab, { slug, issues: { ...data, currentStop: null, earlierStops: [], causes: [], pages: [] } })), /No issues recorded for this book/);
});
await check("steps: book-specific address and initial expansion", () => {
  assert.equal(issueStepsHref(slug, "p002"), `/monitor/${slug}?tab=steps&open=${slug}%2Fp002`);
  assert.equal(issueStepsPage(slug, `${slug}/p002`), `${slug}/p002`);
  assert.equal(issueStepsPage(slug, `wrong_book/p002`), null);
  assert.ok(display.includes(`?tab=steps&amp;open=${slug}%2Fp002`));
  assert.match(read("components/StepView.tsx"), /\[`page:\$\{initialPage\}`\]: true/);
});
await check("tabs: Issues is the fourth Details tab", () => assert.deepEqual(DETAIL_TABS.map(({ key }) => key), ["pages", "steps", "training", "issues"]));
await check("tabs: use server navigation at the Issues boundary", () => {
  assert.match(read("components/Tabs.tsx"), /t\.key === serverTab \|\| open === serverTab/);
  assert.match(read("components/BookDetailView.tsx"), /serverTab=\{showIssues \? "issues" : undefined\}/);
  assert.doesNotMatch(read("components/IssuesHistory.tsx"), /useLive|setInterval|fetch\(/);
});
await check("cache: reuse, file change, and 30-second expiry", async () => {
  assert.equal(await loadBookIssues(slug, root), data);
  await fs.appendFile(path.join(root, run("p001"), "calls.jsonl"), jl([call([attempt(cardA, "429")])]));
  const newer = await loadBookIssues(slug, root);
  assert.equal(newer.totals.failedTries, data.totals.failedTries + 1);
  const realNow = Date.now;
  const now = realNow();
  try {
    Date.now = () => now + 29_900;
    assert.equal(await loadBookIssues(slug, root), newer);
    Date.now = () => now + 30_100;
    assert.notEqual(await loadBookIssues(slug, root), newer);
  } finally { Date.now = realNow; }
});

const cfg = path.join(base, "viewer.config.json");
await fs.writeFile(cfg, JSON.stringify({ translatorDataDir: root, translatorConfigDir: path.join(base, "no-config"), monitor: true }));
process.env.VIEWER_CONFIG = cfg;
globalThis.issueTest = { role: "admin", link: false, down: false, reads: 0, monitor: true, data };
globalThis.fetch = async () => { throw new Error("Network is disabled in VW145 checks."); };
registerHooks({ resolve(specifier, context, next) {
  const parent = context.parentURL ?? "";
  const mock = parent.endsWith("/lib/issues-access.ts") ? {
    "./htv-session": `export const getSession = async () => { if (issueTest.down) throw Error('down'); return issueTest.role ? { user: { role: issueTest.role } } : null; };`,
    "./view-link-cookie": `export const hasLinkCookie = async () => issueTest.link;`,
  }[specifier] : parent.endsWith("/app/monitor/%5Bslug%5D/page.tsx") || parent.endsWith("/app/monitor/[slug]/page.tsx") ? {
    "@/lib/issues-load": `export const loadBookIssues = async () => { issueTest.reads++; return issueTest.data; };`,
    "@/lib/monitor": `export const monitorEnabled = async () => issueTest.monitor; export const requireMonitor = async () => { if (!issueTest.monitor) throw Error('notFound'); };`,
  }[specifier] : null;
  return mock ? { url: `data:text/javascript,${encodeURIComponent(mock)}`, shortCircuit: true } : next(specifier, context);
} });
const route = (await import("../app/monitor/[slug]/page.tsx")).default;
const request = (tab) => route({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({ tab }) });
await check("gate: local admin reads only when Issues opens", async () => {
  assert.equal((await request("pages")).props.showIssues, true);
  assert.equal(issueTest.reads, 0);
  assert.ok((await request("issues")).props.issuesTab);
  assert.equal(issueTest.reads, 1);
  await request("issues");
  assert.equal(issueTest.reads, 2);
});
await check("gate: reader, translator, link, signed out, and unavailable session get no issue data", async () => {
  for (const [role, link, down] of [["reader", false, false], ["translator", false, false], ["admin", true, false], [null, false, false], ["admin", false, true]]) {
    Object.assign(issueTest, { role, link, down });
    const { props, type } = await request("issues");
    assert.equal(props.showIssues, false);
    assert.equal(props.issuesTab, null);
    assert.doesNotMatch(renderToStaticMarkup(h(type, props)), /data-tab="issues"|data-book-issues/);
  }
  assert.equal(issueTest.reads, 2);
});
await check("gate: Monitor off stops before the issue loader", async () => {
  Object.assign(issueTest, { role: "admin", link: false, down: false, monitor: false });
  await assert.rejects(() => request("issues"), /notFound/);
  assert.equal(issueTest.reads, 2);
});
done();
