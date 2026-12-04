"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import BandMenu from "./BandMenu";
import { isSignInPath, nameLabel, profileLine, signOutTarget, type BandInfo } from "@/lib/band-rules";
import { clearOfflineCopies } from "@/lib/offline-copy-client"; // unit VW131

/*
 * Unit VW144 step a (plan item P73; Q-A 3:191.5 row S2, Q-A 3:192.3 row R2): the name button at the right of the top band. It shows the part of the e-mail address before the "@" sign
 * and opens a small menu: Profile (with the full address and the role) and Sign out. The text "Signed in as ..." and the red Sign out button of the old bars are gone.
 * A visitor of a view-only link (unit VW120) has no name button, and the sign-in and sign-up pages have none.
 */

/** The entries of the name menu. A component of its own, so that a test can draw them without a browser. */
export function UserMenuItems({ info, onPick, onSignOut, busy = false }: { info: BandInfo; onPick?: () => void; onSignOut?: () => void; busy?: boolean }) {
  return (
    <div>
      <div className="px-4 py-1 text-xs text-muted" data-profile-line>
        {profileLine(info)}
      </div>
      <Link role="menuitem" href="/profile" onClick={onPick} data-profile-link className="block min-h-9 px-4 py-2 hover:underline max-md:min-h-11">
        Profile
      </Link>
      <button type="button" role="menuitem" onClick={onSignOut} disabled={busy} data-sign-out className="block min-h-9 w-full px-4 py-2 text-left hover:underline disabled:opacity-50 max-md:min-h-11">
        Sign out
      </button>
    </div>
  );
}

export default function BandUser({ info }: { info: BandInfo }) {
  const router = useRouter();
  const path = usePathname() ?? "/";
  const [busy, setBusy] = useState(false);
  if (!info.signedIn || info.link || isSignInPath(path)) return null;
  async function out() {
    setBusy(true);
    // Unit VW131 (Q-A 3:134.3 row 6, privacy): Sign out removes every offline copy of this device first. It works with no network too.
    await clearOfflineCopies().catch(() => undefined);
    await fetch("/api/htv/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => undefined);
    router.push(signOutTarget(path));
    router.refresh();
  }
  return (
    <span data-user>
      <BandMenu id="user" label={nameLabel(info)} active={/^\/profile(\/|$)/.test(path)} side="right">
        {(close) => <UserMenuItems info={info} onPick={close} onSignOut={out} busy={busy} />}
      </BandMenu>
    </span>
  );
}
