import "server-only";
import { readdir, readFile, stat } from "node:fs/promises";
import { dataRoot } from "./config";
import { resolveInside, isSafeSegment } from "./safe-path";
import { parseUtcIso } from "./pst";
import { CARD_NAMES, splitModelId } from "./model-lines";
import { ISSUE_CAUSES, issueCause, shortIssueError } from "./issues-causes";
import {
  HISTORY_LIMIT, ISSUE_LEVELS, ISSUE_TOKENS,
  type BookIssues, type CauseCounts, type IssueCounts, type IssueLevel, type IssueOutcome,
  type IssuePage, type IssueStop, type IssueTokens, type IssueTry,
} from "./issues-rules";

type Row = Record<string, unknown>;
const object = (v: unknown): Row | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Row : null;
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const rows = (v: unknown): Row[] => list(v).map(object).filter((r): r is Row => r !== null);
const number = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
const hasText = (v: unknown) => typeof v === "string" && v.trim() !== "";
const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === "ENOENT";
const counts = (): IssueCounts => ({ calls: 0, tries: 0, failedTries: 0, failedCalls: 0 });
const newer = (a: IssueStop, b: IssueStop) => (b.epoch ?? -Infinity) - (a.epoch ?? -Infinity);
const CACHE_MS = 30_000;
const cache = new Map<string, { newest: number; signature: string; expires: number; issues: BookIssues }>();

function epoch(value: unknown): number | null {
  return parseUtcIso(typeof value === "string" ? value.replace(/\.\d{1,6}Z$/, "Z") : value);
}

function card(id: unknown): string | null {
  if (typeof id !== "string") return null;
  const names = Object.values(CARD_NAMES);
  return names.includes(id) ? id : Object.hasOwn(CARD_NAMES, id) ? CARD_NAMES[id] : null;
}

function identity(row: Row) {
  const model = typeof row.model === "string" ? splitModelId(row.model) : null;
  const safeModel = /^(?:(?:anthropic|openai|google|gemini(?:-web)?|xai|deepseek|openrouter|antigravity|devin)\/)?(?:claude|gpt|(?:antigravity-)?gemini|grok|deepseek|[1-9]-(?:hydrogen|terra)|o[134])[-.a-z0-9]*$/i;
  return { card: card(row.card) ?? card(model?.card), model: model && model.model.length <= 70 && safeModel.test(model.model) ? model.model : null };
}

function levelOf(call: Row, box: string | null): IssueLevel {
  if (typeof call.tag === "string" && call.tag.startsWith("box-critic.")) return "Box critic";
  const level = box?.match(/^[A-Z]{2}_(\d)$/)?.[1];
  return level !== undefined && +level <= 3 ? ISSUE_LEVELS[+level] : "Other roles";
}

function failedTry(attempt: Row): boolean {
  return hasText(attempt.error) || attempt.ok === false || attempt.blocked === true || attempt.usage_limit === true;
}

function outcomeOf(attempt: Row, next: Row | undefined, callFailed: boolean, waited: boolean): IssueOutcome {
  if (!next) return waited ? "Waited" : callFailed ? "Call failed" : "Not recorded";
  if (next.page_box_fallback || next.parse_fallback || next.image_dropped || next.alternate_name ||
      (typeof next.step === "number" && typeof attempt.step === "number" && next.step > attempt.step)) return "Fallback";
  const changedCard = card(next.card) !== null && card(next.card) !== card(attempt.card);
  if (failedTry(next)) return changedCard ? "Next card failed" : "Next try failed";
  // Early attempt rows did not record an error field, even when the try failed.
  if (!("error" in next) && next.ok !== true) return "Not recorded";
  return changedCard ? "Next card ok" : "Next try ok";
}

