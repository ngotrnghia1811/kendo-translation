import { JsonFloat, JsonInteger, pythonJson } from "./settings-json";

export const SCHEMA = "translator-settings-v1";
export type Scalar = string | number | boolean | null | JsonInteger | JsonFloat;
export type FlatSettings = Record<string, Scalar>;
export const GROUPS = ["N", "Model and effort per level", "Box critic model", "Jobs and book jobs", "Critic mode", "Memory and link constants", "Call timeout and retries", "Other models"];
export const N_RULE_STOP = "The Translator stops each book at its next start, before any page, until you correct update.phase_rule in config/translator-models.yaml. A saved N does not prevent this stop.";
export const OLD_N = "The update point after the current page keeps its old N.";
export const MODEL_WARNING = "The Viewer cannot check this ID. A wrong ID stops the page at the start with CONFIG ERROR.";
export const CONFLICT = "The file changed since you opened this page. Reload and check your changes.";
export type Field = { key: string; label: string; meaning: string; group: number; kind: "integer" | "model" | "variant" | "boolean" | "mode"; allowed: string; unit: string; min?: number; max?: number };
const field = (key: string, label: string, meaning: string, group: number, kind: Field["kind"], allowed: string, unit = "none", min?: number, max?: number): Field => ({ key, label, meaning, group, kind, allowed, unit, min, max });

