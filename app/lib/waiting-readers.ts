import "server-only";
import { loadConfig } from "./config";
import { q } from "./pb";
import type { Session } from "./htv-session";

// Unit VW166 (Q-A 5:1.6 "Count in the admin menu"): how many readers wait for approval. One small PocketBase read with the token of an admin (PocketBase checks the role).
// The filter is the same as `waiting` in components/AdminReaders.tsx: role reader, not approved, not disabled. A fault of any kind gives null, so that the page loads as before.
// No e-mail, no polling. This file is new on purpose (VW77a: the dev server keeps old module instances).

/** The path of the read: only the first record, only its ID, and the total (`totalItems`) that PocketBase counts for the filter. */
export function waitingReadersPath(): string {
  const filter = `role=${q("reader")} && approved=false && disabled=false`;
  return `/api/collections/users/records?page=1&perPage=1&fields=id&skipTotal=false&filter=${encodeURIComponent(filter)}`;
}

export async function waitingReaderCount(token: string): Promise<number | null> {
  try {
    const { pocketbaseUrl } = await loadConfig();
    const res = await fetch(pocketbaseUrl + waitingReadersPath(), {
      method: "GET",
      headers: { Accept: "application/json", Authorization: token },
      cache: "no-store",
    });
    if (res.status < 200 || res.status >= 300) return null;
    const data: unknown = await res.json();
    const n = data && typeof data === "object" ? (data as Record<string, unknown>).totalItems : undefined;
    return typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
}

/**
 * The count for the top band and the page /admin, from the session. Only a real admin outside a view makes the call. Nobody else gets a number: the answer is undefined (not asked).
 * The caller passes the session, so the files of the top band never hold the token (the rule of scripts/vw144a-test.mjs: no token in the band files).
 */
export async function waitingReadersOfSession(s: Pick<Session, "token" | "realRole" | "view">): Promise<number | null | undefined> {
  return s.realRole === "admin" && s.view === null ? waitingReaderCount(s.token) : undefined;
}
