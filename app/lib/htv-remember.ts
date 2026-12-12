import "server-only";
import { cookies } from "next/headers";

/*
 * Unit VW168 (Q-A 5:1.8): "Remember me" on the sign-in form.
 * A ticked box keeps today's rule: the token cookie lives as long as the token (see cookieOptions in htv-session.ts).
 * An unticked box makes a session cookie: the cookie has no maxAge, so the browser drops it when it closes.
 * A second cookie (the marker) records the choice, so that a token refresh and the view cookie keep a session cookie a session cookie.
 * Limits: some browsers restore session cookies after a restart, so this is not a sure sign-out.
 * The PocketBase token itself stays valid until it ends (432000 s = 5 days, Not verified on the live server).
 */

export const SESSION_ONLY_COOKIE = "htv_session_only";

/** Only the boolean false means "do not remember". A missing value or any other value counts as true, so old callers keep today's behavior. */
export function wantsRemember(value: unknown): boolean {
  return value !== false;
}

/** The same options without the `maxAge` key. A `maxAge` of 0 or less would delete the cookie, so the key must not exist. */
export function withoutMaxAge<T extends { maxAge?: number }>(options: T): Omit<T, "maxAge"> {
  const copy = { ...options };
  delete copy.maxAge;
  return copy;
}

/** True when the marker cookie says that the last sign-in was not remembered. */
export async function isSessionOnly(): Promise<boolean> {
  return (await cookies()).get(SESSION_ONLY_COOKIE)?.value === "1";
}

/** Set the marker (`sessionOnly` true, with the given options that hold no maxAge) or delete a leftover marker (false). Route handler only. */
export async function writeSessionOnlyMarker(sessionOnly: boolean, options: object): Promise<void> {
  const jar = await cookies();
  if (sessionOnly) jar.set(SESSION_ONLY_COOKIE, "1", options);
  else jar.delete(SESSION_ONLY_COOKIE);
}

/** Delete the marker. Sign out and a password change call it through clearTokenCookie. */
export async function clearSessionOnlyMarker(): Promise<void> {
  (await cookies()).delete(SESSION_ONLY_COOKIE);
}
