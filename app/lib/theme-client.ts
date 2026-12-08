import type { ThemeName } from "@/lib/htv-settings";

// Unit VW157 (Q-A 3:41.5): keep the attribute write before the event.
export const THEME_EVENT = "htv-theme";

export function applyTheme(t: ThemeName) {
  document.documentElement.setAttribute("data-theme", t);
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: t }));
}

export function listenTheme(setTheme: (theme: ThemeName) => void) {
  const on = (e: Event) => setTheme((e as CustomEvent<ThemeName>).detail);
  window.addEventListener(THEME_EVENT, on);
  return () => window.removeEventListener(THEME_EVENT, on);
}
