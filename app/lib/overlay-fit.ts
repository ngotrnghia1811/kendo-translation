// Unit VW138 (plan P54, card P54.17), owner design Q-A 3:168.3 row 2 and row 3: the size of the English in a text region. Pure: the browser gives the `measure` function.
// Rules of the prototype /Users/nghiango-mbp/projects/kendo-translation/tools/aki-main/box-position-proto/render.py (Q-A 3:166.5, note "Resize EN text to fit the text-region as needed"):
//   - The English is wrapped by words to the width of the text region (a word wider than the width is cut by characters).
//   - The size is the largest whole pixel size from the smallest size up to CAP (1.15) times the thickness of the Japanese lines at which the wrapped text fits the height.
//   - The smallest size is MIN_PT (6 pt on an A4 page 210 mm wide) converted to pixels of the page image.
//   - The page keeps one common size: the median of the sizes of the regions that fit. A region never gets more than the common size, and never less than the smallest size.
//   - A region that does not fit at the smallest size is an overflow: the English is drawn at the smallest size, clipped, with a red frame.
//   - A tall region turns the English 90 degrees clockwise: width and height swap for the fit.
import { median, type OverlayRegion, type PageOverlay } from "./page-overlay";

export const MIN_PT = 6; // points on an A4 page 210 mm wide
export const CAP = 1.15;
export const LINE_HEIGHT = 1.2;
export const A4_WIDTH_PT = (210 / 25.4) * 72;

/** The width in px of `text` at the font size `px`. */
export type Measure = (text: string, px: number) => number;

/** The smallest English size in px of a page image of `imageWidth` px. */
export function minPx(imageWidth: number): number {
  return (MIN_PT * imageWidth) / A4_WIDTH_PT;
}

/** Points on an A4 page of a size in px of the page image. */
export function toPoints(px: number, imageWidth: number): number {
  return (px * A4_WIDTH_PT) / imageWidth;
}

/** Greedy word wrap. A word that is wider than the width is cut by characters (at least one character for each line). */
export function wrapWords(text: string, measure: Measure, px: number, width: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (let word of text.split(/\s+/).filter(Boolean)) {
    const trial = cur ? `${cur} ${word}` : word;
    if (measure(trial, px) <= width) {
      cur = trial;
      continue;
    }
    if (cur) {
      lines.push(cur);
      cur = "";
    }
    while (measure(word, px) > width && word.length > 1) {
      let k = word.length;
      while (k > 1 && measure(word.slice(0, k), px) > width) k -= 1;
      lines.push(word.slice(0, k));
      word = word.slice(k);
    }
    cur = word;
  }
  if (cur) lines.push(cur);
  return lines;
}

export interface Fit {
  size: number; // px
  lines: string[];
  ok: boolean;
}

/** The largest whole size in [pxMin, pxMax] at which the wrapped text fits the height. When none fits: the smallest size, `ok` false. */
export function fitText(text: string, width: number, height: number, pxMin: number, pxMax: number, measure: Measure): Fit {
  let lo = Math.ceil(pxMin);
  let hi = Math.trunc(Math.max(Math.ceil(pxMin), pxMax));
  let best: { size: number; lines: string[] } | null = null;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const lines = wrapWords(text, measure, mid, width);
    if (lines.length * mid * LINE_HEIGHT <= height) {
      best = { size: mid, lines };
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (best) return { ...best, ok: true };
  const px = Math.ceil(pxMin);
  return { size: px, lines: wrapWords(text, measure, px, width), ok: false };
}

export interface Placed {
  size: number; // px
  lines: string[];
  ok: boolean;
  w: number; // the width of the text area after the turn (a tall region swaps width and height)
  h: number;
  pad: number;
  turned: boolean;
}

export interface Placement {
  placed: (Placed | null)[]; // one for each region of the overlay; null when the region has no English words
  commonPx: number | null;
  overflowChains: number; // chains with at least one region that does not fit
  smallestPt: number | null;
  medianPt: number | null;
}

const areaOf = (r: OverlayRegion) => {
  const w = r.box[2] - r.box[0];
  const h = r.box[3] - r.box[1];
  return r.tall ? { w: h, h: w } : { w, h };
};
const padOf = (w: number, h: number) => Math.max(2, 0.04 * Math.min(w, h));

/** Fit the English of every text region of a page overlay. Two passes: the sizes that fit, their median, then the sizes capped by the median. */
export function placeRegions(overlay: PageOverlay, measure: Measure): Placement {
  const lo = minPx(overlay.width);
  const first: number[] = [];
  for (const r of overlay.regions) {
    if (!r.text) continue;
    const { w, h } = areaOf(r);
    const pad = padOf(w, h);
    const f = fitText(r.text, w - 2 * pad, h - 2 * pad, lo, CAP * r.thick, measure);
    if (f.ok) first.push(f.size);
  }
  const common = first.length ? median(first) : null;
  const placed: (Placed | null)[] = [];
  const bad = new Set<number>();
  const pts: number[] = [];
  for (const r of overlay.regions) {
    if (!r.text) {
      placed.push(null);
      continue;
    }
    const { w, h } = areaOf(r);
    const pad = padOf(w, h);
    const cap = common === null ? CAP * r.thick : Math.max(lo, Math.min(CAP * r.thick, common));
    const f = fitText(r.text, w - 2 * pad, h - 2 * pad, lo, cap, measure);
    placed.push({ size: f.size, lines: f.lines, ok: f.ok, w, h, pad, turned: r.tall });
    pts.push(toPoints(f.size, overlay.width));
    if (!f.ok) bad.add(r.chain);
  }
  return {
    placed,
    commonPx: common,
    overflowChains: bad.size,
    smallestPt: pts.length ? Math.min(...pts) : null,
    medianPt: pts.length ? median(pts) : null,
  };
}
