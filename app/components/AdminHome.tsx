import Link from "next/link";
import { ADMIN_BOOKS_ITEM, ADMIN_CARD_TEXT, ADMIN_ITEMS, BLOG_ITEM, LOCAL_ADMIN_ITEMS, type MenuItem } from "@/lib/band-rules";
import { withWaitingCount } from "@/lib/waiting-readers-rules";

// Unit VW144 step a (plan item P73, Q-A 3:192.2 "Both": the Admin button opens a menu and its first line "Admin home" opens a page with a card per item).
// The cards are the same items as the Admin menu (lib/band-rules.ts), so the menu and the page cannot differ. The group Monitor shows on this Mac only (`monitor`).
const MONITOR_TEXT: Record<string, string> = {
  "/": "The Translator runs of the books on this Mac.",
  "/runs": "The lists of the runs.",
  "/books": "The books and their details.",
  "/settings/run": "The Run settings of the books.",
  "/json": "The JSON viewer.",
  "/monitor/issues": "The visual issues that were saved on this Mac.",
  [ADMIN_BOOKS_ITEM.href]: "Open a translated book to readers, or close it.",
  [BLOG_ITEM.href]: "The MAC-RAG blog as a local preview. It is not published.",
};

function Cards({ items, text }: { items: readonly MenuItem[]; text: Record<string, string> }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((i) => (
        <li key={i.href}>
          <Link href={i.href} data-admin-card className="block h-full rounded border border-line bg-white p-4 hover:underline">
            <span className="block text-lg font-semibold">{i.label}</span>
            <span className="mt-1 block text-sm text-muted">{text[i.href] ?? ""}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Unit VW166 (Q-A 5:1.6): `waiting` is the number of readers that wait for approval. The card of the accounts page shows it in the title ("Readers (N)"), as the menu does.
export default function AdminHome({ monitor, waiting }: { monitor: boolean; waiting?: number | null }) {
  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold">Admin</h1>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Admin</h2>
      <Cards items={withWaitingCount(ADMIN_ITEMS, waiting)} text={ADMIN_CARD_TEXT} />
      {monitor ? (
        <>
          <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-muted">Monitor (this Mac only)</h2>
          <Cards items={LOCAL_ADMIN_ITEMS} text={MONITOR_TEXT} />
        </>
      ) : null}
    </div>
  );
}
