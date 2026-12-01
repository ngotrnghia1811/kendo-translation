// Unit VW138 (plan P54, card P54.17): the two parts of the English layer that need a browser: the text width (canvas measureText) and the ring colours (canvas getImageData).
// This file has no React and no import of the server. The component components/PageOverlayImage.tsx calls it. A browser check (unit folder, headless Chromium) calls it too,
// so the code that the owner sees is the code that was checked. A node test cannot run it: there is no canvas on the server.
import { medianRgb, PAPER, ringStrips, type Rgb } from "./overlay-colour";
import type { Measure } from "./overlay-fit";
import type { Colours } from "./overlay-layout";
import type { Box, PageOverlay } from "./page-overlay";

export const OVERLAY_FONT = 'Arial, Helvetica, "Liberation Sans", sans-serif';

/** The width of a text at a size in px, from a canvas. Null when the browser has no 2D canvas. */
export function makeMeasure(): Measure | null {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  let font = "";
  return (text, px) => {
    const f = `${px}px ${OVERLAY_FONT}`;
    if (f !== font) {
      ctx.font = f;
      font = f;
    }
    return ctx.measureText(text).width;
  };
}

/** The ring colours of the text regions and of their Japanese rectangles. Null when the pixels cannot be read (a blocked canvas): the layer then uses the light paper colour. */
export function readColours(overlay: PageOverlay, img: CanvasImageSource): Colours | null {
  try {
    const sc = Math.min(1, 1600 / overlay.width);
    const cw = Math.max(1, Math.round(overlay.width * sc));
    const ch = Math.max(1, Math.round(overlay.height * sc));
    const cv = document.createElement("canvas");
    cv.width = cw;
    cv.height = ch;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, cw, ch);
    const ring = (b: Box, grow: number): Rgb => {
      const sb: Box = [b[0] * sc, b[1] * sc, b[2] * sc, b[3] * sc];
      const strips = ringStrips(sb, Math.max(1, Math.round(grow * sc)), Math.max(1, Math.round(2 * sc)), cw, ch);
      return medianRgb(strips.map((s) => ctx.getImageData(s.x, s.y, s.w, s.h).data)) ?? PAPER;
    };
    return { regions: overlay.regions.map((r) => ring(r.box, 12)), ja: overlay.regions.map((r) => r.ja.map((b) => ring(b, 8))) };
  } catch {
    return null;
  }
}
