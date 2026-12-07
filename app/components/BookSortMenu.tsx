"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BOOK_SORT, type BookSort } from "@/lib/reader-pins";
import { useBookList } from "./BookListPreferences";

const control = "min-h-[40px] text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground";
const sorts = Object.entries(BOOK_SORT) as [BookSort, string][];

export default function BookSortMenu() {
  const { preferences, pending, save } = useBookList();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();

  function close(focus: boolean) {
    setOpen(false);
    if (focus) button.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        const target = event.target;
        const control = target instanceof Element && target.closest("a,button,input,select,textarea,summary,[tabindex]");
        close(!control);
      }
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return (
    <div ref={root} className="absolute inset-e-2 top-0.5 z-10" data-book-sort>
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? panelId : undefined} aria-disabled={pending || undefined}
        className={`${control} rounded border border-current bg-background px-2 text-sm`} onClick={() => { if (!pending || open) setOpen(!open); }}>
        Sort <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div ref={panel} id={panelId} role="menu" aria-label="Sort" className="absolute inset-e-0 top-full mt-1 w-48 max-w-[calc(100vw-2rem)] rounded border border-line bg-background p-1 shadow-lg"
          onBlur={(event) => { if (!root.current?.contains(event.relatedTarget)) close(false); }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              close(true);
            } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
              event.preventDefault();
              const entries = Array.from(event.currentTarget.querySelectorAll("button"));
              const index = entries.indexOf(document.activeElement as HTMLButtonElement);
              const last = entries.length - 1;
              const next = event.key === "Home" ? 0 : event.key === "End" ? last : (index + (event.key === "ArrowDown" ? 1 : last)) % entries.length;
              entries[next]?.focus();
            }
          }}>
          {sorts.map(([sort, label]) => (
            <button key={sort} type="button" role="menuitemradio" aria-checked={preferences.sort === sort} tabIndex={-1}
              className={`${control} block w-full rounded px-2 text-start text-sm hover:underline ${preferences.sort === sort ? "font-bold" : ""}`}
              onClick={() => {
                if (!pending && sort !== preferences.sort) save({ sort });
                close(true);
              }}>{label}</button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
