// Unit VW142 (plan P54, card P54.26): the browser part of the pop-up place. Only the hook components/useAnchorPlace.ts imports it.
// It reads the rectangle of the button and the pop-up and writes the five style properties on the pop-up element.
// The rule that picks the numbers is in lib/anchor-place.ts (pure, tested without a browser).
// These two functions live outside the hook because the lint rule react-hooks/immutability refuses a write to an element that comes from a hook argument.
import { MD_MIN_WIDTH, anchorPlace, anchorStyle } from "./anchor-place";

const PROPS = ["left", "top", "right", "bottom", "max-height"] as const;

/** Remove the five properties, so the class place (right-4, top-20) or the phone sheet shows again. */
export function clearAnchor(el: HTMLElement): void {
  for (const p of PROPS) el.style.removeProperty(p);
}

/**
 * Put the pop-up just under the button that the selector finds.
 * With no button, or in a window under the md width, it clears the place instead (the class place stays).
 */
export function placeUnder(el: HTMLElement, buttonSelector: string): void {
  const button = document.querySelector(buttonSelector);
  if (!button || window.innerWidth < MD_MIN_WIDTH) {
    clearAnchor(el);
    return;
  }
  const b = button.getBoundingClientRect();
  // The natural height is the height of the content with no limit: the scroll height of the box plus its border.
  const natural = el.scrollHeight + (el.offsetHeight - el.clientHeight);
  const s = anchorStyle(
    anchorPlace({ left: b.left, top: b.top, right: b.right, bottom: b.bottom }, { width: el.offsetWidth, height: natural }, { width: document.documentElement.clientWidth, height: window.innerHeight }),
  );
  el.style.left = `${s.left}px`;
  el.style.top = `${s.top}px`;
  el.style.right = s.right;
  el.style.bottom = s.bottom;
  el.style.maxHeight = `${s.maxHeight}px`;
}
