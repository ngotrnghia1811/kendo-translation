"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAnchorPlace } from "./useAnchorPlace";
import { itemOpen, type MenuGroup } from "@/lib/band-rules";

/*
 * Unit VW144 step a (plan item P73, Q-A 3:192.2 "Both", 3:192.3): one pop-up menu for the top band. The Admin button, the Monitor button (this Mac, a person with no Admin button)
 * and the name button use it. The menu opens just under its button (unit VW142, hook useAnchorPlace). Escape, a click outside, a click on an entry and a page change close it.
 * On a phone (below 768 px) the menu is not a floating pop-up. It opens inside the Menu of the band, below its button (the hook writes nothing under 768 px).
 * The state is the path where the menu was opened, so a new path closes it with no effect (the rule of Nav.tsx, unit VW100).
 */

/** The classes of a band button. The open page has a filled button and bold text, so the color is not the only sign (unit VW99). */
export function bandButtonClass(active: boolean): string {
  return (
    "inline-flex min-h-9 items-center gap-1 rounded border border-band-ink px-3 py-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-band-ink max-md:min-h-11 " +
    (active ? "bg-band-ink font-semibold text-band" : "text-band-ink hover:underline")
  );
}

const here = itemOpen;

/** The entries of the groups. A component of its own, so that a test can draw an open menu without a browser. */
export function BandMenuItems({ groups, path, onPick }: { groups: MenuGroup[]; path: string; onPick?: () => void }) {
  return (
    <>
      {groups.map((g, gi) => (
        <div key={gi} role="group" aria-label={g.title ?? undefined} className={gi > 0 ? "mt-1 border-t border-line pt-1" : ""}>
          {g.title ? <div className="px-4 py-1 text-xs font-semibold uppercase tracking-wide text-muted">{g.title}</div> : null}
          {g.items.map((i) => (
            <Link
              key={i.href}
              role="menuitem"
              href={i.href}
              onClick={onPick}
              aria-current={here(path, i.href) ? "page" : undefined}
              className={"block min-h-9 px-4 py-2 hover:underline max-md:min-h-11 " + (here(path, i.href) ? "font-semibold" : "")}
            >
              {i.label}
            </Link>
          ))}
        </div>
      ))}
    </>
  );
}

export default function BandMenu({
  id,
  label,
  active = false,
  side = "left",
  children,
}: {
  id: string;
  label: string;
  active?: boolean;
  /** The class place of the pop-up before the browser code measures it: the left or the right edge. */
  side?: "left" | "right";
  children: (close: () => void) => ReactNode;
}) {
  const path = usePathname() ?? "/";
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === path;
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useAnchorPlace(panel, `[data-band-menu-button="${id}"]`, open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenPath(null);
      button.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpenPath(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);
  return (
    <div ref={root} className="relative max-md:w-full" data-band-menu={id}>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-current={active ? "page" : undefined}
        data-band-menu-button={id}
        onClick={() => setOpenPath(open ? null : path)}
        className={bandButtonClass(active) + " max-md:w-full max-md:justify-between"}
      >
        <span>{label}</span>
        <svg aria-hidden="true" focusable="false" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 3.5L5 6.5L8 3.5" />
        </svg>
      </button>
      {open ? (
        <div
          ref={panel}
          role="menu"
          aria-label={label}
          data-band-menu-panel={id}
          className={"z-50 min-w-[12rem] rounded border border-line bg-white py-1 text-sm text-foreground shadow-lg md:fixed md:top-14 max-md:mt-1 " + (side === "right" ? "md:right-4" : "md:left-4")}
        >
          {children(() => setOpenPath(null))}
        </div>
      ) : null}
    </div>
  );
}
