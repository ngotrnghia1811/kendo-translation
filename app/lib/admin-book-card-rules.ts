import { groupVersionPages } from "./version-list-rules";
import { bookSlugsOf, type IssueView } from "./visual-issue-rules";

export interface HumanCounts {
  total: number;
  human: number;
  checked: number;
  agentOnly: number;
}

export function humanCountsOf(book: string, total: number, pages: readonly { pageId: string }[], chosen: Pick<ReadonlySet<string>, "has">, checked: Pick<ReadonlySet<string>, "has">): HumanCounts {
  const prefix = `${book}/`;
  const ids = new Set(pages.map(({ pageId }) => pageId).filter((id) => id.startsWith(prefix) && /^p\d+$/.test(id.slice(prefix.length))));
  const groups = groupVersionPages([...ids].map((pageId) => ({ pageId })), {}, { chosen, checked });
  const out = { total, human: 0, checked: 0, agentOnly: 0 };
  for (const group of groups) for (const page of group.pages) {
    if (page.statuses.includes("Human shown")) out.human++;
    if (page.statuses.includes("Checked")) out.checked++;
    if (page.statuses.includes("Agent text only")) out.agentOnly++;
  }
  return out;
}

export interface BookIssues {
  open: number;
  resolved: number;
  newest: IssueView[];
  limit: boolean;
}

export function issuesOfBook(book: string, issues: readonly IssueView[], total: number): BookIssues {
  const own = issues.filter((issue) => bookSlugsOf([issue.pageUrl]).includes(book));
  const open = own.filter((issue) => issue.state === "open");
  return {
    open: open.length, resolved: own.length - open.length,
    newest: open.sort((a, b) => b.created.localeCompare(a.created)).slice(0, 5),
    limit: total >= 1000,
  };
}
