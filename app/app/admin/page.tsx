import type { Metadata } from "next";
import AdminHome from "@/components/AdminHome";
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
  return <AdminHome monitor={monitor} waiting={waiting} />;
}
