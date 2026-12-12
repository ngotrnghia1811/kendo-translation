"use client";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type Ref } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { bandButtonClass } from "./BandMenu";
import ThemeSwitch, { useThemeSwitch } from "./ThemeSwitch";
import { useAnchorPlace } from "./useAnchorPlace";
import ReaderSettingsRows from "./ReaderSettingsRows";
import PaneSettingsPicker from "./PaneSettingsPicker";
import { BAND_SETTINGS_TABS } from "@/lib/band-settings";
import { MD_MIN_WIDTH } from "@/lib/anchor-place";
import { CLOSE_BUTTON_CLASS } from "@/lib/close-button-class";
import { getPaneSettings, subscribePaneSettings } from "@/lib/pane-settings-store";
import { closeSettingsPopup, getReadingSettings, getSettingsPopup, noSettings, settingsTabs, subscribeSettings, toggleSettingsPopup, type BandSettingsTab } from "@/lib/reading-settings-store";
import type { ComponentProps } from "react";
import type { ThemeName } from "@/lib/htv-settings";

const PANEL_ID = "band-settings";

export function BandSettingsPanel({ panel, theme, onPick, onClose, tabs = BAND_SETTINGS_TABS, firstTab = "theme", reading, panes, sheet = false }: {
  panel?: Ref<HTMLDivElement>;
  theme: ThemeName;
  onPick: (theme: ThemeName) => void;
  onClose: () => void;
  tabs?: ReturnType<typeof settingsTabs>;
  firstTab?: BandSettingsTab;
  reading?: Pick<ComponentProps<typeof ReaderSettingsRows>, "s" | "onChange">;
  panes?: ComponentProps<typeof PaneSettingsPicker>;
  sheet?: boolean;
}) {
  const [selected, setTab] = useState(firstTab);
  const tab = (selected === "reading" && !reading) || (selected === "panes" && !panes) ? "theme" : selected;
  return (
    <div ref={panel} id={PANEL_ID} role="dialog" aria-label="Settings" data-band-settings-panel
      className={"z-50 border border-line bg-white p-3 text-sm text-foreground shadow-lg " + (sheet
        ? "fixed inset-x-0 bottom-0 max-h-[85vh] overflow-auto rounded-t md:hidden"
        : "rounded md:fixed md:right-4 md:top-14 md:w-72 max-md:mt-1" + (tab !== "theme" ? " md:max-h-[85vh] md:overflow-auto" : ""))}>
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-line pb-2">
        <div role="tablist" aria-label="Settings" className={"flex gap-2" + (panes ? " flex-wrap" : "")}>
          {tabs.map(({ id, label }) => (
            <button key={id} id={`${PANEL_ID}-${id}-tab`} type="button" role="tab" aria-selected={tab === id}
              aria-controls={`${PANEL_ID}-${id}-panel`} onClick={() => setTab(id)}
              className="rounded border border-line px-3 py-1 aria-selected:font-semibold max-md:min-h-11">
              {label}
            </button>
          ))}
        </div>
        <button type="button" data-band-settings-close onClick={onClose} className={CLOSE_BUTTON_CLASS}>Close</button>
      </div>
      {tab === "theme" ? (
        <div role="tabpanel" id={`${PANEL_ID}-theme-panel`} aria-labelledby={`${PANEL_ID}-theme-tab`}>
          <ThemeSwitch theme={theme} onPick={onPick} />
        </div>
      ) : tab === "panes" && panes ? (
        <div role="tabpanel" id={`${PANEL_ID}-panes-panel`} aria-labelledby={`${PANEL_ID}-panes-tab`}>
          <PaneSettingsPicker ids={panes.ids} fields={panes.fields} />
        </div>
      ) : reading ? (
        <div role="tabpanel" id={`${PANEL_ID}-reading-panel`} aria-labelledby={`${PANEL_ID}-reading-tab`}>
          <ReaderSettingsRows s={reading.s} onChange={reading.onChange} />
        </div>
      ) : null}
    </div>
  );
}

// Unit VW144 step b (Q-A 3:195.2 rows B1 to B5): keep the theme state when the panel closes.
export default function BandSettings({ theme: initial }: { theme: ThemeName }) {
  const path = usePathname() ?? "/";
  const request = useSyncExternalStore(subscribeSettings, getSettingsPopup, noSettings);
  const controller = useSyncExternalStore(subscribeSettings, getReadingSettings, noSettings);
  const paneScreen = useSyncExternalStore(subscribePaneSettings, getPaneSettings, noSettings);
  const open = request?.path === path ? request : null;
  const sheet = open?.source === "phone";
  const tabs = settingsTabs(path, controller, sheet ? null : paneScreen);
  const reading = tabs.some(({ id }) => id === "reading") ? controller ?? undefined : undefined;
  const panes = tabs.some(({ id }) => id === "panes") ? paneScreen ?? undefined : undefined;
  const panel = useRef<HTMLDivElement>(null);
  const { theme, pick } = useThemeSwitch(initial);
  useAnchorPlace(panel, "[data-band-settings-open]", open?.source === "band");

  useEffect(() => {
    if (getSettingsPopup()?.path !== path) closeSettingsPopup();
  }, [path]);

  // Unit VW144 step c (Q-A 3:23.3 row C6): keep the sheet on phone widths only.
  useLayoutEffect(() => {
    if (!sheet) return;
    panel.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
    const desktop = window.matchMedia(`(min-width: ${MD_MIN_WIDTH}px)`);
    const onWidth = () => { if (desktop.matches) closeSettingsPopup(); };
    onWidth();
    desktop.addEventListener("change", onWidth);
    return () => desktop.removeEventListener("change", onWidth);
  }, [sheet]);

  useEffect(() => {
    if (!open) return;
    const close = () => {
      closeSettingsPopup();
      open.opener.focus();
    };
    // Unit VW144 step b (Q-A 3:195.2 row B5): one Escape closes the band pop-up before the Reader panels.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Element) || panel.current?.contains(target) || open.opener.contains(target)) return;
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

  const popUp = open ? (
    <BandSettingsPanel panel={panel} theme={theme} onPick={pick} onClose={() => { closeSettingsPopup(); open.opener.focus(); }}
      tabs={tabs} reading={reading} panes={panes} firstTab={open.tab} sheet={sheet} />
  ) : null;

  return (
    <div className="relative max-md:w-full">
      <button type="button" data-band-settings-open aria-haspopup="dialog" aria-expanded={open?.source === "band"}
        aria-controls={open?.source === "band" ? PANEL_ID : undefined} className={bandButtonClass(open?.source === "band") + " max-md:w-full"}
        disabled={controller?.path === path && controller.firstVisit}
        onClick={(e) => toggleSettingsPopup(path, "band", e.currentTarget)}>
        Settings
      </button>
      {sheet ? createPortal(popUp, document.body) : popUp}
    </div>
  );
}
