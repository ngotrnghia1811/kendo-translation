"use client";
import { LINE_LIMITS, READER_DEFAULTS, SIZE_LIMITS, THEME_LABELS, THEME_NAMES, type ReaderSettings, type ThemeName } from "@/lib/htv-settings";
import type { EffectiveSettings } from "@/lib/reader-layout";

function Seg<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: { value: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <div className="mb-3">
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div role="group" aria-label={label} className="flex flex-wrap rounded border border-line text-sm">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            data-setting={`${label}:${o.value}`}
            onClick={() => onPick(o.value)}
            className={"min-h-[44px] px-3 py-1 first:rounded-l-[calc(0.25rem_-_1px)] last:rounded-r-[calc(0.25rem_-_1px)] disabled:opacity-50 md:min-h-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent " + (value === o.value ? "bg-accent font-semibold text-white" : "text-foreground")}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// Unit VW144 step c (Q-A 3:23.2 rows C2 and C5): only the first-visit panel keeps its Theme row.
export default function ReaderSettingsRows({ s, onChange, firstVisitTheme }: {
  s: EffectiveSettings;
  onChange: (patch: ReaderSettings) => void;
  firstVisitTheme?: { value: ThemeName; onPick: (theme: ThemeName) => void };
}) {
  const sliderClass = (firstVisitTheme ? "w-full" : "w-full max-md:min-h-[44px]") + " focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  return (
    <>
      <Seg label="View" value={s.view} options={[{ value: "page", label: "Page view" }, { value: "scroll", label: "Scroll view" }]} onPick={(v) => onChange({ view: v })} />
      {firstVisitTheme ? <Seg label="Theme" value={firstVisitTheme.value} options={THEME_NAMES.map((t) => ({ value: t, label: THEME_LABELS[t] }))} onPick={firstVisitTheme.onPick} /> : null}
      <Seg label="English font" value={s.fontEn} options={[{ value: "serif", label: "Serif" }, { value: "sans", label: "Sans-serif" }]} onPick={(v) => onChange({ fontEn: v })} />
      <Seg label="Japanese font" value={s.fontJa} options={[{ value: "mincho", label: "Mincho" }, { value: "gothic", label: "Gothic" }]} onPick={(v) => onChange({ fontJa: v })} />
      <label className="mb-3 block text-sm">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Size: {s.size} px</span>
        <input type="range" min={SIZE_LIMITS.min} max={SIZE_LIMITS.max} step={0.5} value={s.size} data-setting-size onChange={(e) => onChange({ size: Number(e.target.value) })} className={sliderClass} />
      </label>
      <label className="mb-3 block text-sm">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Line height: {s.line}</span>
        <input type="range" min={LINE_LIMITS.min} max={LINE_LIMITS.max} step={0.1} value={s.line} data-setting-line onChange={(e) => onChange({ line: Number(e.target.value) })} className={sliderClass} />
      </label>
      <Seg label="Width" value={s.width} options={[{ value: "narrow", label: "Narrow" }, { value: "wide", label: "Wide" }]} onPick={(v) => onChange({ width: v })} />
      <Seg label="Focus mode" value={s.focus ? "on" : "off"} options={[{ value: "off", label: "Off" }, { value: "on", label: "On" }]} onPick={(v) => onChange({ focus: v === "on" })} />
      <button
        type="button"
        data-settings-reset
        onClick={() => {
          onChange({ ...READER_DEFAULTS, view: s.view, index: s.index });
        }}
        className="min-h-[44px] rounded border border-line px-3 text-sm md:min-h-0 md:px-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Reset text settings
      </button>
    </>
  );
}
