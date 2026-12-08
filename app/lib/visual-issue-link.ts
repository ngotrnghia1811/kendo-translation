import "server-only";
import { loadConfig } from "./config";
import { PbError } from "./pb";
import { LINK_DEAD_TEXT, LINK_KEY_HEADER } from "./view-link";
import type { IssueInput } from "./visual-issue-rules";

// Unit VW153 (Q-A 3:29.6 L2 to L4): only the server uses this header, and a PocketBase reply adds no text to an error.
export const LINK_ISSUE_ROLE = "link visitor";
const DAILY_LIMIT = 20;
const LIMIT_TEXT = "This link sent 20 issues today. Try again tomorrow (PST).";

async function linkRequest(key: string, path: string, form?: FormData): Promise<Response> {
  try {
    const { pocketbaseUrl } = await loadConfig();
    return await fetch(`${pocketbaseUrl}/api/collections/${path}`, {
      method: form ? "POST" : "GET",
      headers: { Accept: "application/json", [LINK_KEY_HEADER]: key },
      body: form,
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw new PbError(503, "The issue could not be saved. Try again later.");
  }
}

async function linkSender(key: string): Promise<{ id: string; name: string }> {
  const res = await linkRequest(key, "issue_link_sender/records?perPage=1");
  const data = res.ok ? await res.json().catch(() => null) : null;
  if (!Array.isArray(data?.items)) throw new PbError(503, "The issue could not be saved. Try again later.");
  if (data.items.length === 0) throw new PbError(401, LINK_DEAD_TEXT);
  const row = data.items[0];
  if (typeof row?.id !== "string" || typeof row.name !== "string") throw new PbError(503, "The issue could not be saved. Try again later.");
  if (Number(row.sent_today) >= DAILY_LIMIT) throw new PbError(429, LIMIT_TEXT);
  return { id: row.id, name: row.name };
}

// The screen address keeps its query, but a report never transports the current link key as text.
function containsKey(value: string, key: string): boolean {
  return value.includes(key) || value.replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))).includes(key);
}

export async function createLinkIssue(key: string, fields: IssueInput, png: Blob): Promise<string> {
  if (containsKey(fields.comment, key) || containsKey(fields.pageUrl, key)) {
    throw new PbError(400, "Remove the view-only link from the report and try again.");
  }
  const link = await linkSender(key);
  const form = new FormData();
  form.set("issue_link_id", link.id);
  form.set("link_name", link.name);
  form.set("sender_role", LINK_ISSUE_ROLE);
  form.set("state", "open");
  form.set("comment", fields.comment);
  form.set("page_url", fields.pageUrl);
  form.set("screen_width", String(fields.screenWidth));
  form.set("theme", fields.theme);
  form.set("picture", png, "issue.png");
  const res = await linkRequest(key, "visual_issues/records?fields=id", form);
  if (!res.ok) {
    // A link can end or reach its limit between the metadata read and the atomic insert.
    await linkSender(key);
    throw new PbError(503, "The issue could not be saved. Try again later.");
  }
  const data = await res.json().catch(() => null);
  if (typeof data?.id !== "string") throw new PbError(503, "The issue could not be saved. Try again later.");
  return data.id;
}
