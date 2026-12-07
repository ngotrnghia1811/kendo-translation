"use client";

import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { changeBookPreferences, orderBooks, type BookChange, type BookOrderRow, type BookPreferences } from "@/lib/reader-pins";

type ListState = {
  preferences: BookPreferences;
  pending: boolean;
  error: string;
  save: (change: BookChange) => void;
  list: RefObject<HTMLUListElement | null>;
};

const BookListContext = createContext<ListState | null>(null);
const SAVE_FAILED = "The book list change was not saved. Try again.";
const FOLDS = "details[data-fold-book], details[data-book-series]";

export function useBookList() {
  const state = useContext(BookListContext);
  if (!state) throw new Error("Book list controls require book preferences.");
  return state;
}

export function BookListPreferences({ initial, children }: { initial: BookPreferences; children: ReactNode }) {
  const [preferences, setPreferences] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const list = useRef<HTMLUListElement>(null);
  const moved = useRef<{ open: Map<string | undefined, boolean>; focus?: string } | null>(null);

  function rememberFolds() {
    const open = new Map(Array.from(list.current?.querySelectorAll<HTMLDetailsElement>(FOLDS) ?? [], (fold) => [fold.dataset.fold, fold.open]));
    const focus = (document.activeElement as HTMLElement | null)?.dataset.bookPin;
    moved.current = { open, focus };
  }

  // A book can move out of a series. Keep its native fold and keyboard focus in the new place.
  useLayoutEffect(() => {
    const before = moved.current;
    if (!before) return;
    moved.current = null;
    for (const fold of list.current?.querySelectorAll<HTMLDetailsElement>(FOLDS) ?? []) {
      const old = before.open.get(fold.dataset.fold);
      if (old !== undefined && old !== fold.open) fold.open = old;
    }
    if (before.focus && document.activeElement === document.body) {
      const button = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("[data-book-pin]") ?? []).find((button) => button.dataset.bookPin === before.focus);
      const closedSeries = button?.closest<HTMLDetailsElement>("details[data-book-series]:not([open])");
      if (closedSeries) closedSeries.open = true;
      button?.focus({ preventScroll: true });
    }
  }, [preferences]);

  async function save(change: BookChange) {
    if (busy.current) return;
    busy.current = true;
    const before = preferences;
    setPending(true);
    setError("");
    rememberFolds();
    setPreferences(changeBookPreferences(before, change));
    try {
      const r = await fetch("/api/read/book-preferences", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });
      if (!r.ok) throw new Error(SAVE_FAILED);
    } catch {
      rememberFolds();
      setPreferences(before);
      setError(SAVE_FAILED);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return <BookListContext.Provider value={{ preferences, pending, error, save: (change) => void save(change), list }}>{children}</BookListContext.Provider>;
}

export function BookPinButton({ id, title }: { id: string; title: string }) {
  const { preferences, pending, save } = useBookList();
  const pinned = preferences.pins.includes(id);
  return (
    <button type="button" data-book-pin={id} data-pinned={pinned || undefined} aria-label={`${pinned ? "Unpin" : "Pin"} ${title}`} aria-disabled={pending || undefined}
      className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-current bg-background text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!pending) save({ itemId: id, pinned: !pinned });
      }}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill={pinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 3h8l-1 7 3 3v2H6v-2l3-3-1-7ZM12 15v6" />
      </svg>
    </button>
  );
}

export type BookListEntry = BookOrderRow & { row: ReactNode; series?: { id: string; summary: ReactNode } };

export function BookGroups({ books }: { books: BookListEntry[] }) {
  const { preferences, error, list } = useBookList();
  const { pinned, other } = orderBooks(books, preferences);
  const rows: ReactNode[] = pinned.length ? [
    <li key="pinned-heading" className="py-1 text-sm font-semibold" data-pinned-heading>Pinned ({pinned.length})</li>,
    ...pinned.map((book) => book.row),
    ...(other.length ? [<li key="other-heading" className="py-1 text-sm font-semibold" data-other-heading>Other books</li>] : []),
  ] : [];
  // Keep the existing series folds in the default order. A selected sort orders individual books.
  for (let i = 0; i < other.length;) {
    const book = other[i++];
    const series = preferences.sort === "default" ? book.series : undefined;
    if (!series) {
      rows.push(book.row);
      continue;
    }
    const members = [book.row];
    while (other[i]?.series?.id === series.id) members.push(other[i++].row);
    rows.push(
      <li key={series.id}>
        <details data-fold={series.id} data-fold-level={2} data-book-series className="rounded border border-line bg-white/60">
          <summary className="flex min-h-[44px] cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-0 px-3 py-2 md:min-h-0">{series.summary}</summary>
          <ul className="px-3 pb-3">{members}</ul>
        </details>
      </li>,
    );
  }
  return (
    <>
      {error ? <p role="alert" className="mb-2 text-sm text-foreground">{error}</p> : null}
      <ul ref={list} data-book-groups>{rows}</ul>
    </>
  );
}
