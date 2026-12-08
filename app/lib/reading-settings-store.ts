import { BAND_SETTINGS_TABS, PANES_SETTINGS_TAB } from "./band-settings";
import type { PaneId } from "./htv-settings";
import type { ReaderSettings } from "./htv-settings";
import type { EffectiveSettings } from "./reader-layout";
import type { ReaderView } from "./reader-links";

export const READING_SETTINGS_TABS = [...BAND_SETTINGS_TABS, { id: "reading", label: "Reading" }] as const;
export type BandSettingsTab = (typeof READING_SETTINGS_TABS)[number]["id"] | typeof PANES_SETTINGS_TAB.id;
type Opener = "band" | "phone";

type ReadingScreen = { path: string; at: number | null; approved: boolean; firstVisit: boolean; s: Pick<EffectiveSettings, "focus"> };
type ReadingScope = ReadingScreen & { owner: string; view: ReaderView };
type ReadingController = ReadingScope & {
  s: EffectiveSettings;
  onChange: (patch: ReaderSettings) => void;
  onOpen: () => void;
};

type SettingsPopup = { path: string; source: Opener; opener: HTMLButtonElement; tab: BandSettingsTab };

// Unit VW144 step c (Q-A 3:23.2 rows C1 and C5, Q-A 3:23.4 row C3, Q-A 3:23.3 row C6).
export function settingsTabs(path: string, reading: ReadingScreen | null, panes: { path: string; ids: readonly PaneId[] } | null = null) {
  const tabs = /^\/read\/[^/]+$/.test(path) && reading?.path === path && reading.at !== null && reading.approved && !reading.s.focus && !reading.firstVisit
    ? READING_SETTINGS_TABS : BAND_SETTINGS_TABS;
  return panes?.path === path && panes.ids.length > 0 ? [...tabs, PANES_SETTINGS_TAB] : tabs;
}

export function initialSettingsTab(tabs: ReturnType<typeof settingsTabs>): BandSettingsTab {
  return tabs.some(({ id }) => id === "reading") ? "reading" : "theme";
}

// Unit VW144 step c (Q-A 3:23.5 row C4): close the pop-up when the reader enters focus mode.
export function closeOnReaderChange(path: string, before: ReadingScope | null, after: ReadingScope | null): boolean {
  if (after?.path === path && (after.firstVisit || (after.s.focus && !before?.s.focus))) return true;
  return before?.path === path && (after?.path !== path || before.owner !== after.owner || before.at !== after.at || before.view !== after.view);
}

// Unit VW144 step c: share the current controls and the open request across the layout and the Reader.
let reading: ReadingController | null = null;
let popup: SettingsPopup | null = null;
const listeners = new Set<() => void>();

export function subscribeSettings(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const noSettings = () => null;
export const getReadingSettings = () => reading;
export const getSettingsPopup = () => popup;

export function setReadingSettings(next: ReadingController) {
  const before = reading;
  reading = next;
  if (popup && closeOnReaderChange(popup.path, before, next)) popup = null;
  listeners.forEach((listener) => listener());
}

export function clearReadingSettings(owner: string) {
  if (reading?.owner !== owner) return;
  if (popup?.path === reading.path) popup = null;
  reading = null;
  listeners.forEach((listener) => listener());
}

export function closeSettingsPopup() {
  if (!popup) return;
  popup = null;
  listeners.forEach((listener) => listener());
}

export function toggleSettingsPopup(path: string, source: Opener, opener: HTMLButtonElement) {
  const current = reading?.path === path ? reading : null;
  const tab = initialSettingsTab(settingsTabs(path, current));
  if (current?.firstVisit || (source === "phone" && tab !== "reading")) return;
  if (popup?.path === path && popup.source === source) {
    closeSettingsPopup();
    return;
  }
  popup = { path, source, opener, tab };
  current?.onOpen();
  listeners.forEach((listener) => listener());
}
