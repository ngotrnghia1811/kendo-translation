import type { IssueCause } from "./issues-causes";

export const HISTORY_BATCH = 200;
export const HISTORY_LIMIT = 1000;
export const ISSUE_OUTCOMES = ["Next card ok", "Next card failed", "Waited", "Fallback", "Call failed", "Next try ok", "Next try failed", "Not recorded"] as const;
export const ISSUE_LEVELS = ["Level 0", "Level 1", "Level 2", "Level 3", "Box critic", "Other roles"] as const;
export const ISSUE_TOKENS = ["input", "output", "reasoning", "cache_read", "cache_write"] as const;
export type IssueOutcome = (typeof ISSUE_OUTCOMES)[number];
export type IssueLevel = (typeof ISSUE_LEVELS)[number];
export type IssueTokens = Partial<Record<(typeof ISSUE_TOKENS)[number], number>>;

export type IssueTry = {
  id: number;
  epoch: number | null;
  page: string;
  box: string | null;
  step: number | null;
  card: string | null;
  model: string | null;
  cause: IssueCause;
  outcome: IssueOutcome;
  callFailed: boolean;
  callWaited: boolean;
  seconds: number | null;
  tokens: IssueTokens;
  error: string;
};

export type IssueStop = { epoch: number | null; reason: string; afterPage: string | null; text: string };
export type IssuePage = { page: string; fail: boolean; tries: number; failedCalls: number };
export type IssueCounts = { calls: number; tries: number; failedTries: number; failedCalls: number };
export type CauseCounts = { cause: IssueCause; card: string | null; failedTries: number; outcomes: Partial<Record<IssueOutcome, number>> };
export type BookIssues = {
  currentStop: IssueStop | null;
  earlierStops: IssueStop[];
  causes: CauseCounts[];
  levels: Record<IssueLevel, IssueCounts>;
  history: IssueTry[];
  pages: IssuePage[];
  fileProblems: { file: string; count: number }[];
  callFiles: number;
  totals: IssueCounts;
};

export function issueHistoryRows(history: IssueTry[], cause: IssueCause | null, failedOnly: boolean, limit: number) {
  const filtered = history.filter((row) => (!cause || row.cause === cause) && (!failedOnly || row.callFailed));
  return { rows: filtered.slice(0, limit), more: filtered.length > limit };
}

export function issueStepsHref(slug: string, page: string): string {
  const params = new URLSearchParams({ tab: "steps", open: `${slug}/${page}` });
  return `/monitor/${encodeURIComponent(slug)}?${params}`;
}

export function issueStepsPage(slug: string, value: string | string[] | undefined): string | null {
  if (typeof value !== "string" || !value.startsWith(`${slug}/`)) return null;
  return /^p\d{3,6}$/.test(value.slice(slug.length + 1)) ? value : null;
}
