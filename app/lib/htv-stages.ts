import { edForGroups, groupKey, pyStrip, sentenceGroups, shortId } from "./htv-groups";
import type { ReaderStageRow } from "./reader-types";

interface Item {
  item_id?: string;
  ja_refs?: string[];
  order?: number;
  text?: string;
  reading_order?: number;
}
interface Parts {
  lines?: Item[];
  block_title?: Item[];
  line_caption?: Item[];
  block_pillar?: Item[];
}
interface Result { after_program_step?: Parts; model_result?: Parts }

const lineNumber = (id: string): number => Number(/^[LT](\d+)$/i.exec(shortId(id))?.[1] ?? NaN);
const items = (value: unknown): Item[] => Array.isArray(value) ? value.filter((x) => x && typeof x === "object") : [];

export function stageParts(result: Result | null): Parts {
  const after = result?.after_program_step;
  const model = result?.model_result;
  const p = items(after?.lines).length ? after : model ?? after;
  return { lines: items(p?.lines), block_title: items(p?.block_title), line_caption: items(p?.line_caption), block_pillar: items(p?.block_pillar) };
}

/** Keep the lines and block titles of one TS stage, in page order. A stage without a main line has no record. */
export function tsStageRows(ts: Result | null): ReaderStageRow[] | null {
  const parts = stageParts(ts);
  const seen = new Set<string>();
  const rows: { readingOrder: number; row: ReaderStageRow }[] = [];
  for (const part of ["lines", "block_title"] as const) {
    for (const { item_id, text, reading_order } of parts[part] ?? []) {
      if (typeof item_id !== "string" || !pyStrip(item_id) || seen.has(item_id) || typeof text !== "string" || !pyStrip(text)) continue;
      if (typeof reading_order !== "number" || !Number.isInteger(reading_order)) continue;
      seen.add(item_id);
      rows.push({ readingOrder: reading_order, row: { key: item_id, text, part } });
    }
  }
  if (!rows.some(({ row }) => row.part === "lines")) return null;
  return rows.sort((a, b) => a.readingOrder - b.readingOrder).map(({ row }) => row);
}

/** Align each ED line to one TS_3 group, then use the ED_3 piece order and joiner. */
export function stageRows(pageId: string, ts3: Result | null, ed: Result | null): ReaderStageRow[] | null {
  const parts = stageParts(ed);
  if (!parts.lines?.length) return null;
  // The TS_3 side needs item IDs. Only after_program_step has them (model_result has none), so it has no fallback here (unit VW178).
  const tsAfter = ts3?.after_program_step;
  const groups = sentenceGroups({ lines: items(tsAfter?.lines), block_title: items(tsAfter?.block_title) });
  // A page with no main text line in TS_3 (titles and captions only) has no line group to align the ED lines to. It gets no stage rows.
  if (!groups.some((g) => g.part === "lines")) return null;
  const byPart = { lines: new Map<string, { id: string; row: number }>(), block_title: new Map<string, { id: string; row: number }>() };
  const earlier: { n: number; row: number }[] = [];
  groups.forEach((g, row) => {
    for (const id of g.ts_ids) {
      const short = shortId(id);
      if (!byPart[g.part].has(short)) byPart[g.part].set(short, { id, row });
      if (g.part === "lines" && Number.isFinite(lineNumber(id))) earlier.push({ n: lineNumber(id), row });
    }
  });
  earlier.sort((a, b) => b.n - a.n);
  const moved = new Set<number>();
  const aligned = { lines: [] as Item[], block_title: [] as Item[] };
  for (const part of ["lines", "block_title"] as const) {
    for (const it of parts[part] ?? []) {
      if (typeof it.text !== "string" || !pyStrip(it.text)) continue;
      const refs = itemsRefs(it.ja_refs);
      const twins = refs.map((ref) => byPart[part].get(shortId(ref)));
      const hit = twins.findIndex((t) => t !== undefined);
      const twin = hit < 0 ? undefined : twins[hit];
      // ED_3 uses the original title groups. A title without a twin is not a line.
      if (!twin && part === "block_title") continue;
      const row = twin?.row ?? earlier.find((x) => x.n < lineNumber(refs[0] ?? ""))?.row ?? 0;
      if (!twin || hit !== 0) moved.add(row);
      aligned[groups[row].part].push({ ...it, ja_refs: [groups[row].ts_ids[0]] });
    }
  }
  return edForGroups(groups, aligned).flatMap((r, i) => r.text ? [{ key: groupKey(pageId, groups[i]), text: r.text, ...(moved.has(i) ? { aligned: true } : {}) }] : []);
}

function itemsRefs(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
}
