import { OVERLAY_FONT } from "@/lib/overlay-browser";
import type { LayerModel } from "@/lib/overlay-layout";

// Unit VW138 (plan P54, card P54.17): the English layer of the page image, drawn from the numbers of lib/overlay-layout.ts (assembleLayer). No state, no browser call, so a
// test can render it on the server. The layer has the size of the OCR image; PageOverlayImage scales it to the screen with one CSS transform.
// Row 3 of Q-A 3:168.3: a turned region holds an inner box with `rotate(90deg)` about its top left corner. Row 2: a region with `frame` gets a red inset frame.

export default function OverlayLayer({ model, width, height }: { model: LayerModel; width: number; height: number }) {
  return (
    <div data-overlay-layer aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, width, height, fontFamily: OVERLAY_FONT }}>
      {model.ja.map((j) => (
        <div key={j.key} data-overlay-ja style={{ position: "absolute", left: j.left, top: j.top, width: j.width, height: j.height, background: j.background }} />
      ))}
      {model.regions.map((r) => (
        <div
          key={r.key}
          data-overlay-region
          data-overflow={r.overflow ? "true" : undefined}
          title={r.title}
          style={{ position: "absolute", left: r.left, top: r.top, width: r.width, height: r.height, background: r.background, color: r.color, overflow: "hidden" }}
        >
          {r.text ? (
            <div
              data-overlay-text
              data-turned={r.text.turned ? "true" : undefined}
              style={{
                position: "absolute",
                left: r.text.left,
                top: r.text.top,
                width: r.text.width,
                height: r.text.height,
                boxSizing: "border-box",
                padding: r.text.pad,
                transformOrigin: "0 0",
                transform: r.text.turned ? "rotate(90deg)" : undefined,
                fontSize: r.text.fontPx,
                lineHeight: `${r.text.linePx}px`,
                whiteSpace: "pre",
              }}
            >
              {r.text.lines.map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
          ) : null}
          {r.frame > 0 ? <div data-overlay-frame-red style={{ position: "absolute", inset: 0, boxShadow: `inset 0 0 0 ${r.frame}px #ff0000`, pointerEvents: "none" }} /> : null}
        </div>
      ))}
    </div>
  );
}
