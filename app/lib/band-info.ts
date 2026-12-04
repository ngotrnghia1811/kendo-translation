import "server-only";
import { getSession } from "./htv-session";
import { BAND_SIGNED_OUT, type BandInfo } from "./band-rules";
import type { ViewInfo } from "./view-as-server";

// Unit VW144 step a (plan item P73, Q-A 3:191.5, 3:192.2, 3:192.3): the root layout reads the session ONCE and gives the top band what it needs: the role, the name and the
// e-mail address (the same text that the Reader bar got as props before), and no token. The View as flags (unit VW119) come from the same read, so the layout makes no
// second call to PocketBase. A fault of PocketBase gives a signed-out band and breaks no page (the rule of viewInfo in lib/view-as-server.ts).
// This file is new on purpose (VW77a: the dev server keeps old module instances).

export interface BandData {
  view: ViewInfo;
  band: BandInfo;
}

export async function bandData(): Promise<BandData> {
  try {
    const s = await getSession();
    if (!s) return { view: { admin: false, view: null }, band: BAND_SIGNED_OUT };
    return {
      view: s.realRole === "admin" ? { admin: true, view: s.view } : { admin: false, view: null },
      band: { signedIn: true, role: s.user.role, name: s.user.name, email: s.user.email, approved: s.user.approved, link: false },
    };
  } catch {
    return { view: { admin: false, view: null }, band: BAND_SIGNED_OUT };
  }
}
