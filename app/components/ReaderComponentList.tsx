"use client";
import { useRef } from "react";
import { CLOSE_BUTTON_CLASS } from "@/lib/close-button-class";
import type { ComponentId } from "@/lib/htv-settings";
import { listColumns, type ComponentListModel } from "@/lib/reader-layout";
import { useAnchorPlace } from "./useAnchorPlace";

/*
 * The component list (unit RT73b, round 73c answer 4, round 73d answer 5; VISION-viewer 15.26.6.2).
 * The button "Components" in the reader bar opens it as a dialog. On a phone it is a sheet.
 * Unit VW142 (Q-A 3:185.2 to 3:185.4, owner visual issue 20261202-122100-6629ed "If I click a button, the pop-up should be right next to that button"):
 * on a wide screen the dialog now opens just under the button "Components" (hook useAnchorPlace). The old classes md:right-4 md:top-20 stay as the first place and as the place when the browser code does not run.
 * The first-visit panel holds the same list as its first group (embedded, unit default D5).
 * A row is a check box, the name, and a note. A row is grey when the page lacks the component. The note then gives the reason, and the check box keeps its saved state.
 * The button "Reset layout" removes the saved layout of the account. The page then uses the first layout (15.26.6.7).
 */

function Check({ id, label, note, checked, disabled, onChange }: { id: string; label: string; note: string; checked: boolean; disabled: boolean; onChange: () => void }) {
  return (
    <label className={"flex min-h-[44px] items-start gap-2 py-1 text-sm md:min-h-0 " + (disabled ? "text-muted" : "")} data-component-row={id}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} data-component-check={id} className="mt-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" />
      <span>
        {label}
        {note ? <span className="block text-xs text-muted">{note}</span> : null}
      </span>
    </label>
  );
}

export default function ReaderComponentList({
  model,
  onToggle,
  onPair,
  onTerms,
  onReset,
  onClose,
  embedded = false,
}: {
  model: ComponentListModel;
  onToggle: (id: ComponentId) => void;
  onPair: () => void;
  onTerms: () => void;
  onReset: () => void;
  onClose?: () => void;
  /** True in the first-visit panel: no dialog frame and no Close button. */
  embedded?: boolean;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  useAnchorPlace(dialog, "[data-components-open]", !embedded);
  const body = (
    <>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-base font-semibold">Components</h2>
        {embedded || !onClose ? null : (
          <button type="button" onClick={onClose} data-components-close className={CLOSE_BUTTON_CLASS}>
            Close
          </button>
        )}
      </div>
      <div className={"grid grid-cols-1 gap-3" + (embedded ? "" : " md:grid-cols-3")}>
        {listColumns(model).map(({ title, rows }) => (
          <div key={title} className="min-w-0">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
            {rows.map((r) => {
              if (r.id === "reset") return (
                <button key={r.id} type="button" onClick={onReset} data-layout-reset className="mt-3 min-h-[44px] rounded border border-line px-3 text-sm md:min-h-0 md:px-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  Reset layout
                </button>
              );
              if (!("checked" in r)) return (
                <label key={r.id} data-component-static={r.id} className="flex min-h-[44px] items-start gap-2 py-1 text-sm text-muted md:min-h-0">
                  <input type="checkbox" disabled className="mt-1" />
                  <span>{r.name}<span className="block text-xs text-muted">{r.note}</span></span>
                </label>
              );
              const id = r.id;
              return <Check key={id} id={id} label={r.name} note={r.note} checked={r.checked} disabled={r.disabled} onChange={id === "pair" ? onPair : id === "terms" ? onTerms : () => onToggle(id)} />;
            })}
          </div>
        ))}
      </div>
    </>
  );
  if (embedded) {
    return (
      <section className="mb-4 border-b border-line pb-3" data-components-embedded aria-label="Components">
        {body}
      </section>
    );
  }
  return (
    <div
      ref={dialog}
      role="dialog"
      aria-label="Components"
      data-components-list
      className="fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-auto rounded-t border border-line bg-white p-4 shadow-lg md:inset-x-auto md:bottom-auto md:right-4 md:top-20 md:w-[44rem] md:max-w-[calc(100vw-2rem)] md:rounded"
    >
      {body}
    </div>
  );
}
