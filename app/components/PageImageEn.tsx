"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { IMAGE_MODES, IMAGE_MODE_KEY, MODE_LABEL, NO_ENGLISH_NOTE, TURN_LABEL, englishHref, nextTurn, panelParts, parseImageMode, serializeImageMode, type ImageMode, type Turn } from "@/lib/image-mode";
import { ImagePane } from "./ReaderImage";
import { RotatedImg } from "./RotatedImg";

/*
 * Unit VW139 (plan P54, card P54.22): the body of the panel "Page image" for translators and admins. It shows the original page image, the English picture of the page,
 * or both side by side. Owner design: Q-A 3:173.2 (stored English picture), Q-A 3:174.4 (no English file: the original and the note), Q-A 3:174.5 (switch, default Original, AND side by side).
 * - The switch Original / English / Side by side sits above the image. The default is Original, so the panel looks as before. The choice stays in this browser (key vw139:image-mode).
 * - Original mode never asks for the English file. English mode asks for /api/read/image-en/<book>/<page>. A page with no English file (404 or a load error) shows the original and the grey note.
 * - A reader account never gets this component: ReaderPageView and HtvBook draw the plain ImagePane for it, and the route answers 403.
 */

// useLayoutEffect on the browser, so that the stored choice is in place before the first paint. On the server it is a plain effect (no warning).
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The choice of the mode, kept in this browser. A broken or blocked storage gives Original and no error. */
export function useImageMode(): [ImageMode, (next: ImageMode) => void] {
  const [mode, setMode] = useState<ImageMode>("original");
  useBrowserLayoutEffect(() => {
    let text: string | null = null;
    try {
      text = window.localStorage.getItem(IMAGE_MODE_KEY);
    } catch {
      // Storage is blocked: Original stays.
    }
    setMode(parseImageMode(text));
  }, []);
  const set = (next: ImageMode) => {
    setMode(next);
    try {
      const text = serializeImageMode(next);
      if (text) window.localStorage.setItem(IMAGE_MODE_KEY, text);
      else window.localStorage.removeItem(IMAGE_MODE_KEY);
    } catch {
      // Storage is full or blocked: the choice holds until the page closes.
    }
  };
  return [mode, set];
}

function EnglishImage({ pageId, n, onFail, turn }: { pageId: string; n: number; onFail: () => void; turn: Turn }) {
  const img = useRef<HTMLImageElement>(null);
  const src = englishHref(pageId);
  // The browser can report a load error before React attaches the handler (server-rendered page). Look at the image once after the first render.
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) onFail();
  }, [onFail]);
  return (
    <div data-page-image-pane-en>
      <p className="mb-1 text-xs">
        <a href={src} target="_blank" rel="noopener noreferrer" className="text-accent underline" data-image-full-en>
          Open full size
        </a>
      </p>
      {/* A plain img on purpose, like the original image pane. */}
      {turn === 0 ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={img} src={src} alt={`English page image, Page ${n}`} loading="lazy" decoding="async" onError={onFail} className="block h-auto w-full rounded border border-line" data-page-image-en />
      ) : (
        <RotatedImg src={src} alt={`English page image, Page ${n}`} turn={turn} marker="data-page-image-en" onError={onFail} />
      )}
    </div>
  );
}

/** The pictures of one page. The parent gives the page ID as `key`, so the failure state starts new on each page. */
export function Pictures({ pageId, n, mode, turn = 0 }: { pageId: string; n: number; mode: ImageMode; turn?: Turn }) {
  const [failed, setFailed] = useState(false);
  const parts = panelParts(mode, failed);
  const original = parts.original ? <ImagePane pageId={pageId} n={n} turn={turn} /> : null;
  const english = parts.english ? <EnglishImage pageId={pageId} n={n} onFail={() => setFailed(true)} turn={turn} /> : null;
  const note = parts.note ? (
    <p className="mt-2 text-xs text-muted" data-no-english>
      {NO_ENGLISH_NOTE}
    </p>
  ) : null;
  if (mode === "both") {
    return (
      <div className="grid grid-cols-2 items-start gap-2" data-image-both>
        <div data-pane="original">
          <p className="mb-1 text-xs font-semibold">Original</p>
          {original}
        </div>
        <div data-pane="english">
          <p className="mb-1 text-xs font-semibold">English</p>
          {english}
          {note}
        </div>
      </div>
    );
  }
  return (
    <>
      {original}
      {english}
      {note}
    </>
  );
}

export default function PageImageEn({ pageId, n }: { pageId: string; n: number }) {
  const [mode, setMode] = useImageMode();
  // The turn (owner note, Q-A 3:175.5) is not stored. A new page starts at 0 (the state is set again while the new page renders, the pattern of the React docs).
  const [turn, setTurn] = useState<Turn>(0);
  const [turnPage, setTurnPage] = useState(pageId);
  if (turnPage !== pageId) {
    setTurnPage(pageId);
    setTurn(0);
  }
  const btn = "px-2 py-1 text-muted hover:text-foreground";
  return (
    <div data-page-image-en-pane data-image-mode={mode} data-image-turn={turn}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="inline-flex overflow-hidden rounded border border-line text-sm" role="group" aria-label="Version of the page image" data-image-switch>
          {IMAGE_MODES.map((m, i) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              aria-pressed={mode === m}
              className={(i > 0 ? "border-l border-line " : "") + "px-3 py-1 " + (mode === m ? "bg-white font-semibold" : "text-muted hover:text-foreground")}
            >
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
        <div className="inline-flex overflow-hidden rounded border border-line text-sm" role="group" aria-label="Turn the page image" data-image-turn-buttons>
          <button type="button" onClick={() => setTurn(nextTurn(turn, -1))} className={btn} aria-label={TURN_LABEL.left} title={TURN_LABEL.left} data-turn-left>
            ↺
          </button>
          <button type="button" onClick={() => setTurn(nextTurn(turn, 1))} className={btn + " border-l border-line"} aria-label={TURN_LABEL.right} title={TURN_LABEL.right} data-turn-right>
            ↻
          </button>
          {turn !== 0 ? (
            <button type="button" onClick={() => setTurn(0)} className={btn + " border-l border-line"} title={TURN_LABEL.reset} data-turn-reset>
              {turn}° · Reset
            </button>
          ) : null}
        </div>
      </div>
      <Pictures key={pageId} pageId={pageId} n={n} mode={mode} turn={turn} />
    </div>
  );
}
