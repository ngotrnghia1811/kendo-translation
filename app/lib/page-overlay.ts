// Unit VW138 (plan P54, card P54.17), owner design Q-A 3:168.1 to 3:168.4: English text on the page image of the Monitor page view /page/<book>/<page>.
// This file is pure (no import, no server, no browser): it turns the TS_n and ED_n results of one stage into "text regions".
// Words: a "text region" is the rectangle of the page that holds the Japanese lines of one English item (a "box" in this project is a grid cell).
// Source of the rules: the prototype /Users/nghiango-mbp/projects/kendo-translation/tools/aki-main/box-position-proto/render.py (Q-A 3:166.5), run on 8 pages:
//   1. An English item (ED_n, after the program step) names its Japanese lines with `ja_refs`. Each TS_n line may carry `position.box` (4 corner points of an OCR rectangle).
//   2. Two English items that share a Japanese line are one chain (one flow of English). The chain text is joined in the order of `order`.
//   3. The rectangles of a chain that touch (gap below GAP times the line thickness) form one group. One group is one text region.
//   4. The English words of a chain are split over its text regions in proportion to the area of each region.
// An item with no positioned line is not drawn (its Japanese stays, Q-A 3:168.3 row 1). The browser (components/PageOverlayImage.tsx) paints and fits the text.

/** x0, y0, x1, y1 in the pixels of page/ocr.json (the same pixels as the Translator page image that this page view shows). */
export type Box = [number, number, number, number];

export const OVERLAY_KINDS = ["lines", "block_title", "line_caption", "block_pillar", "block_folio", "block_figure"] as const;
/** Rectangles with a gap below GAP times the line thickness form one text region (prototype GAP). */
export const GAP = 2.5;
/** A text region that is taller than TALL_RATIO times its width holds vertical Japanese: the English is turned 90 degrees clockwise (Q-A 3:168.3 row 3). */
export const TALL_RATIO = 1.5;

export interface OverlayRegion {
  chain: number; // index in PageOverlay.chainTexts
  box: Box; // the text region
  ja: Box[]; // the Japanese line rectangles of this group (the browser paints them)
  thick: number; // median thickness of the Japanese rectangles of the chain (px)
  text: string; // the English words of this region ("" when the chain has more regions than words)
  tall: boolean;
}

export interface OverlayCounts {
  tsLines: number; // items of TS_n "lines"
  tsLinesWithPosition: number;
  enItems: number; // English items with text
  chains: number;
  drawnItems: number; // English items of a chain with at least one positioned line
  noPosition: number; // English items of a chain with no positioned line: Japanese stays
  partial: number; // drawn items whose chain has a line with no position
  split: number; // chains with more than one text region
  regions: number;
}

export interface PageOverlay {
  stage: number;
  width: number; // OCR image width in px
  height: number;
  regions: OverlayRegion[];
  chainTexts: string[]; // the whole English text of each chain (hover text)
  counts: OverlayCounts;
  noPositionIds: string[]; // item ids of the English items with no position
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const fin = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const parts = (r: unknown): Obj => obj(obj(r)?.after_program_step) ?? obj(obj(r)?.model_result) ?? {}; // the same pick as lib/page.ts pickParts

/** The rectangle of 4 corner points, or null when the points are not 4 pairs of numbers. */
export function boxOf(points: unknown): Box | null {
  const p = arr(points);
  if (p.length < 4) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const q of p) {
    const a = arr(q);
    const x = fin(a[0]);
    const y = fin(a[1]);
    if (x === null || y === null) return null;
    xs.push(x);
    ys.push(y);
  }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** The median like numpy: the mean of the two middle values for an even count. */
export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Round half to even, like the round() of the prototype language. */
export function roundHalfEven(x: number): number {
  const f = Math.floor(x);
  const d = x - f;
  if (d < 0.5) return f;
  if (d > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

export function touch(a: Box, b: Box, pad: number): boolean {
  return !(a[2] + pad < b[0] || b[2] + pad < a[0] || a[3] + pad < b[1] || b[3] + pad < a[1]);
}

export function unionOf(bs: Box[]): Box {
  return [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))];
}

export function isTall(b: Box): boolean {
  return b[3] - b[1] > TALL_RATIO * (b[2] - b[0]);
}

/** Join rectangles that touch (gap below GAP times the line thickness) into groups. `thick` is the median of the short sides. */
export function groupsOf(rs: Box[]): { groups: Box[][]; thick: number } {
  const thick = median(rs.map((r) => Math.min(r[2] - r[0], r[3] - r[1])));
  const pad = GAP * thick;
  const gs: Box[][] = rs.map((r) => [r]);
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < gs.length && !merged; i++) {
      for (let j = i + 1; j < gs.length; j++) {
        if (gs[i].some((a) => gs[j].some((b) => touch(a, b, pad)))) {
          gs[i].push(...gs[j]);
          gs.splice(j, 1);
          merged = true;
          break;
        }
      }
    }
  }
  return { groups: gs, thick };
}

