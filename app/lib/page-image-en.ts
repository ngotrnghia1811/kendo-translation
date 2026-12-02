import "server-only";
import path from "node:path";

// Unit VW139 (plan P54, card P54.22): the folder of the English pictures. The program data/scripts/page-images-en/draw_english.py writes <folder>/<book>/pNNN.webp
// (same size and same name as the original page image of data/page-images). Only this Mac has the folder. The hosted site gets it later (an owner step, Q-A 3:174.6).
//   VIEWER_PAGE_IMAGE_EN_DIR   folder of the English pictures, one subfolder for each book. Default ../data/page-images-en from the app folder.
// An empty variable counts as not set.

export const DEFAULT_PAGE_IMAGE_EN_DIR = "../data/page-images-en";

export function loadPageImageEnDir(): string {
  const v = process.env.VIEWER_PAGE_IMAGE_EN_DIR?.trim();
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), v ? v : DEFAULT_PAGE_IMAGE_EN_DIR);
}
