"use client";
import Link from "next/link";
import type { Role } from "@/lib/htv-types";

// Unit VW144 step a (plan item P73; owner visual issue c5gnturf5v60pbu: "Move everything into top bar"; Q-A 3:191.5 row S3, Q-A 3:192.3 rows R2 and R4):
// the second bar of text links is gone. The links Read, Readers, Human versions, Visual issues and Links, the text "Signed in as", the red Sign out button, and the select "View as"
// now sit in the top band (components/Nav.tsx: role buttons, Admin menu, name button). This component keeps its props, so the pages that call it need no change.
// What stays: the link "All books" inside the page header (row S3), for a page that has a `backHref`. A page with no `backHref` draws nothing here.
// Older notes: round 54 answer 9 (Q-A 2026-10-28 l128): sign-in on this view only. Unit VW105 (Q-A 3:61.2): the old bar had the links of the Reader bar. Unit VW119: the select View as moved to the band.
export default function HtvBar({ backHref }: { name?: string; email?: string; role?: Role; backHref?: string }) {
  if (!backHref) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line pb-2 text-sm" data-htv-bar>
      <nav aria-label="Translator links" className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Link href={backHref} className="text-accent underline">
          All books
        </Link>
      </nav>
    </div>
  );
}
