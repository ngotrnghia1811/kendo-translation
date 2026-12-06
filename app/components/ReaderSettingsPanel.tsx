"use client";
import ReaderSettingsRows from "./ReaderSettingsRows";
import type { ReaderSettings, ThemeName } from "@/lib/htv-settings";
import type { EffectiveSettings } from "@/lib/reader-layout";

// Unit VW144 step c (Q-A 3:23.2 row C5): the first-visit panel keeps the component list, Theme and Start reading.
// Unit VW116 (Q-A 3:95.4 row c): the panel stays at the left edge from 768 px so it does not cover a panel handle.
export const FIRST_VISIT_SIDE = "md:left-4";

export default function ReaderSettingsPanel({
  s,
  theme,
  onChange,
  onTheme,
  onClose,
  images,
  componentList,
}: {
  s: EffectiveSettings;
  theme: ThemeName;
  onChange: (patch: ReaderSettings) => void;
  onTheme: (t: ThemeName) => void;
  onClose: () => void;
  /** True for a work with page images: the first-visit panel then names the Image button. Else it names the Original text button. */
  images: boolean;
  componentList?: React.ReactNode;
}) {
  return (
    <div
      role="dialog"
      aria-label="Reading settings"
      data-reader-settings
      data-first-visit=""
      className={"fixed inset-x-0 bottom-0 z-50 overflow-auto rounded-t border border-line bg-white p-4 shadow-lg md:inset-x-auto md:bottom-auto md:top-20 md:max-h-[85vh] md:w-80 md:rounded max-h-[50vh] " + FIRST_VISIT_SIDE}
    >
      {componentList}
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-base font-semibold">Reading settings</h2>
      </div>
      <ReaderSettingsRows s={s} onChange={onChange} firstVisitTheme={{ value: theme, onPick: onTheme }} />
      <div className="sticky -bottom-4 -mx-4 -mb-4 mt-3 border-t border-line bg-white px-4 pb-4 pt-3" data-first-visit-footer>
        <p className="mb-2 text-sm" data-image-note>
          {images ? "Use the Image button in the bar above the text to show or hide the page image." : "Use the Original text button in the bar above the text to show or hide the Japanese text."}
        </p>
        <button type="button" onClick={onClose} data-start-reading className="min-h-[44px] w-full rounded bg-accent px-3 py-2 font-semibold text-white">
          Start reading
        </button>
      </div>
    </div>
  );
}
