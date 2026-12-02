"use client";
import { useState } from "react";
import { DEFAULT_NATURAL, turnedFrame, type Turn } from "@/lib/image-mode";

/*
 * Unit VW139 (plan P54, card P54.22): one page picture that is turned by 90, 180 or 270 degrees clockwise (owner note, Q-A 3:175.5: "Also add option to rotate image on the panel").
 * It draws a plain img (like ImagePane and EnglishImage). A turn of 90 or 270 degrees puts the img in a frame that has the turned shape, so that the page below does not overlap.
 * The natural size comes from the first load of the picture; until then the frame has the shape of an A4 portrait page. A turn of 0 is drawn by the callers with their own img (the old markup).
 */
export function RotatedImg({ src, alt, turn, marker, onError }: { src: string; alt: string; turn: Turn; marker: "data-page-image" | "data-page-image-en"; onError: () => void }) {
  const [size, setSize] = useState<{ w: number; h: number }>({ w: DEFAULT_NATURAL.w, h: DEFAULT_NATURAL.h });
  const frame = turnedFrame(turn, size.w, size.h);
  const mark = { [marker]: true };
  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const el = e.currentTarget;
    if (el.naturalWidth > 0 && el.naturalHeight > 0 && (el.naturalWidth !== size.w || el.naturalHeight !== size.h)) setSize({ w: el.naturalWidth, h: el.naturalHeight });
  };
  if (!frame.sideways) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt} loading="lazy" decoding="async" onError={onError} onLoad={onLoad} className="block h-auto w-full rounded border border-line" style={{ transform: `rotate(${turn}deg)` }} data-turn={turn} {...mark} />
    );
  }
  return (
    <div className="relative w-full overflow-hidden rounded border border-line" style={{ aspectRatio: `${size.h} / ${size.w}` }} data-turn-frame data-turn={turn}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={onError}
        onLoad={onLoad}
        className="absolute left-1/2 top-1/2 block h-auto max-w-none"
        style={{ width: `${frame.widthPct}%`, transform: `translate(-50%, -50%) rotate(${turn}deg)` }}
        {...mark}
      />
    </div>
  );
}
