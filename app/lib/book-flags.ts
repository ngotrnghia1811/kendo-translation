import type { ComponentId } from "./htv-settings";
import type { Role } from "./htv-types";

export const BOOK_FLAG_KEYS = ["ed0", "ed1", "ed2", "ed3", "placeholder", "image", "human", "ts0", "ts1", "ts2"] as const;
export const STAGE_KEYS = ["ed0", "ed1", "ed2", "ts0", "ts1", "ts2"] as const;
export type BookFlag = (typeof BOOK_FLAG_KEYS)[number];
export type StageKey = (typeof STAGE_KEYS)[number];
export type BookFlags = Record<BookFlag, boolean>;

export const BOOK_FLAG_DEFAULTS: Readonly<BookFlags> = Object.freeze({
  ed0: false, ed1: false, ed2: false, ed3: true, placeholder: true, image: true, human: true,
  ts0: false, ts1: false, ts2: false,
});

export const STAGE_PANEL = { ed0: "agent_ed0", ed1: "agent_ed1", ed2: "agent_ed2", ts0: "ts0", ts1: "ts1", ts2: "ts2" } as const;
const PANEL_FLAG: Partial<Record<ComponentId, BookFlag>> = {
  agent: "ed3", agent_ed0: "ed0", agent_ed1: "ed1", agent_ed2: "ed2", v1en: "placeholder", v1zh: "placeholder", image: "image", human: "human",
  ts0: "ts0", ts1: "ts1", ts2: "ts2",
};

export function isBookFlag(value: unknown): value is BookFlag {
  return BOOK_FLAG_KEYS.some((key) => key === value);
}

export function mergeBookFlags(record: unknown): BookFlags {
  const fields = record && typeof record === "object" ? record as Record<string, unknown> : {};
  const flags = { ...BOOK_FLAG_DEFAULTS };
  for (const key of BOOK_FLAG_KEYS) if (typeof fields[key] === "boolean") flags[key] = fields[key];
  return flags;
}

/** The session supplies the effective role, also for a view link or an Admin in View as Reader. */
export function visibleFor(role: Role, flags: Readonly<BookFlags>, id: ComponentId): boolean {
  const key = PANEL_FLAG[id];
  return !key || role === "translator" || role === "admin" || flags[key];
}

export function panelFlags(role: Role, flags: Readonly<BookFlags>): BookFlags {
  return role === "reader" ? { ...flags } : { ed0: true, ed1: true, ed2: true, ed3: true, placeholder: true, image: true, human: true, ts0: true, ts1: true, ts2: true };
}
