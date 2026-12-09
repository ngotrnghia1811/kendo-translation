"use client";
import { useState, type ReactNode } from "react";
import { PANE_LABELS, type PaneId } from "@/lib/htv-settings";

// Unit VW158 (Q-A 3:41.3): pick one pane before the fields show.
export default function PaneSettingsPicker({ ids, fields }: { ids: readonly PaneId[]; fields: (id: PaneId) => ReactNode }) {
  const [picked, setPicked] = useState<PaneId | null>(null);
  const selected = picked !== null && ids.includes(picked) ? picked : null;
  return (
    <>
      <div role="group" aria-label="Panes" className="flex flex-wrap gap-2">
        {ids.map((id) => (
          <button key={id} type="button" aria-pressed={id === selected} onClick={() => setPicked(id)}
            className="max-w-full rounded border border-line bg-white px-2 py-1 text-left aria-pressed:bg-open aria-pressed:font-semibold max-md:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            {PANE_LABELS[id]}
          </button>
        ))}
      </div>
      {selected !== null ? fields(selected) : null}
    </>
  );
}
