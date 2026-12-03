"use client";
import { useLayoutEffect, type RefObject } from "react";
import { clearAnchor, placeUnder } from "@/lib/anchor-dom";

/*
 * Unit VW142 (plan P54, card P54.26; owner visual issue 20261202-122100-6629ed, Q-A 3:185.2 to 3:185.4):
 * a pop-up that a button opens sits right under that button. The rule is in lib/anchor-place.ts, the browser part in lib/anchor-dom.ts.
 *
 * How it works:
 *   - The pop-up keeps its class place (right-4, top-20) as the first place and as the place when the browser code does not run.
 *   - In the layout effect (before the first paint) the hook finds the button with the selector, measures both, and writes left, top, right, bottom and maxHeight on the element.
 *   - It does that again on window resize, on scroll (the bar is sticky, a fixed pop-up must follow the button), and when the pop-up changes size.
 *   - Under the md width (768 px) it writes nothing: the pop-up stays the bottom sheet of the design.
 *   - The cleanup removes the five properties, so the element never keeps a stale place.
 * The hook sets no React state. React does not manage style on these elements (the prop style is not used), so React never resets the five properties.
 */
export function useAnchorPlace(popup: RefObject<HTMLElement | null>, buttonSelector: string, enabled: boolean): void {
  useLayoutEffect(() => {
    const el = popup.current;
    if (!enabled || !el) return;
    const place = () => placeUnder(el, buttonSelector);
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    watcher?.observe(el);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      watcher?.disconnect();
      clearAnchor(el);
    };
  }, [popup, buttonSelector, enabled]);
}
