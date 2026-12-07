export const BOOK_SORT = {
  default: "Default order",
  title: "Title A to Z",
  author: "Author A to Z",
  translated: "Most translated first",
} as const;

export type BookSort = keyof typeof BOOK_SORT;
export type BookPreferences = { pins: string[]; sort: BookSort };
export type BookChange = { itemId: string; pinned: boolean } | { sort: BookSort };

export function isBookSort(value: unknown): value is BookSort {
  return typeof value === "string" && Object.hasOwn(BOOK_SORT, value);
}

export function canUseBookPreferences(session: { user: { id: string; role: string; approved: boolean }; view: string | null; link?: true } | null): boolean {
  return !!session && !!session.user.id && !session.link && !session.view && (session.user.approved || session.user.role === "translator" || session.user.role === "admin");
}

export function changeBookPreferences(old: BookPreferences, change: BookChange): BookPreferences {
  if ("sort" in change) return { ...old, sort: change.sort };
  return { ...old, pins: change.pinned ? [...new Set([...old.pins, change.itemId])] : old.pins.filter((id) => id !== change.itemId) };
}

export type BookOrderRow = { id: string; title: string; author: string; translated: number | null };
const collator = new Intl.Collator("en");

export function orderBooks<T extends BookOrderRow>(books: T[], preferences: BookPreferences): { pinned: T[]; other: T[] } {
  const pins = new Set(preferences.pins);
  const pinned = books.filter((book) => pins.has(book.id));
  const other = books.filter((book) => !pins.has(book.id));
  const sort = preferences.sort;
  if (sort !== "default") {
    const compare = (a: T, b: T) => sort === "translated"
      ? (b.translated ?? -1) - (a.translated ?? -1)
      : collator.compare(a[sort], b[sort]);
    pinned.sort(compare);
    other.sort(compare);
  }
  return { pinned, other };
}