// VW174: Translator settings.py:44–54, translator_run.py:405–413 and translator/launcher.py:59–94,110–115.
const ROLE_TITLES = {
  reference_diff_critic: "Reference diff critic",
  critique_grouper: "Critique grouper",
  critique_group_check_judge: "Critique group check judge",
  prompt_rewrite_optimizer: "Prompt rewrite optimizer",
  prompt_audit_judge: "Prompt audit judge",
};
const JUDGES_LADDER = "This ladder is for the critique grouper, critique group check judge and prompt audit judge. It runs after all tries of the role model fail.";
const OPTIMIZER_LADDER = "This ladder is for the prompt rewrite optimizer. It runs after all tries of the role model fail.";
const RETRY_DETAILS = {
  ladder_judges_1: ["Judges ladder step 1", JUDGES_LADDER],
  ladder_judges_2: ["Judges ladder step 2", JUDGES_LADDER],
  ladder_judges_3: ["Judges ladder step 3", JUDGES_LADDER],
  ladder_optimizer_1: ["Optimizer ladder step 1", OPTIMIZER_LADDER],
  ladder_optimizer_2: ["Optimizer ladder step 2", OPTIMIZER_LADDER],
  ladder_optimizer_3: ["Optimizer ladder step 3", OPTIMIZER_LADDER],
  parse_fallback: ["Parse fallback", "One final call to fix invalid JSON from the last failed try."],
  page_box_fallback: ["Page box fallback", "Last backup for a Gemini web or Antigravity page box after all earlier tries fail."],
  page_box_backup_gemini_web: ["Gemini web page box backup", "First backup for an Antigravity page box after all tries fail."],
  page_box_backup_sol: ["Sol page box backup", "Backup for an Antigravity page box after the Gemini web backup fails."],
  page_box_backup_luna: ["Luna page box backup", "One try for a Gemini web page box before the last backup."],
  qa3_sol_first: ["QA first retry", "One try after the first content filter block of a page box QA_0, QA_1, QA_2 or QA_3, before the usual retries."],
};
export const OTHER_ROLES = Object.keys(ROLE_TITLES);
export const RETRY_ROWS = Object.keys(RETRY_DETAILS);
const modelFields = (key: string, title: string, meaning?: string): Field[] => [
  field(`${key}.model`, `${title} model`, meaning ?? `Model of the ${title.toLowerCase()}.`, 7, "model", "provider/model ID"),
  field(`${key}.variant`, `${title} effort`, meaning ?? `Effort of the ${title.toLowerCase()}.`, 7, "variant", "Letters, digits, underscore, dot or hyphen"),
];
const START_MODEL_FIELDS = [
  ...Object.entries(ROLE_TITLES).flatMap(([id, title]) => modelFields(`other_models.${id}`, title)),
  ...Object.entries(RETRY_DETAILS).flatMap(([id, [title, meaning]]) => modelFields(`retry_models.${id}`, title, meaning)),
];
export const FIELDS: Field[] = [
  field("update.N", "N", "Critiques of one box type that start a prompt rewrite.", 0, "integer", "Whole number, 1 or more", "critiques", 1),
  ...[0, 1, 2, 3].flatMap((lv) => [
    field(`levels.${lv}.model`, `Level ${lv} model`, "Model of the four boxes of this level.", 1, "model", "provider/model ID"),
    field(`levels.${lv}.variant`, `Level ${lv} effort`, "Effort of the four boxes of this level.", 1, "variant", "Letters, digits, underscore, dot or hyphen"),
  ]),
  field("box_critic.model", "Box critic model", "Model of the critic that reads each box.", 2, "model", "provider/model ID"),
  field("box_critic.variant", "Box critic effort", "Effort of the critic that reads each box.", 2, "variant", "Letters, digits, underscore, dot or hyphen"),
  field("run.jobs", "Calls in parallel", "Calls in parallel inside one page.", 3, "integer", "Whole number from 1 to 8", "calls", 1, 8),
  field("run.book_jobs", "Books in parallel", "Books that run in parallel.", 3, "integer", "Whole number from 1 to 8", "books", 1, 8),
  field("run.critic_mode", "Critic mode", "Separate: one critic session per box. Session: one critic session per page. A resume must use the stored mode.", 4, "mode", "separate or session"),
  field("memory.memory_k", "Memory pairs", "Book translation memory pairs for one box.", 5, "integer", "Whole number from 1 to 10", "pairs", 1, 10),
  field("memory.join_page_end", "Join across the page end", "Join a memory pair across the page end.", 5, "boolean", "true or false"),
  field("memory.join_across_title", "Join across a title", "Join a memory pair across a title.", 5, "boolean", "true or false"),
  field("links.neighbor_skip_cites", "Cited items before a skip", "Cited items that skip the neighbor link. Zero turns this off.", 5, "integer", "Whole number, 0 or more", "cited items", 0),
  field("links.window_lines", "Neighbor window", "Lines of the neighbor window.", 5, "integer", "Whole number, 0 or more", "lines", 0),
  field("calls.call_timeout_s", "Call timeout", "Seconds before one call times out.", 6, "integer", "Whole number from 60 to 7200", "seconds", 60, 7200),
  field("calls.max_attempts", "Call attempts", "Maximum attempts for one call.", 6, "integer", "Whole number from 1 to 5", "attempts", 1, 5),
  ...START_MODEL_FIELDS,
];
/** Unit VW113 (Q-A 3:78.6, 3:81.2): keys of older files that the program reads and ignores. Same as RETIRED_KEYS in settings.py (the cost limit is gone). */
export const RETIRED_KEYS: [string, string][] = [["run", "max_usd_per_page"]];
export const KEY_ORDER = FIELDS.map((f) => f.key);
export const BOOK_KEYS = ["run.jobs", "run.book_jobs", "run.critic_mode"];
const START_MODEL_KEYS = START_MODEL_FIELDS.map((f) => f.key);
export function effect(key: string) { return BOOK_KEYS.includes(key) || START_MODEL_KEYS.includes(key) ? "Next list or book start" : "Next page"; }
export function object(v: unknown): v is Record<string, unknown> { return v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof JsonFloat) && !(v instanceof JsonInteger); }
const whole = (v: unknown) => (typeof v === "number" && Number.isInteger(v)) || v instanceof JsonInteger;
export function valueError(key: string, v: unknown): string | null {
  let reason = "";
  if (key === "update.N") { if (!whole(v) || (v as number) < 1) reason = "not a whole number of 1 or more"; }
  else if (key.endsWith(".model")) { if (typeof v !== "string" || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.:@-]+(\/[A-Za-z0-9_.:@-]+)*$/.test(v.replace(/\n$/, ""))) reason = "not a provider/model ID"; }
  else if (key.endsWith(".variant")) { if (typeof v !== "string" || !/^[A-Za-z0-9_.-]+$/.test(v.replace(/\n$/, ""))) reason = "not a variant name"; }
  else if (["run.jobs", "run.book_jobs"].includes(key)) { if (!whole(v) || (v as number) < 1 || (v as number) > 8) reason = "not a whole number from 1 to 8"; }
  else if (key === "run.critic_mode") { if (v !== "separate" && v !== "session") reason = "not one of separate, session"; }
  else if (key === "memory.memory_k") { if (!whole(v) || (v as number) < 1 || (v as number) > 10) reason = "not a whole number from 1 to 10"; }
  else if (["memory.join_page_end", "memory.join_across_title"].includes(key)) { if (typeof v !== "boolean") reason = "not true or false"; }
  else if (["links.neighbor_skip_cites", "links.window_lines"].includes(key)) { if (!whole(v) || (v as number) < 0) reason = "not a whole number of 0 or more"; }
  else if (key === "calls.call_timeout_s") { if (!whole(v) || (v as number) < 60 || (v as number) > 7200) reason = "not a whole number of seconds from 60 to 7200"; }
  else if (key === "calls.max_attempts") { if (!whole(v) || (v as number) < 1 || (v as number) > 5) reason = "not a whole number from 1 to 5"; }
  else return `translator-settings.json: unknown key ${key}`;
  return reason ? `translator-settings.json: ${key} is ${pythonJson(v)}, ${reason}` : null;
}

