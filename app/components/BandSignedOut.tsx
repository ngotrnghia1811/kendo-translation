"use client";
import Link from "next/link";
import { bandButtonClass } from "./BandMenu";
import { signedOutButtons, type BandInfo } from "@/lib/band-rules";

// Unit VW158 (Q-A 3:41.4): put the account links before Settings.
export default function BandSignedOut({ path, info }: { path: string; info: BandInfo }) {
  return signedOutButtons(path, info).map(({ href, label }) => (
    <Link key={href} href={href} className={bandButtonClass(false)}>
      {label}
    </Link>
  ));
}
