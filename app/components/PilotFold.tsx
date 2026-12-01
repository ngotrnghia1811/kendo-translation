"use client";
import { useState } from "react";
import type { MonitorRow } from "@/lib/book-status-rules";
import { PILOT_FOLD_NOTE, PILOT_FOLD_TITLE } from "@/lib/pilot-split";
import BookRow from "./BookRow";

// Unit VW135 R1 (owner pick Q-A 3:164.2 "Own closed fold"; report 20261122-181735-2b3226: "are these pilot run? If yes, they should not be reflect in here").
// The Monitor dashboard `/` on this Mac keeps the pilot rows out of the six groups. They sit here, in one fold that starts closed. A click opens it.
// [unit default VW135] The open state is not saved: after a reload the fold is closed again. The six groups save their state (components/monitor-open-store.ts).
export default function PilotFold({ rows, now, onChanged }: { rows: MonitorRow[]; now: number; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  // [unit default VW135] A pilot list that runs now shows in the title of the fold, so a running test does not hide: "Pilot lists (5, 1 running)".
  const running = rows.filter((r) => r.key === "running" || r.key === "running-pause").length;
  return (
    <details
      data-group={PILOT_FOLD_TITLE}
      data-pilot-fold
      open={open}
      onToggle={(e) => {
        if (e.currentTarget.open !== open) setOpen(e.currentTarget.open);
      }}
      className="mb-4 rounded border border-line bg-white"
    >
      <summary className="cursor-pointer rounded-t bg-section px-3 py-2 font-semibold text-section-ink">
        <span aria-hidden="true">▫</span> {PILOT_FOLD_TITLE} ({rows.length}
        {running > 0 ? `, ${running} running` : ""})
      </summary>
      <p data-pilot-note className="px-3 py-2 text-sm text-muted">
        {PILOT_FOLD_NOTE}
      </p>
      <ul className="border-t border-line">
        {rows.map((r) => (
          <BookRow key={r.slug} row={r} now={now} onChanged={onChanged} />
        ))}
      </ul>
    </details>
  );
}
