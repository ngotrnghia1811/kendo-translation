"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import ThemeSwitch from "./ThemeSwitch";
import NavMenuButton, { NAV_MENU_ID, navMenuClass } from "./NavMenuButton";
import BandRoles from "./BandRoles";
import BandUser from "./BandUser";
import ViewAsSelect from "./ViewAsSelect";
import { BAND_SIGNED_OUT, type BandInfo } from "@/lib/band-rules";
import type { ThemeName } from "@/lib/htv-settings";

// Unit VW144 step a (plan item P73; owner visual issue c5gnturf5v60pbu of 2026-12-03 11:07 PST; Q-A 3:191.5 rows S1 to S6, Q-A 3:192.2 "Both", Q-A 3:192.3 rows R1 to R4):
// the top band is ONE band on every screen. Left: the role buttons (Reader, Translator, Admin, by the role of the person; the Admin button is a menu), no page name (R1).
// Right: the select "View as" (admin only), the theme switch (it moves into a Settings popup in step b), and the name button with Profile and Sign out (R2).
// The seven Monitor tabs of this file are gone: the 6 Monitor items sit in the Admin menu, group "Monitor (this Mac only)" (R3), and "Human translation" is the Translator button.
// A person on this Mac with no Admin button (signed out, reader, translator, or an admin in a view) gets a Monitor button with the same 6 items (my guard row, Q-A pending).
// The rules are in lib/band-rules.ts. Older notes of this file stay true for the phone form and the colors:
// Unit VW92 (round 91), Q-A 3:7.6: at 390 px the whole page scrolled sideways. Below 768 px the bar wraps onto more lines. From 768 px up the classes give the desktop bar.
// Unit VW99 (Q-A 3:27.4 "B, A plus colored bands"): the bar is a dark red band with light text (theme variables --band and --band-ink, 7 to 1 in all 5 themes).
// The open role button is filled and bold, so the color is not the only sign. The theme switch keeps its paper box.
// Unit VW100 (Q-A 3:29.2 "Compact top bar in VW100"): below 768 px the closed band shows one button "Menu" (about 48 px high, before 256 px). A tap on "Menu" opens the role
// buttons and the theme switch below it. A second tap, Escape, a link click and a route change close it. From 768 px up the two wrappers have display: contents (md:contents),
// so the buttons and the right group are flex items of the header and the Menu button is hidden.
// [unit default VW100] The menu state is the path where the menu was opened: a new path closes it without an effect.
export default function Nav({ monitor, theme, info = BAND_SIGNED_OUT }: { monitor: boolean; theme: ThemeName; info?: BandInfo }) {
  const path = usePathname() ?? "/";
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === path;
  const headerRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenPath(null);
      // Focus goes back to the button, so that it does not stay on a link that the close hides.
      if (headerRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <header ref={headerRef} data-top-band className="border-b border-line bg-band text-band-ink px-6 py-2 flex flex-wrap md:flex-nowrap items-center gap-x-4">
      <div className="max-md:flex max-md:basis-full max-md:items-center max-md:justify-between max-md:gap-3 md:contents">
        <NavMenuButton open={open} onToggle={() => setOpenPath(open ? null : path)} buttonRef={buttonRef} />
      </div>
      <div id={NAV_MENU_ID} data-top-menu className={navMenuClass(open)}>
        <BandRoles info={info} monitor={monitor} onNavigate={() => setOpenPath(null)} />
        <div className="flex flex-wrap items-center gap-3 max-md:mt-2 md:ml-auto md:flex-nowrap" data-band-right>
          <ViewAsSelect />
          <div className="-mb-2">
            <ThemeSwitch theme={theme} />
          </div>
          <BandUser info={info} />
        </div>
      </div>
    </header>
  );
}
