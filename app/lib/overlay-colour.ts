// Unit VW138 (plan P54, card P54.17), owner design Q-A 3:168.1 "Overlay, colour from the image": the background colour of a text region is the median colour of a ring of pixels
// around it (prototype render.py ring_colour). Pure: this file only does the geometry of the ring and the median. The browser reads the pixels (components/PageOverlayImage.tsx).
import type { Box } from "./page-overlay";

export type Rgb = [number, number, number];
export interface Strip {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Light paper colour. [unit default VW138] Used when the pixels cannot be read (a blocked canvas) or the ring has no pixel. */
export const PAPER: Rgb = [244, 241, 232];

/** The 4 strips (top, bottom, left, right) between the rectangle grown by `grow` px and the rectangle grown by `inner` px. Empty strips are left out. */
export function ringStrips(box: Box, grow: number, inner: number, width: number, height: number): Strip[] {
  const x0 = Math.max(0, Math.trunc(box[0]) - grow);
  const y0 = Math.max(0, Math.trunc(box[1]) - grow);
  const x1 = Math.min(width, Math.trunc(box[2]) + grow);
  const y1 = Math.min(height, Math.trunc(box[3]) + grow);
  const ix0 = Math.max(0, Math.trunc(box[0]) - inner);
  const iy0 = Math.max(0, Math.trunc(box[1]) - inner);
  const ix1 = Math.min(width, Math.trunc(box[2]) + inner);
  const iy1 = Math.min(height, Math.trunc(box[3]) + inner);
  const strips: Strip[] = [
    { x: x0, y: y0, w: x1 - x0, h: iy0 - y0 },
    { x: x0, y: iy1, w: x1 - x0, h: y1 - iy1 },
    { x: x0, y: iy0, w: ix0 - x0, h: iy1 - iy0 },
    { x: ix1, y: iy0, w: x1 - ix1, h: iy1 - iy0 },
  ];
  return strips.filter((s) => s.w > 0 && s.h > 0);
}

/** The median of each channel over the pixels of RGBA arrays (like numpy: the mean of the two middle values for an even count, cut to a whole number). Null with no pixel. */
export function medianRgb(datas: ArrayLike<number>[]): Rgb | null {
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let n = 0;
  for (const d of datas) {
    for (let i = 0; i + 3 < d.length; i += 4) {
      hist[0][d[i]]++;
      hist[1][d[i + 1]]++;
      hist[2][d[i + 2]]++;
      n++;
    }
  }
  if (n === 0) return null;
  const kth = (h: Uint32Array, k: number) => {
    let seen = 0;
    for (let v = 0; v < 256; v++) {
      seen += h[v];
      if (seen > k) return v;
    }
    return 255;
  };
  const lo = Math.floor((n - 1) / 2);
  const hi = Math.ceil((n - 1) / 2);
  const ch = (h: Uint32Array) => Math.trunc((kth(h, lo) + kth(h, hi)) / 2);
  return [ch(hist[0]), ch(hist[1]), ch(hist[2])];
}

/** Black ink on a light background, white ink on a dark one (prototype: luminance above 128). */
export function inkFor(bg: Rgb): string {
  const lum = 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2];
  return lum > 128 ? "#000000" : "#ffffff";
}

export const cssRgb = (c: Rgb): string => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
