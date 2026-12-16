"use client";

import { useState } from "react";
import { sendView } from "@/components/ViewAsProvider";
import { BOOK_FLAG_KEYS, type BookFlag } from "@/lib/book-flags";
import type { BookFlagState } from "@/lib/pb";

const LABELS: Record<BookFlag, string> = {
  ed0: "ED_0", ed1: "ED_1", ed2: "ED_2", ed3: "ED_3", placeholder: "Placeholder", image: "Image", human: "Human version",
  ts0: "TS_0", ts1: "TS_1", ts2: "TS_2",
};

export default function BookFlagCard({ book, initial, total, counts }: {
  book: string; initial: BookFlagState; total: number | null; counts: Partial<Record<BookFlag, number | null>>;
}) {
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const readerHref = `/read/${encodeURIComponent(book)}`;

  async function change(flag: BookFlag) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/book-flags", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ book, flag, value: !state.flags[flag] }),
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok && result.flags) setState(result);
      else setError(result.error || "Could not save what Readers see. Try again.");
    } catch {
      setError("Could not save what Readers see. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function openAsReader() {
    if (busy) return;
    setError("");
    setBusy(true);
    const issue = await sendView("reader");
    if (issue) {
      setError(issue);
      setBusy(false);
    } else {
      // A full load reads the new view cookie in every server component.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(readerHref);
    }
  }

  return <section className="rounded border border-line bg-white p-4" aria-labelledby="book-flag-title">
    <h2 id="book-flag-title" className="mb-3 font-semibold">What Readers see</h2>
    <div className="flex flex-wrap gap-2">
      {BOOK_FLAG_KEYS.map((flag) => {
        const count = counts[flag];
        return <button key={flag} type="button" aria-pressed={state.flags[flag]} disabled={busy} onClick={() => void change(flag)}
          className={`max-w-full rounded border border-line px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 ${count === 0 ? "bg-stone-100 text-muted" : "bg-white"}`}>
          <span className="block font-medium">{LABELS[flag]}{flag !== "image" ? `: ${count == null || total == null ? "Not available" : `${count} of ${total} pages`}` : ""}</span>
          <span className="block">{state.flags[flag] ? "On for Readers" : "Off for Readers"}</span>
          {count === 0 ? <span className="block text-muted">no page has it yet</span> : null}
        </button>;
      })}
    </div>
    <p className="mt-3 text-sm text-muted" aria-live="polite">{state.lastChange}</p>
    {error ? <p role="alert" className="mt-2 text-sm text-red-700">{error}</p> : null}
    <a href={readerHref} className="mt-3 inline-block text-sm underline" onClick={(e) => { e.preventDefault(); void openAsReader(); }}>Open as a Reader</a>
  </section>;
}
