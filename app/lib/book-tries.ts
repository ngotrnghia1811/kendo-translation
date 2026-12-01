import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { tryLines } from "./model-lines";

/**
 * Unit VW135 (owner pick Q-A 3:164.3 "Build R2, R3 and R4", row R4; report 20261128-134411-73a4a0 "did we not retry by switch to other claude card?").
 * Reads the failed file of the error line of a book row (pilot-run/<page folder>/<run folder>/failed/<box>.json, the path below the data folder)
 * and returns one line for each try of the call (lib/model-lines.ts tryLines). It only reads. Any problem gives null, so the row shows no list.
 * The path must have exactly the form of a failed file and stay inside the data folder. The file size is capped at 2 MB.
 * New file on purpose: the dev server keeps old module instances (build-units.md, "Viewer units: app copy").
 */

const SHAPE = /^pilot-run\/[^/\\]+\/[^/\\]+\/failed\/[^/\\]+\.json$/;
const MAX_BYTES = 2_000_000;

interface Hit {
  mtimeMs: number;
  size: number;
  ino: number;
  lines: string[] | null;
}
const cache = new Map<string, Hit>();

export async function readTries(root: string, rel: string | null | undefined): Promise<string[] | null> {
  if (typeof rel !== "string" || !SHAPE.test(rel) || rel.split("/").includes("..")) return null;
  const full = path.resolve(root, rel);
  const inside = path.relative(path.resolve(root), full);
  if (inside === "" || inside.startsWith("..") || path.isAbsolute(inside)) return null;
  let st;
  try {
    st = await fs.stat(full);
  } catch {
    cache.delete(full);
    return null;
  }
  if (!st.isFile() || st.size > MAX_BYTES) return null;
  const hit = cache.get(full);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size && hit.ino === st.ino) return hit.lines;
  let lines: string[] | null = null;
  try {
    const json: unknown = JSON.parse(await fs.readFile(full, "utf-8"));
    if (json !== null && typeof json === "object" && !Array.isArray(json)) lines = tryLines((json as Record<string, unknown>).attempts);
  } catch {
    lines = null;
  }
  cache.set(full, { mtimeMs: st.mtimeMs, size: st.size, ino: st.ino, lines });
  return lines;
}
