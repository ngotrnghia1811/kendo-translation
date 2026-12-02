import "server-only";
import { readJson } from "./json";
import { buildOverlay, type PageOverlay } from "./page-overlay";
import { applyPositionsSidecar, sidecarName } from "./positions-sidecar";

// Unit VW138 (plan P54, card P54.17), owner design Q-A 3:168.1, 3:168.2: the text regions of the page view /page/<book>/<page> for each stage 0 to 3.
// Reads (no write): <run>/page/ocr.json (width, height), <run>/results/TS_n.json and ED_n.json. A stage with no TS_n or no ED_n has no overlay.
// Without a usable ocr.json (no width and height) there is no overlay at all: the page view then shows the plain image.
// Unit TR115 (Q-A 3:170.3, 3:176.6): <run>/results/positions_TS_<n>.json (written by the Translator command relink-page) is read FIRST: the items that it lists
// get its positions. A missing or broken sidecar changes nothing.
/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

export async function loadPageOverlays(runRel: string): Promise<Record<number, PageOverlay>> {
  const ocr = await readJson<J>(`${runRel}/page/ocr.json`);
  const width = Number(ocr?.width);
  const height = Number(ocr?.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return {};
  const out: Record<number, PageOverlay> = {};
  for (let n = 0; n < 4; n++) {
    const ts = await readJson<J>(`${runRel}/results/TS_${n}.json`);
    const ed = await readJson<J>(`${runRel}/results/ED_${n}.json`);
    if (ts && ed) out[n] = buildOverlay(n, applyPositionsSidecar(ts, await readJson<J>(`${runRel}/results/${sidecarName(n)}`)), ed, { width, height });
  }
  return out;
}