function safeStop(reason: unknown, error: unknown): Pick<IssueStop, "reason" | "text"> {
  if (reason === "pause") return { reason: "Pause", text: /(?:block|quota) wait/i.test(String(error)) ? "The run stopped during a wait." : "The run stopped after a pause request." };
  if (reason === "forward-failure") return { reason: "Forward pass failed", text: shortIssueError(issueCause(error), error) };
  if (reason === "ctrl-c" || reason === "interrupted") return { reason: "Interrupted", text: "The run stopped before it ended." };
  if (reason === "rule") return { reason: "Rule", text: "A rule stopped the run." };
  const cause = issueCause(`${typeof reason === "string" ? reason : ""} ${typeof error === "string" ? error : ""}`);
  return { reason: cause === "Other" ? "Other" : cause, text: shortIssueError(cause, error) };
}

export async function loadBookIssues(slug: string, root?: string): Promise<BookIssues> {
  if (!isSafeSegment(slug)) throw new Error("Invalid book name.");
  const base = root ?? await dataRoot();
  const fileProblems = new Map<string, number>();
  const fileProblem = (file: string) => fileProblems.set(file, (fileProblems.get(file) ?? 0) + 1);
  const dirs = async (rel: string, optional = false) => {
    try { return (await readdir(await resolveInside(rel, base), { withFileTypes: true })).filter((d) => d.isDirectory() && isSafeSegment(d.name)).map((d) => d.name).sort(); }
    catch (e) { if (!optional || !missing(e)) fileProblem(rel.split("/").at(-1)!); return []; }
  };
  // Unit VW154 (Q-A 3:30.3 row D4): an optional file that is missing is no file problem. A file that is present but broken still is.
  const json = async (dir: string, file: string, optional = false) => {
    try {
      const value = object(JSON.parse(await readFile(await resolveInside(`${dir}/${file}`, base), "utf8")));
      if (!value) fileProblem(file);
      return value;
    } catch (e) { if (!optional || !missing(e)) fileProblem(file); return null; }
  };
  const jsonl = async (dir: string, file: string, optional = false) => {
    let input: string;
    try { input = await readFile(await resolveInside(`${dir}/${file}`, base), "utf8"); }
    catch (e) { if (!optional || !missing(e)) fileProblem(file); return null; }
    const data: Row[] = [];
    let broken = false;
    for (const line of input.split("\n")) {
      if (!line.trim()) continue;
      try { const row = object(JSON.parse(line)); if (row) data.push(row); else broken = true; }
      catch { broken = true; }
    }
    if (broken) fileProblem(file);
    return data;
  };

  const store = `book-store/${slug}`;
  const pagePattern = /^p\d{3,6}$/;
  const pagePart = (v: unknown): string | null => {
    if (typeof v !== "string") return null;
    const page = v.startsWith(`${slug}/`) ? v.slice(slug.length + 1) : v;
    return pagePattern.test(page) ? page : null;
  };
  const [archives, pageDirs] = await Promise.all([dirs(`${store}/archive`, true), dirs("pilot-run")]);
  const archiveDirs = archives.map((name) => `${store}/archive/${name}`);
  const folders = pageDirs.filter((name) => name.startsWith(`${slug}_`) && pagePattern.test(name.slice(slug.length + 1)));
  const pageRuns: { page: string; dir: string }[] = [];
  for (let i = 0; i < folders.length; i += 12) {
    const batch = folders.slice(i, i + 12);
    const runs = await Promise.all(batch.map((folder) => dirs(`pilot-run/${folder}`)));
    for (const [j, folder] of batch.entries()) {
      for (const run of runs[j]) pageRuns.push({ page: folder.slice(slug.length + 1), dir: `pilot-run/${folder}/${run}` });
    }
  }
  const sourceFiles = [`${store}/status.json`, `${store}/history.jsonl`, `${store}/agent-phase-3/history.jsonl`,
    ...archiveDirs.map((dir) => `${dir}/history.jsonl`), ...pageRuns.flatMap(({ dir }) => [`${dir}/calls.jsonl`, `${dir}/summary.json`])];
  const versions: unknown[] = [];
  let newest = 0;
  for (let i = 0; i < sourceFiles.length; i += 24) {
    const version = await Promise.all(sourceFiles.slice(i, i + 24).map(async (file) => {
      try {
        const info = await stat(await resolveInside(file, base));
        return { file, time: info.mtimeMs, size: info.size };
      } catch (e) { return { file, time: 0, code: (e as NodeJS.ErrnoException).code ?? "unavailable" }; }
    }));
    for (const entry of version) newest = Math.max(newest, entry.time);
    versions.push(...version);
  }
  // The full signature also catches a change to an older file, or one that goes missing.
  const signature = JSON.stringify([versions, [...fileProblems]]);
  const cacheKey = `${base}\0${slug}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expires > Date.now() && hit.newest === newest && hit.signature === signature) return hit.issues;

  const [status, recentEvents] = await Promise.all([json(store, "status.json"), jsonl(store, "history.jsonl")]);
  const earlierStops: IssueStop[] = [];
  const pages = new Map<string, IssuePage>();
  const pageRow = (page: string) => {
    const row = pages.get(page) ?? { page, fail: false, tries: 0, failedCalls: 0 };
    pages.set(page, row);
    return row;
  };
  const eventStop = (event: Row, lastAccepted: string | null): IssueStop => ({
    epoch: epoch(event.utc), afterPage: pagePart(event.after_page) ?? lastAccepted,
    ...safeStop(event.reason, event.text),
  });
  let currentEvent: Row | null = null;
  let currentStop: IssueStop | null = null;
  function historyEvents(events: Row[], current: boolean) {
    let lastAccepted: string | null = null;
    for (const event of events) {
      const page = pagePart(event.page);
      if (event.event === "page-done" && page) lastAccepted = page;
      if (page && (event.event === "page-failed" || event.verdict === "FAIL")) pageRow(page).fail = true;
      if (event.event !== "stopped" && event.event !== "paused" && event.event !== "quota-wait-stopped" && event.event !== "filter-wait-stopped") continue;
      const reason = event.reason ?? (event.event === "paused" ? "pause" : event.event === "quota-wait-stopped" ? "quota" : event.event === "filter-wait-stopped" ? "content filter" : null);
      const stop = eventStop({ ...event, reason }, lastAccepted);
      if (current && event.event === "stopped") { currentEvent = event; currentStop = stop; }
      earlierStops.push(stop);
    }
  }
  historyEvents(recentEvents ?? [], true);
  const statusReason = status?.stop_reason;
  const matchedEvent = currentEvent as Row | null;
  const matchedStop = currentStop as IssueStop | null;
  currentStop = null;
  if (status?.state === "stopped" || status?.state === "paused") {
    if (matchedEvent && matchedStop && matchedEvent.reason === statusReason) {
      earlierStops.splice(earlierStops.indexOf(matchedStop), 1);
      currentStop = matchedStop;
    } else {
      currentStop = { epoch: epoch(status.updated_utc), afterPage: pagePart(status.last_accepted_page), ...safeStop(statusReason, status.stop_text) };
    }
  }
  for (const value of list(status?.fail_pages)) { const page = pagePart(value); if (page) pageRow(page).fail = true; }
  for (const events of await Promise.all([...archiveDirs.map((dir) => jsonl(dir, "history.jsonl")), jsonl(`${store}/agent-phase-3`, "history.jsonl", true)])) {
    historyEvents(events ?? [], false);
  }

  const totals = counts();
  const levels = Object.fromEntries(ISSUE_LEVELS.map((level) => [level, counts()])) as BookIssues["levels"];
  const history: IssueTry[] = [];
  const byCause = new Map<string, CauseCounts>();
  let callFiles = 0;

  function countCall(call: Row, page: string) {
    if (call.kind !== "model") return;
    const attempts = rows(call.attempts);
    const callFailed = call.ok === false;
    const box = typeof call.box === "string" && /^(?:TS|TL|ED|QA)_[0-3]$/.test(call.box) ? call.box : null;
    const level = levelOf(call, box);
    const buckets = [totals, levels[level]];
    for (const bucket of buckets) { bucket.calls++; if (callFailed) bucket.failedCalls++; }
    if (callFailed) pageRow(page).failedCalls++;

    // Old records can have a call error but no error field on the final attempt.
    if (!attempts.length && hasText(call.model)) attempts.push({ model: call.model, error: call.error, ok: call.ok });
    const last = attempts.at(-1);
    if (last && callFailed && !("error" in last) && !failedTry(last)) Object.assign(last, { error: call.error, ok: false });
    const callWaited = list(call.quota_waits).length > 0 || list(call.filter_waits).length > 0;
    for (const bucket of buckets) bucket.tries += attempts.length;
    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i];
      if (!failedTry(attempt)) continue;
      for (const bucket of buckets) bucket.failedTries++;
      pageRow(page).tries++;
      const cause = issueCause(attempt.error, attempt.blocked === true, attempt.usage_limit === true);
      const who = identity(attempt);
      const next = attempts[i + 1];
      // Wait records have no attempt index. Show the call-level wait apart from the next-try outcome.
      const outcome = outcomeOf(attempt, next, callFailed, callWaited && ["Rate limit", "Quota", "Content filter"].includes(cause));
      const key = `${cause}:${who.card ?? ""}`;
      const group = byCause.get(key) ?? { cause, card: who.card, failedTries: 0, outcomes: {} };
      group.failedTries++;
      group.outcomes[outcome] = (group.outcomes[outcome] ?? 0) + 1;
      byCause.set(key, group);
      const tokens: IssueTokens = {};
      const rawTokens = object(attempt.tokens);
      for (const token of ISSUE_TOKENS) { const value = number(rawTokens?.[token]); if (value !== null) tokens[token] = value; }
      history.push({ id: history.length, epoch: epoch(call.started_utc), page, box, step: number(attempt.step), ...who,
        cause, outcome, callFailed, callWaited, seconds: number(attempt.seconds), tokens, error: shortIssueError(cause, attempt.error) });
    }
  }

  // Unit VW154 (Q-A 3:30.3 row D4): the page that a running book writes now has no summary.json yet, and an old plan folder never had one.
  const writingNow = status?.state === "running" ? pagePart(status.running_page) : null;
  const newestOfPage = new Map<string, string>();
  for (const { page, dir } of pageRuns) if (!dir.split("/").at(-1)!.startsWith("plan-")) newestOfPage.set(page, dir);
  const summaryIsOptional = (page: string, dir: string) => dir.split("/").at(-1)!.startsWith("plan-") || (page === writingNow && newestOfPage.get(page) === dir);
  for (let i = 0; i < pageRuns.length; i += 12) {
    const batch = pageRuns.slice(i, i + 12);
    const files = await Promise.all(batch.map(async ({ page, dir }) => {
      const calls = await jsonl(dir, "calls.jsonl", true);
      return { calls, summary: calls === null ? null : await json(dir, "summary.json", summaryIsOptional(page, dir)) };
    }));
    for (const [j, { page }] of batch.entries()) {
      const { calls, summary } = files[j];
      if (calls !== null) { callFiles++; for (const call of calls) countCall(call, page); }
      const verdict = object(object(summary?.qa)?.QA_3)?.verdict;
      if (verdict === "FAIL") pageRow(page).fail = true;
      if (list(summary?.failures).length || list(summary?.failed_calls).length) pageRow(page);
    }
  }
  const causes = [...byCause.values()].sort((a, b) => ISSUE_CAUSES.indexOf(a.cause) - ISSUE_CAUSES.indexOf(b.cause) || (a.card ?? "").localeCompare(b.card ?? ""));
  history.sort((a, b) => (b.epoch ?? -Infinity) - (a.epoch ?? -Infinity) || b.id - a.id);
  const issues = { currentStop, earlierStops: earlierStops.sort(newer), causes, levels, history: history.slice(0, HISTORY_LIMIT),
    pages: [...pages.values()].sort((a, b) => Number(b.fail) - Number(a.fail) || a.page.localeCompare(b.page)),
    fileProblems: [...fileProblems].sort(([a], [b]) => a.localeCompare(b)).map(([file, count]) => ({ file, count })), callFiles, totals };
  for (const [key, entry] of cache) if (entry.expires <= Date.now()) cache.delete(key);
  cache.set(cacheKey, { newest, signature, expires: Date.now() + CACHE_MS, issues });
  return issues;
}
