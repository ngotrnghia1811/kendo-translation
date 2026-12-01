"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { makeMeasure, readColours } from "@/lib/overlay-browser";
import { placeRegions } from "@/lib/overlay-fit";
import { assembleLayer, noPositionText } from "@/lib/overlay-layout";
import type { PageOverlay } from "@/lib/page-overlay";
import OverlayLayer from "./OverlayLayer";

// Unit VW138 (plan P54, card P54.17), owner design Q-A 3:168.1 to 3:168.4: the page image of the Monitor page view /page/<book>/<page> with a switch "Japanese / English".
//   - Japanese (default): the plain image. English: one text region for each group of Japanese lines is painted with the background colour that the browser reads from the
//     loaded image (the median of a ring of pixels, Q-A 3:168.1), and the English of the selected stage is written at the largest size that fits (lib/overlay-fit.ts).
//   - The English never leaves the browser: the image comes from the same site (/api/file), so the canvas can read it. No request is made by this component.
//   - Items with no position stay Japanese; a line under the image says how many (Q-A 3:168.3 row 1). An overflow region has a red frame (row 2).
//   - The language choice lives in PageView, so it stays while the stage tabs change and while the page is open (row 4).
// Without an overlay (no text positions for the stage) the component shows the plain image, as before this unit.
export type OverlayLang = "ja" | "en";

export default function PageOverlayImage({
  src,
  alt,
  overlay,
  lang,
  onLang,
}: {
  src: string;
  alt: string;
  overlay: PageOverlay | null;
  lang: OverlayLang;
  onLang: (l: OverlayLang) => void;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [width, setWidth] = useState(0);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const hasOverlay = overlay !== null; // the frame div exists only with an overlay, so the observer starts when it appears
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => setWidth(entries[0]?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasOverlay]);

  // The English layer: fitted once for the stage, when the image is loaded and the language is English.
  const layer = useMemo(() => {
    if (!overlay || lang !== "en" || !img) return null;
    const ratio = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight / (overlay.width / overlay.height) : 0;
    if (Math.abs(ratio - 1) > 0.01) return { sizeMismatch: true as const };
    const measure = makeMeasure();
    if (!measure) return null;
    return { sizeMismatch: false as const, model: assembleLayer(overlay, placeRegions(overlay, measure), readColours(overlay, img)) };
  }, [overlay, lang, img]);

  if (!overlay) {
    return (
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="w-full" />
        <p data-overlay-none className="mt-2 text-xs text-muted">No text positions for this stage, so the image has no English layer.</p>
      </div>
    );
  }

  const k = width > 0 ? width / overlay.width : 0;
  const showEn = lang === "en" && layer && !layer.sizeMismatch ? layer.model : null;
  const n = overlay.counts.noPosition;
  return (
    <div data-page-overlay>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <div className="inline-flex overflow-hidden rounded border border-line" role="group" aria-label="Language of the page image" data-overlay-switch>
          <button type="button" onClick={() => onLang("ja")} aria-pressed={lang === "ja"} className={"px-3 py-1 " + (lang === "ja" ? "bg-white font-semibold" : "text-muted hover:text-foreground")}>
            Japanese
          </button>
          <button type="button" onClick={() => onLang("en")} aria-pressed={lang === "en"} className={"border-l border-line px-3 py-1 " + (lang === "en" ? "bg-white font-semibold" : "text-muted hover:text-foreground")}>
            English
          </button>
        </div>
      </div>
      <div ref={boxRef} className="relative w-full overflow-hidden" style={{ height: k > 0 ? overlay.height * k : undefined }} data-overlay-frame>
        <div style={{ position: "absolute", left: 0, top: 0, width: overlay.width, height: overlay.height, transformOrigin: "0 0", transform: `scale(${k})`, visibility: k > 0 ? "visible" : "hidden" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={alt} width={overlay.width} height={overlay.height} onLoad={(e) => setImg(e.currentTarget)} style={{ display: "block", width: overlay.width, height: overlay.height, maxWidth: "none" }} />
          {showEn ? <OverlayLayer model={showEn} width={overlay.width} height={overlay.height} /> : null}
        </div>
      </div>
      {n > 0 ? (
        <p data-overlay-nopos className="mt-2 text-xs text-muted">
          {noPositionText(n)}
        </p>
      ) : null}
      {lang === "en" && layer?.sizeMismatch ? (
        <p data-overlay-size-mismatch className="mt-2 text-xs text-red-700">The image has another shape than the OCR page, so the English layer is not drawn.</p>
      ) : null}
      {showEn ? (
        <p data-overlay-summary className="mt-1 text-xs text-muted">
          {overlay.counts.regions} text regions, {showEn.overflowChains} with overflow (red frame, full English on hover)
          {showEn.smallestPt !== null ? `, smallest ${showEn.smallestPt.toFixed(1)} pt, median ${showEn.medianPt?.toFixed(1)} pt on A4` : ""}.
        </p>
      ) : null}
    </div>
  );
}
