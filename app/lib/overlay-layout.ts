// Unit VW138 (plan P54, card P54.17), owner design Q-A 3:168.1 to 3:168.3: the numbers of the English layer, one CSS box for each text region. Pure: no browser, no React.
// The layer has the size of the OCR image (page/ocr.json). The component scales the whole layer to the width of the screen with one CSS transform.
// A tall text region (Q-A 3:168.3 row 3) turns the English 90 degrees clockwise: the inner box has the width and height swapped, its origin is the top right corner
// of the region, and `rotate(90deg)` about that corner puts the first line at the right side (the way vertical Japanese columns start).
// An overflow region (Q-A 3:168.3 row 2) keeps the smallest size, is clipped by the region, and gets a red frame. Every region has the whole English of its chain as `title`.
import { cssRgb, inkFor, PAPER, type Rgb } from "./overlay-colour";
import { LINE_HEIGHT, type Placement } from "./overlay-fit";
import type { PageOverlay } from "./page-overlay";

export interface JaRectLayout {
  key: string;
  left: number;
  top: number;
  width: number;
  height: number;
  background: string;
}

export interface TextLayout {
  turned: boolean;
  left: number; // inside the region
  top: number;
  width: number;
  height: number;
  pad: number;
  fontPx: number;
  linePx: number;
  lines: string[];
}

export interface RegionLayout {
  key: string;
  left: number;
  top: number;
  width: number;
  height: number;
  background: string;
  color: string;
  title: string;
  overflow: boolean;
  frame: number; // px of the red frame (0 when the text fits)
  text: TextLayout | null; // null: the region is painted and holds no English
}

export interface LayerModel {
  ja: JaRectLayout[];
  regions: RegionLayout[];
  overflowChains: number;
  smallestPt: number | null;
  medianPt: number | null;
}

export interface Colours {
  regions: Rgb[]; // the ring colour of each region
  ja: Rgb[][]; // the ring colour of each Japanese rectangle of each region
}

/** Build the layer. `colours` null: the light paper colour everywhere (the pixels could not be read). */
export function assembleLayer(overlay: PageOverlay, placement: Placement, colours: Colours | null): LayerModel {
  const frame = Math.max(2, Math.round(overlay.width / 700));
  const ja: JaRectLayout[] = [];
  const regions: RegionLayout[] = overlay.regions.map((r, i) => {
    const bg = colours?.regions[i] ?? PAPER;
    r.ja.forEach((b, j) =>
      ja.push({
        key: `j${i}-${j}`,
        left: b[0] - 1,
        top: b[1] - 1,
        width: b[2] - b[0] + 2,
        height: b[3] - b[1] + 2,
        background: cssRgb(colours?.ja[i]?.[j] ?? PAPER),
      }),
    );
    const width = r.box[2] - r.box[0];
    const height = r.box[3] - r.box[1];
    const p = placement.placed[i];
    const text: TextLayout | null = p
      ? p.turned
        ? { turned: true, left: width, top: 0, width: p.w, height: p.h, pad: p.pad, fontPx: p.size, linePx: p.size * LINE_HEIGHT, lines: p.lines }
        : { turned: false, left: 0, top: 0, width: p.w, height: p.h, pad: p.pad, fontPx: p.size, linePx: p.size * LINE_HEIGHT, lines: p.lines }
      : null;
    return {
      key: `r${i}`,
      left: r.box[0],
      top: r.box[1],
      width,
      height,
      background: cssRgb(bg),
      color: inkFor(bg),
      title: overlay.chainTexts[r.chain] ?? "",
      overflow: p ? !p.ok : false,
      frame: p && !p.ok ? frame : 0,
      text,
    };
  });
  return { ja, regions, overflowChains: placement.overflowChains, smallestPt: placement.smallestPt, medianPt: placement.medianPt };
}

/** Where a point of the turned inner box lands in the region: (u, v) in the inner box (u across, v down) is (width - v, u) in the region. */
export function turnedPoint(regionWidth: number, u: number, v: number): { x: number; y: number } {
  return { x: regionWidth - v, y: u };
}

/** The line under the page image (Q-A 3:168.3 row 1). */
export function noPositionText(n: number): string {
  return n === 1 ? "1 English item has no place on this page." : `${n} English items have no place on this page.`;
}
