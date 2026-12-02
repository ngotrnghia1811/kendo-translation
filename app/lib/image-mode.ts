// Unit VW139 (plan P54, card P54.22): the page image of a translated page in two versions for staff, as plain functions without React, so that scripts/vw139-test.mjs can test them.
// Owner design: Q-A 3:173.2 "Stored English picture" (a program draws the English once, the Viewer shows two plain pictures), Q-A 3:174.2 (drawn on the Viewer WebP, same size, same name),
// Q-A 3:174.4 (a page with no English picture shows the original and the note), Q-A 3:174.5 (a switch, default Original, AND two pictures side by side).
// Owner words (Q-A 3:172.3 note): "JUST DO IT THE SAME WAY AS THE ORIGINAL BOOK PAGE IMAGE PANEL. The database will store both the original image and the translated image".
// Terms: original = the Viewer WebP of the page (route /api/read/image/<book>/<page>). English picture = the same WebP with the English text drawn on it
// (route /api/read/image-en/<book>/<page>, staff only, written by data/scripts/page-images-en/draw_english.py).

export type ImageMode = "original" | "english" | "both";

/** The modes in the order of the switch buttons. */
export const IMAGE_MODES: readonly ImageMode[] = ["original", "english", "both"];

/** The text on each switch button. */
export const MODE_LABEL: Record<ImageMode, string> = { original: "Original", english: "English", both: "Side by side" };

/** The storage key of the choice. One key for both screens (the Page view of /translate/<book> and the Reader), so the choice follows the staff member. */
export const IMAGE_MODE_KEY = "vw139:image-mode";

/** The grey note under a page that has no English picture (Q-A 3:174.4). */
export const NO_ENGLISH_NOTE = "No English picture for this page.";

/** The address of the English picture for a page ID such as "left_foot_full/p048". */
export function englishHref(pageId: string): string {
  return `/api/read/image-en/${pageId}`;
}

/** A stored value as a mode. Anything that is not a mode gives the default, Original. */
export function parseImageMode(value: unknown): ImageMode {
  return value === "english" || value === "both" || value === "original" ? value : "original";
}

/** The text that goes into storage. The default (Original) gives null: the caller removes the key. */
export function serializeImageMode(mode: ImageMode): string | null {
  return mode === "original" ? null : mode;
}

/**
 * Who sees the English picture: a signed-in translator or admin, on the live screen. A reader account, a visitor of a view-only link and a saved copy with no network never do.
 * The route /api/read/image-en says 403 to a reader as well, so this rule only decides what the screen draws.
 */
export function canSeeEnglish(o: { role: string; linkVisitor?: boolean; offline?: boolean }): boolean {
  return o.role !== "reader" && !o.linkVisitor && !o.offline;
}

export const showsOriginal = (mode: ImageMode): boolean => mode !== "english";
export const showsEnglish = (mode: ImageMode): boolean => mode !== "original";

/**
 * What the panel shows. `failed` is true when the browser could not load the English picture (no file for this page).
 * - original: the original only (the English file is never asked for).
 * - english: the English picture; when it failed, the original and the note.
 * - both: the original and the English picture side by side; when it failed, the original and the note in the place of the English picture.
 */
export function panelParts(mode: ImageMode, failed: boolean): { original: boolean; english: boolean; note: boolean } {
  if (mode === "original") return { original: true, english: false, note: false };
  if (mode === "english") return failed ? { original: true, english: false, note: true } : { original: false, english: true, note: false };
  return { original: true, english: !failed, note: failed };
}

// ---------------------------------------------------------------- turn the picture (owner note, Q-A 3:175.5: "Also add option to rotate image on the panel")

/** The turn of the pictures in the panel, in degrees clockwise. It is not stored: a new page starts at 0. */
export type Turn = 0 | 90 | 180 | 270;

/** The text of the turn buttons (the arrows are in the button, the text is for the screen reader and the tooltip). */
export const TURN_LABEL = { left: "Turn left", right: "Turn right", reset: "Reset turn" } as const;

/** The turn after one click: step 1 turns 90 degrees clockwise (right), step -1 counter-clockwise (left). */
export function nextTurn(turn: Turn, step: 1 | -1): Turn {
  return ((((turn + 90 * step) % 360) + 360) % 360) as Turn;
}

/** The natural size that a picture is assumed to have until the browser has loaded it (A4 portrait at 150 dpi, like the Viewer images). */
export const DEFAULT_NATURAL = { w: 1240, h: 1754 } as const;

/**
 * The frame of a picture that is turned. A turn of 90 or 270 degrees swaps width and height: the frame has the ratio natH / natW (width over height),
 * and the picture inside is natW / natH * 100 percent of the frame width wide, so that its turned height is the frame width. A turn of 0 or 180 keeps the layout.
 */
export function turnedFrame(turn: Turn, natW: number, natH: number): { sideways: boolean; ratio: number; widthPct: number } {
  const w = natW > 0 ? natW : DEFAULT_NATURAL.w;
  const h = natH > 0 ? natH : DEFAULT_NATURAL.h;
  const sideways = turn === 90 || turn === 270;
  return sideways ? { sideways, ratio: h / w, widthPct: (w / h) * 100 } : { sideways, ratio: w / h, widthPct: 100 };
}
