// Unit TR115 (plan P54, card P54.23), owner design Q-A 3:170.3 and 3:176.6: the sidecar file results/positions_TS_<n>.json.
// The Translator command `relink-page` writes it next to TS_<n>.json for a page whose text positions were missing (a dotted leader line, a turned scan).
// It never edits TS_<n>.json. A reader of the positions (the page overlay of the Monitor page view, unit VW138) reads the sidecar FIRST:
// an item that the sidecar lists gets the position of the sidecar (an object with a `box`, or null), the other items keep the position of TS_n.
// This file is pure (no import, no server, no browser). The same rule is in Python: data/scripts/page-images-en/draw_english.py apply_positions_sidecar.
// Shape: { schema: "positions-sidecar-v1", stage, turn, ocr_size: [w, h], items: { "<item_id>": { method, ocr_line_id, score, box } | null } }

export const SIDECAR_SCHEMA = "positions-sidecar-v1";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);

/** The file name of the sidecar of stage n. */
export const sidecarName = (n: number): string => `positions_TS_${n}.json`;

/**
 * A copy of TS_n with the positions of the sidecar. `ts` is the parsed TS_n file, `sidecar` the parsed sidecar file (or null).
 * Returns `ts` itself when the sidecar is missing, has another schema, or lists no usable item. Never changes its arguments.
 * The items live in after_program_step, else model_result (the same pick as lib/page.ts pickParts).
 */
export function applyPositionsSidecar(ts: unknown, sidecar: unknown): unknown {
  const side = obj(sidecar);
  const items = obj(side?.items);
  const root = obj(ts);
  if (!side || side.schema !== SIDECAR_SCHEMA || !items || !root) return ts;
  const key = obj(root.after_program_step) ? "after_program_step" : obj(root.model_result) ? "model_result" : null;
  if (!key) return ts;
  const parts = root[key] as Obj;
  const out: Obj = {};
  let used = 0;
  for (const [name, value] of Object.entries(parts)) {
    if (!Array.isArray(value)) {
      out[name] = value;
      continue;
    }
    out[name] = value.map((it) => {
      const o = obj(it);
      const id = o?.item_id;
      if (!o || typeof id !== "string" || !Object.prototype.hasOwnProperty.call(items, id)) return it;
      const pos = items[id];
      if (pos !== null && !obj(pos)) return it; // a broken entry leaves the position of TS_n
      used++;
      return { ...o, position: pos };
    });
  }
  return used === 0 ? ts : { ...root, [key]: out };
}
