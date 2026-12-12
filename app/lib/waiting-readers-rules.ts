// Unit VW166 (Q-A 5:1.6 "Count in the admin menu"): the pure rules for the number of readers that wait for approval. No server code here, so the top band and a plain test can import it.
// This file is new on purpose (VW77a: the dev server keeps old module instances).

/** The label of the admin item "Readers": `Readers (N)` when N readers wait (N is a whole number of 1 or more), else `Readers`. A null, an undefined or a bad number shows no count. */
export function readersLabel(waiting: number | null | undefined): string {
  return typeof waiting === "number" && Number.isInteger(waiting) && waiting >= 1 ? `Readers (${waiting})` : "Readers";
}

/** The admin items with the new label on the item of the accounts page. The menu and the cards of the Admin home both call this, so they show the same text. */
export function withWaitingCount<T extends { href: string; label: string }>(items: readonly T[], waiting: number | null | undefined): T[] {
  return items.map((i) => (i.href === "/admin/readers" ? { ...i, label: readersLabel(waiting) } : { ...i }));
}
