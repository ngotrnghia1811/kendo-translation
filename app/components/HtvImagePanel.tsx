"use client";
import type { CSSProperties } from "react";
import { DragHandle } from "./HtvPanelFrame";
import PageImageEn from "./PageImageEn";
import { PanelTitleBar, type BarApi } from "./PanelDragBar";
import { CornerHandle, useStoredSize } from "./PanelResize";
import { SIZE_LIMITS } from "@/lib/panel-size";

/*
 * Unit VW139 (plan P54, card P54.22): the 4th big panel of the Page view of /translate/<book>, "Page image".
 * Owner words (Q-A 3:172.3 note, 2026-12-01): "JUST DO IT THE SAME WAY AS THE ORIGINAL BOOK PAGE IMAGE PANEL." So the panel is built like the panel "Page image" of the Monitor page view
 * (components/PagePanels.tsx): a title bar to drag it (unit VW117), a width handle on the border that faces the pages panel and a corner handle for width and height (unit VW115),
 * a double click on a handle sets the old size again. The sizes stay in this browser (keys vw115:size:translate:image).
 * The body is components/PageImageEn.tsx: the switch Original / English / Side by side. HtvBook draws this panel only in the Page view and only for translators and admins.
 * [unit default VW139] The old width is 480 px (the Monitor page view uses 300 px, where the English text is about 5 px high and cannot be read: see unit VW138).
 * Below the lg width (1024 px) the panels stand one under the other, with no handles, and the panel takes the full width.
 */

export const IMAGE_PANEL_WIDTH = 480;

export default function HtvImagePanel({ pageId, n, bar, edge }: { pageId: string; n: number; bar: BarApi | null; edge: "left" | "right" }) {
  const stored = useStoredSize("translate", "image");
  const w = stored.size.w ?? IMAGE_PANEL_WIDTH;
  const h = stored.size.h;
  const limit = h !== undefined ? " lg:max-h-none" : " max-h-[calc(100vh-2rem)] lg:max-h-[calc(100vh-4rem)]";
  return (
    <div className="min-w-0 max-lg:w-full lg:sticky lg:top-4 lg:w-[var(--image-w)] lg:shrink-0" style={{ "--image-w": `${w}px` } as CSSProperties} data-reorder-item="image" data-image-panel>
      <PanelTitleBar id="image" bar={bar} title="Page image" name="page image panel" from="lg" />
      <div className="relative min-w-0" data-page-panel="image">
        <div
          className={"overflow-auto rounded border border-line bg-white p-2" + limit + (h !== undefined ? " lg:h-[var(--panel-h)]" : "")}
          style={h !== undefined ? ({ "--panel-h": `${h}px` } as CSSProperties) : undefined}
        >
          <PageImageEn pageId={pageId} n={n} />
        </div>
        <DragHandle
          side={edge}
          width={w}
          min={SIZE_LIMITS.w.min}
          max={SIZE_LIMITS.w.max}
          onWidth={(next) => stored.set({ w: next })}
          onReset={() => stored.set({ w: null })}
          label="Drag to change the width of the page image panel"
          attr="data-translate-edge-image"
          className="max-lg:hidden"
        />
        <CornerHandle label="Drag to change the width and the height of the page image panel" attr="data-translate-corner-image" onSize={stored.set} onReset={stored.reset} className="max-lg:hidden" />
      </div>
    </div>
  );
}
