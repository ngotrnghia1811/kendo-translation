"use client";
import { useEffect, useState } from "react";
import { THEME_LABELS, THEME_NAMES, type ThemeName } from "@/lib/htv-settings";

// Switch of the five themes (unit UXC step C, round 58 answer 6. Unit RC1, round 63 answer 7). It sits in the Theme tab.
// A click sets data-theme on <html> at once and calls PUT /api/theme (cookie, and the account when the user is signed in).
export const THEME_EVENT = "htv-theme";

// Round 63 answer 7 (Q-A 2026-10-28 l311): Sepia and two Solarized themes join Light and High-contrast dark.
const OPTIONS: { value: ThemeName; label: string }[] = THEME_NAMES.map((value) => ({ value, label: THEME_LABELS[value] }));

export function useThemeSwitch(initial: ThemeName) {
  const [theme, setTheme] = useState<ThemeName>(initial);
  // Another part of the page changed the theme (the reader settings, or the default of the reader pages). Follow it.
  useEffect(() => {
    const on = (e: Event) => setTheme((e as CustomEvent<ThemeName>).detail);
    window.addEventListener(THEME_EVENT, on);
    return () => window.removeEventListener(THEME_EVENT, on);
  }, []);
  async function pick(t: ThemeName) {
    if (t === theme) return;
    setTheme(t);
    document.documentElement.setAttribute("data-theme", t);
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: t }));
    await fetch("/api/theme", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ theme: t }) });
  }
  return { theme, pick };
}

// Unit VW144 step b (Q-A 3:195.2 row B4): the same theme buttons move into the tab.
export default function ThemeSwitch({ theme, onPick }: { theme: ThemeName; onPick: (theme: ThemeName) => void }) {
  return (
    <div role="group" aria-label="Color theme" className="flex flex-wrap gap-1 text-sm" data-theme-switch>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={theme === o.value}
          onClick={() => onPick(o.value)}
          className={"rounded border border-line px-2.5 py-1 max-md:min-h-11 " + (theme === o.value ? "bg-accent font-semibold text-white" : "text-foreground")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
