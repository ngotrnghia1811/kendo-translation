import type { Metadata } from "next";
import Link from "next/link";
import AdminHome from "@/components/AdminHome";
import { ADMIN_BOOKS_ITEM } from "@/lib/band-rules";
import { requireAdmin } from "@/lib/htv-session";
import { monitorEnabled } from "@/lib/monitor";
import { waitingReadersOfSession } from "@/lib/waiting-readers";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin" };

// Unit VW144 step a (plan item P73, Q-A 3:192.2 "Both"): the home page of the Admin button. A card per admin page, and on this Mac a card per Monitor page.
// Only the admin role opens it (requireAdmin: another signed-in role goes to /read, a visitor goes to /sign-in).
export default async function AdminHomePage() {
  const s = await requireAdmin("/admin");
  if ("down" in s) return <p role="alert" className="text-red-700">{s.down}</p>;
  // Unit VW166 (Q-A 5:1.6): the card of the accounts page shows the number of readers that wait for approval. A fault gives null and the card shows no number.
  const [monitor, waiting] = await Promise.all([monitorEnabled(), waitingReadersOfSession(s)]);
  if (monitor) return <AdminHome monitor waiting={waiting} />;
  return (
    <>
      <AdminHome monitor={false} waiting={waiting} />
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Link href={ADMIN_BOOKS_ITEM.href} data-admin-card className="block rounded border border-line bg-white p-4 hover:underline">
          <span className="block text-lg font-semibold">{ADMIN_BOOKS_ITEM.label}</span>
          <span className="mt-1 block text-sm text-muted">See which pages readers can see on the live site.</span>
        </Link>
      </div>
    </>
  );
}
