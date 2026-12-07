import "server-only";
import { getSession } from "./htv-session";
import { hasLinkCookie } from "./view-link-cookie";

/** Call only after the Details page checks the local Monitor setting. */
export async function canSeeBookIssues(): Promise<boolean> {
  try {
    if (await hasLinkCookie()) return false;
    return (await getSession())?.user.role === "admin";
  } catch {
    // If the session cannot be read, do not show the tab or read issue files.
    return false;
  }
}