/** Cut the words of a chain over its regions in proportion to the area of each region (the last region takes the rest). */
export function chunksOf(words: string[], boxes: Box[]): string[] {
  const areas = boxes.map((r) => Math.max(1, (r[2] - r[0]) * (r[3] - r[1])));
  const total = areas.reduce((a, b) => a + b, 0);
  const cut: [number, number][] = [];
  let cum = 0;
  let prev = 0;
  for (const a of areas) {
    cum += a;
    const k = roundHalfEven((words.length * cum) / total);
    cut.push([prev, k]);
    prev = k;
  }
  cut[cut.length - 1] = [cut[cut.length - 1][0], words.length];
  return cut.map(([a, b]) => (b > a ? words.slice(a, b).join(" ") : ""));
}

/**
 * Build the text regions of one stage. `ts` is TS_n, `ed` is ED_n (the parsed JSON files), `size` is the width and height of page/ocr.json.
 * No data gives an overlay with no region and zero counts.
 */
export function buildOverlay(stage: number, ts: unknown, ed: unknown, size: { width: number; height: number }): PageOverlay {
  const tp = parts(ts);
  const ep = parts(ed);
  const tsItems = new Map<string, Obj>();
  for (const k of OVERLAY_KINDS) for (const it of arr(tp[k])) {
    const o = obj(it);
    if (o && typeof o.item_id === "string" && o.item_id) tsItems.set(o.item_id, o);
  }
  const posBox = (it: Obj | undefined): Box | null => boxOf(obj(it?.position)?.box);
  const lines = arr(tp.lines).map(obj).filter((o): o is Obj => o !== null);
  const counts: OverlayCounts = {
    tsLines: lines.length,
    tsLinesWithPosition: lines.filter((o) => posBox(o) !== null).length,
    enItems: 0, chains: 0, drawnItems: 0, noPosition: 0, partial: 0, split: 0, regions: 0,
  };
  const items: Obj[] = [];
  for (const k of OVERLAY_KINDS) for (const it of arr(ep[k])) {
    const o = obj(it);
    if (o && typeof o.text === "string" && o.text.trim()) items.push(o);
  }
  // Chain the items that share a Japanese line (union-find; the owner of a line is the last item that named it).
  const parent = items.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const owner = new Map<string, number>();
  items.forEach((it, n) => {
    for (const r of arr(it.ja_refs)) {
      if (typeof r !== "string") continue;
      const o = owner.get(r);
      if (o !== undefined) parent[find(n)] = find(o);
      owner.set(r, n);
    }
  });
  const chains = new Map<number, number[]>();
  items.forEach((_, n) => {
    const root = find(n);
    chains.set(root, [...(chains.get(root) ?? []), n]);
  });
  counts.enItems = items.length;
  counts.chains = chains.size;
  const regions: OverlayRegion[] = [];
  const chainTexts: string[] = [];
  const noPositionIds: string[] = [];
  for (const members of chains.values()) {
    const refs: string[] = [];
    for (const n of members) for (const r of arr(items[n].ja_refs)) if (typeof r === "string" && !refs.includes(r)) refs.push(r);
    const boxes: Box[] = [];
    for (const r of refs) {
      const b = posBox(tsItems.get(r));
      if (b) boxes.push(b);
    }
    if (boxes.length === 0) {
      counts.noPosition += members.length;
      for (const n of members) noPositionIds.push(String(items[n].item_id ?? ""));
      continue;
    }
    if (boxes.length < refs.length) counts.partial += members.length;
    const { groups, thick } = groupsOf(boxes);
    if (groups.length > 1) counts.split += 1;
    const rects = groups.map(unionOf);
    const order = (n: number): number => fin(items[n].order) ?? n;
    const text = [...members].sort((a, b) => order(a) - order(b)).map((n) => String(items[n].text)).join(" ");
    const words = text.split(/\s+/).filter(Boolean);
    const chunks = chunksOf(words, rects);
    const chain = chainTexts.length;
    chainTexts.push(words.join(" "));
    rects.forEach((box, g) => regions.push({ chain, box, ja: groups[g], thick, text: chunks[g], tall: isTall(box) }));
    counts.drawnItems += members.length;
  }
  counts.regions = regions.length;
  return { stage, width: size.width, height: size.height, regions, chainTexts, counts, noPositionIds };
}
