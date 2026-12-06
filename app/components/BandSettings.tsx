"use client";
import { useEffect, useRef, useState, type Ref } from "react";
import { usePathname } from "next/navigation";
import { bandButtonClass } from "./BandMenu";
import ThemeSwitch, { useThemeSwitch } from "./ThemeSwitch";
import { useAnchorPlace } from "./useAnchorPlace";
import { BAND_SETTINGS_TABS } from "@/lib/band-settings";
import type { ThemeName } from "@/lib/htv-settings";

const PANEL_ID = "band-settings";

export function BandSettingsPanel({ panel, theme, onPick, onClose }: {
  panel?: Ref<HTMLDivElement>;
  theme: ThemeName;
  onPick: (theme: ThemeName) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<(typeof BAND_SETTINGS_TABS)[number]["id"]>(BAND_SETTINGS_TABS[0].id);
  return (
    <div ref={panel} id={PANEL_ID} role="dialog" aria-label="Settings" data-band-settings-panel
      className="z-50 rounded border border-line bg-white p-3 text-sm text-foreground shadow-lg md:fixed md:right-4 md:top-14 md:w-72 max-md:mt-1">
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-line pb-2">
        <div role="tablist" aria-label="Settings" className="flex gap-2">
          {BAND_SETTINGS_TABS.map(({ id, label }) => (
            <button key={id} id={`${PANEL_ID}-${id}-tab`} type="button" role="tab" aria-selected={tab === id}
              aria-controls={`${PANEL_ID}-${id}-panel`} onClick={() => setTab(id)}
              className="rounded border border-line px-3 py-1 aria-selected:font-semibold max-md:min-h-11">
              {label}
            </button>
          ))}
        </div>
        <button type="button" data-band-settings-close onClick={onClose} className="rounded border border-line px-3 py-1 max-md:min-h-11">Close</button>
      </div>
      {tab === "theme" ? (
        <div role="tabpanel" id={`${PANEL_ID}-theme-panel`} aria-labelledby={`${PANEL_ID}-theme-tab`}>
          <ThemeSwitch theme={theme} onPick={onPick} />
        </div>
      ) : null}
    </div>
  );
}

// Unit VW144 step b (Q-A 3:195.2 rows B1 to B5): keep the theme state when the panel closes.
export default function BandSettings({ theme: initial }: { theme: ThemeName }) {
  const path = usePathname() ?? "/";
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === path;
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const { theme, pick } = useThemeSwitch(initial);
  useAnchorPlace(panel, "[data-band-settings-open]", open);

  const close = () => {
    setOpenPath(null);
    button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    // Unit VW144 step b (Q-A 3:195.2 row B5): one Escape closes the band pop-up before the Reader panels.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Element) || panel.current?.contains(target) || button.current?.contains(target)) return;
      if (!target.closest("a[href], button, input, select, textarea, [tabindex], [contenteditable]")) e.preventDefault();
      close();
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <div className="relative max-md:w-full">
      <button ref={button} type="button" data-band-settings-open aria-haspopup="dialog" aria-expanded={open}
        aria-controls={open ? PANEL_ID : undefined} className={bandButtonClass(open) + " max-md:w-full"}
        onClick={() => setOpenPath(open ? null : path)}>
        Settings
      </button>
      {open ? <BandSettingsPanel panel={panel} theme={theme} onPick={pick} onClose={close} /> : null}
    </div>
  );
}