/** Port of settings.py flatten/check_value. Parity tests use the actual Python functions. */
export function validateSettings(doc: unknown): FlatSettings {
  const fail = (s: string): never => { throw new Error("translator-settings.json: " + s); };
  if (!object(doc)) return fail("the file must hold one JSON object");
  const groups: Record<string, string[]> = { update: ["N"], levels: ["0", "1", "2", "3"], box_critic: ["model", "variant"], run: ["jobs", "book_jobs", "critic_mode"], memory: ["memory_k", "join_page_end", "join_across_title"], links: ["neighbor_skip_cites", "window_lines"], calls: ["call_timeout_s", "max_attempts"], other_models: OTHER_ROLES, retry_models: RETRY_ROWS };
  const flat: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc)) {
    if (["schema", "revision", "updated_utc"].includes(k)) continue;
    if (!Object.hasOwn(groups, k)) fail("unknown key " + k);
    if (!object(v)) fail(k + " must hold an object");
    for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
      if (RETIRED_KEYS.some(([g, key]) => g === k && key === k2)) continue;
      if (!groups[k].includes(k2)) fail(`unknown key ${k}.${k2}`);
      if (k === "levels" || k === "other_models" || k === "retry_models") {
        if (!object(v2)) fail(`${k}.${k2} must hold an object`);
        for (const [k3, v3] of Object.entries(v2 as Record<string, unknown>)) {
          if (!["model", "variant"].includes(k3)) fail(`unknown key ${k}.${k2}.${k3}`);
          flat[`${k}.${k2}.${k3}`] = v3;
        }
      } else flat[`${k}.${k2}`] = v2;
    }
  }
  if (doc.schema != null && doc.schema !== SCHEMA) fail(`schema is ${pythonJson(doc.schema, true)}, not ${SCHEMA}`);
  if (doc.revision != null && (!whole(doc.revision) || (doc.revision as number) < 0)) fail(`revision is ${pythonJson(doc.revision, true)}, not a whole number of 0 or more`);
  for (const [k, v] of Object.entries(flat)) { const e = valueError(k, v); if (e) throw new Error(e); }
  return flat as FlatSettings;
}
export function nestSettings(flat: FlatSettings): Record<string, unknown> {
  const doc: Record<string, unknown> = {};
  for (const key of KEY_ORDER) {
    if (!Object.hasOwn(flat, key)) continue;
    const parts = key.split("."); let node = doc;
    for (const p of parts.slice(0, -1)) { node[p] ??= {}; node = node[p] as Record<string, unknown>; }
    node[parts.at(-1)!] = flat[key];
  }
  return doc;
}
export function diffSettings(before: FlatSettings, after: FlatSettings) {
  return KEY_ORDER.filter((k) => Object.hasOwn(before, k) !== Object.hasOwn(after, k) || (Object.hasOwn(before, k) && pythonJson(before[k]) !== pythonJson(after[k])))
    .map((key) => ({ key, old: before[key] ?? null, new: after[key] ?? null, old_present: Object.hasOwn(before, key), new_present: Object.hasOwn(after, key), effect: effect(key) }));
}
export function showValue(v: Scalar | undefined, key?: string): string {
  return v === undefined ? key === "update.N" ? "Phase rule (no override)" : "Default (no override)" : v === null ? "No limit" : String(v);
}
