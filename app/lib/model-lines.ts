// Unit VW135 (owner picks Q-A 3:164.3 "Build R2, R3 and R4", reports 20261127-020951-f5ee33 and 20261128-134411-73a4a0 of the visual-issue tool).
// Pure functions, no import, no file access, no clock. The Monitor dashboard `/` on this Mac shows two things that come from them:
//   R2: the middle of a Running row shows the full model name, the thinking effort and the first card of each level and of the box critic.
//   R4: under the error line of a book, one line for each try of the failed call (card, outcome, skipped cards).
// New file on purpose: the dev server keeps old module instances (build-units.md, "Viewer units: app copy").
// Source of R2: the key settings_values of status.json (Translator unit TR91: levels.N.model, levels.N.variant, box_critic.model, box_critic.variant).
// Source of R4: the key attempts of the failed file <run folder>/failed/<box>.json (Translator code exec_call: attempt, card, blocked, usage_limit,
//   error, alternate_name, skipped_cards, image_dropped, and since unit TR111 stop_marker).

/** The three Claude cards by the id that the model text carries. The names are the short names of the owner (translator-models.yaml, card_failover). */
export const CARD_NAMES: Record<string, string> = {
  "claude-7f6d8610": "ngotr",
  "claude-028c2ffe": "ntngh",
  "claude-aade7ca8": "uonlp",
};

const CARD_ID = /^claude-[0-9a-f]{8}$/;

/** The short name of a card id. An unknown card id stays as it is. */
export function cardName(id: unknown): string | null {
  if (typeof id !== "string" || id === "") return null;
  return CARD_NAMES[id] ?? id;
}

/**
 * Split "claude-7f6d8610/claude-sonnet-5-5" into the model "claude-sonnet-5-5" and the card "ngotr".
 * A model of another provider ("xai/grok-4.7", "gemini-web/4-hydrogen") keeps its full text and has no card.
 */
export function splitModelId(text: string): { model: string; card: string | null } {
  const i = text.indexOf("/");
  if (i > 0 && CARD_ID.test(text.slice(0, i))) return { model: text.slice(i + 1), card: cardName(text.slice(0, i)) };
  return { model: text, card: null };
}

export interface ModelLine {
  role: string; // "L0" to "L3" or "Box critic"
  roleTitle: string; // the words for the hover text
  model: string; // the full model name
  effort: string | null; // the thinking effort (the key variant), as the settings store it
  card: string | null; // the first card of the call (a retry goes to the next card)
  text: string; // the line as the page shows it, for example "L3 claude-sonnet-5-5 · high · card ngotr"
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}

/**
 * The model lines of a run: L0, L1, L2, L3, and the box critic. `values` is status.json settings_values (flat keys). Returns null when no level has a model,
 * for example an older status.json. A level with no model is left out.
 */
export function modelLines(values: unknown): ModelLine[] | null {
  if (values === null || typeof values !== "object" || Array.isArray(values)) return null;
  const v = values as Record<string, unknown>;
  const roles: { key: string; role: string; title: string }[] = [
    { key: "levels.0", role: "L0", title: "Level 0" },
    { key: "levels.1", role: "L1", title: "Level 1" },
    { key: "levels.2", role: "L2", title: "Level 2" },
    { key: "levels.3", role: "L3", title: "Level 3" },
    { key: "box_critic", role: "Box critic", title: "Box critic (the critic that checks one box)" },
  ];
  const out: ModelLine[] = [];
  for (const r of roles) {
    const m = str(v[`${r.key}.model`]);
    if (!m) continue;
    const { model, card } = splitModelId(m);
    const effort = str(v[`${r.key}.variant`]);
    out.push({
      role: r.role,
      roleTitle: r.title,
      model,
      effort,
      card,
      text: `${r.role} ${model}${effort ? ` · ${effort}` : ""}${card ? ` · card ${card}` : ""}`,
    });
  }
  return out.length > 0 ? out : null;
}

/** The newest card words that a try line needs. */
function cardOfAttempt(a: Record<string, unknown>): string {
  const direct = cardName(a.card);
  if (direct) return direct;
  const m = str(a.model);
  if (m) {
    const c = splitModelId(m).card;
    if (c) return c;
  }
  return "not stored";
}

/**
 * One line for each try of a failed call (R4). `attempts` is the list of the failed file. Returns null when the list is missing, empty, or holds no row.
 * Example: "Try 2: card ngotr, blocked. Skipped, usage window full: ntngh, uonlp."
 * The word "blocked" means that the content filter of the provider stopped the reply. A try on the last step of a blocked QA_3 call has no page image
 * (Translator unit TR110, key image_dropped).
 */
export function tryLines(attempts: unknown): string[] | null {
  if (!Array.isArray(attempts)) return null;
  const out: string[] = [];
  let n = 0;
  for (const raw of attempts) {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) continue;
    const a = raw as Record<string, unknown>;
    n += 1;
    const num = typeof a.attempt === "number" && Number.isFinite(a.attempt) ? a.attempt : n;
    let outcome = "failed";
    if (a.blocked === true) outcome = "blocked";
    else if (a.usage_limit === true) outcome = "usage limit";
    const marker = str(a.stop_marker);
    let line = `Try ${num}: card ${cardOfAttempt(a)}, ${outcome}${a.blocked === true && marker ? ` (stop word ${marker})` : ""}`;
    if (a.image_dropped === true) line += ", without the page image";
    if (a.alternate_name === true) line += ", other field name";
    line += ".";
    const skipped = Array.isArray(a.skipped_cards) ? a.skipped_cards.map((c) => cardName(c)).filter((c): c is string => c !== null) : [];
    if (skipped.length > 0) line += ` Skipped, usage window full: ${skipped.join(", ")}.`;
    out.push(line);
  }
  return out.length > 0 ? out : null;
}
