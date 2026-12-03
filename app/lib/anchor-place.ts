// Unit VW142 (plan P54, card P54.26): where a pop-up opens, counted from its button.
// Owner visual issue 20261202-122100-6629ed (2026-12-02 12:21 PST): "If I click a button, the pop-up should be right next to that button".
// Owner picks Q-A 3:185.2 ("All pop-ups of the Reader bar") and Q-A 3:185.3 ("Below the button, inside the window").
// This file is pure (no import, no browser, no server). The hook components/useAnchorPlace.ts reads the rectangles and calls anchorPlace.
//
// The rule:
//   - The pop-up opens just below its button (GAP px under it). Its left edge is at the left edge of the button.
//   - If it would pass the right edge of the window, its right edge meets the right edge of the button instead.
//   - If it does not fit below, it opens above the button when it fits there.
//   - If it fits neither below nor above, it opens on the side with more room and its height is cut to that room (the pop-up scrolls inside).
//   - It always stays MARGIN px inside the window.
//   - A narrow window (under MD_MIN_WIDTH px) keeps the bottom sheet of the design (VISION-viewer 15.26.6.2): the hook does nothing there.

/** The Tailwind breakpoint md. The pop-up is a bottom sheet below this width. */
export const MD_MIN_WIDTH = 768;
/** Space between the button and the pop-up, in px. */
export const GAP = 4;
/** Smallest space between the pop-up and the window edge, in px. */
export const MARGIN = 8;
/** The pop-up is never cut under this height, in px. */
export const MIN_HEIGHT = 120;
/** The old class max-h-[85vh] of both pop-ups, as a share of the window height. */
export const MAX_HEIGHT_SHARE = 0.85;

export type Box = { left: number; top: number; right: number; bottom: number };
export type Place = {
  left: number;
  top: number;
  /** The height limit in px. The pop-up scrolls inside when its content is taller. */
  maxHeight: number;
  side: "below" | "above";
};

function clamp(n: number, low: number, high: number): number {
  return Math.min(Math.max(n, low), Math.max(low, high));
}

/**
 * @param button the rectangle of the button in window px (getBoundingClientRect)
 * @param popup  width and natural height of the pop-up in px (the height it would have with no limit)
 * @param view   width and height of the window in px
 */
export function anchorPlace(button: Box, popup: { width: number; height: number }, view: { width: number; height: number }): Place {
  const cap = Math.max(MIN_HEIGHT, Math.floor(view.height * MAX_HEIGHT_SHARE));
  const h = Math.min(Math.max(popup.height, 0), cap);
  const w = Math.max(popup.width, 0);
  const below = view.height - (button.bottom + GAP) - MARGIN;
  const above = button.top - GAP - MARGIN;

  let side: "below" | "above";
  let maxHeight: number;
  if (h <= below) {
    side = "below";
    maxHeight = cap;
  } else if (h <= above) {
    side = "above";
    maxHeight = cap;
  } else if (below >= above) {
    side = "below";
    maxHeight = Math.max(MIN_HEIGHT, Math.min(cap, Math.floor(below)));
  } else {
    side = "above";
    maxHeight = Math.max(MIN_HEIGHT, Math.min(cap, Math.floor(above)));
  }
  const shown = Math.min(h, maxHeight);
  const top = side === "below" ? button.bottom + GAP : button.top - GAP - shown;

  let left = button.left;
  if (left + w > view.width - MARGIN) left = button.right - w;
  left = clamp(left, MARGIN, view.width - MARGIN - w);

  return { left: Math.round(left), top: Math.round(Math.max(top, MARGIN)), maxHeight: Math.round(maxHeight), side };
}

/** The inline style of the pop-up. It replaces the class place (right-4, top-20) and keeps the class width. */
export function anchorStyle(p: Place): { left: number; top: number; right: "auto"; bottom: "auto"; maxHeight: number } {
  return { left: p.left, top: p.top, right: "auto", bottom: "auto", maxHeight: p.maxHeight };
}
