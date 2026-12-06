// VW142 (round 131, card P54.26): server-free tests of the pop-up place. Owner visual issue 20261202-122100-6629ed (2026-12-02 12:21 PST):
// "If I click a button, the pop-up should be right next to that button". Picks: Q-A 3:185.2 "All pop-ups of the Reader bar", Q-A 3:185.3 "Below the button, inside the window".
//   part 1  lib/anchor-place.ts   the rule (pure): below, right edge, above, cut, always inside the window, never over the button
//   part 2  lib/anchor-dom.ts     the browser part with a fake window, a fake document and a fake element: 5 properties, narrow window, no button, clear
//   part 3  source pins           the 2 pop-ups call the hook with the right selector, keep the old class place, the first-visit mode is left out
// A real browser check (3 window widths, screenshots) is a separate script: tools/aki-main/VW142/check142.mjs (port 3001, after the owner OK).
// Run: node scripts/vw142-test.mjs (from the app folder, TMPDIR set). The last line is "<n> passed, <m> failed". Made-up numbers only. No network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app);
const { check, done } = checker();
const A = await import("../lib/anchor-place.ts");
const D = await import("../lib/anchor-dom.ts");
const src = (rel) => readFileSync(path.join(app, rel), "utf8");

// ---------------------------------------------------------------- part 1: the rule
const VIEW = { width: 2591, height: 1284 }; // the screen of the owner report
const btn = (left, top, w = 100, h = 32) => ({ left, top, right: left + w, bottom: top + h });

await check("constants: md 768, gap 4, margin 8, min height 120, share 0.85", () => {
  assert.equal(A.MD_MIN_WIDTH, 768);
  assert.equal(A.GAP, 4);
  assert.equal(A.MARGIN, 8);
  assert.equal(A.MIN_HEIGHT, 120);
  assert.equal(A.MAX_HEIGHT_SHARE, 0.85);
});
await check("below the button: left edge at the left edge of the button, GAP under it", () => {
  const p = A.anchorPlace(btn(300, 40), { width: 320, height: 400 }, VIEW);
  assert.deepEqual(p, { left: 300, top: 40 + 32 + 4, maxHeight: Math.floor(1284 * 0.85), side: "below" });
});
await check("the button at the left of the bar (the report case) gives a pop-up at the left, not at the right edge", () => {
  const p = A.anchorPlace(btn(32, 56, 90, 30), { width: 320, height: 520 }, VIEW);
  assert.equal(p.left, 32);
  assert.equal(p.side, "below");
  assert.equal(p.top, 56 + 30 + 4);
});
await check("a wide pop-up that would pass the right edge: its right edge meets the right edge of the button", () => {
  const b = btn(2400, 40, 80, 30); // right 2480
  const p = A.anchorPlace(b, { width: 320, height: 300 }, VIEW);
  assert.equal(p.left, 2480 - 320);
  assert.equal(p.side, "below");
});
await check("the right-edge case never leaves the window on the left", () => {
  const p = A.anchorPlace(btn(10, 10, 50, 20), { width: 700, height: 100 }, { width: 700, height: 800 }); // 10 + 700 > 700 - 8, button.right - 700 < 0
  assert.ok(p.left >= A.MARGIN, `left ${p.left}`);
  assert.equal(p.left, A.MARGIN); // the clamp: low edge MARGIN
});
await check("the exact fit: left + width = view width - margin stays at the button", () => {
  const p = A.anchorPlace(btn(2591 - 8 - 320, 40), { width: 320, height: 200 }, VIEW);
  assert.equal(p.left, 2591 - 8 - 320);
});
await check("no room below but room above: it opens above the button", () => {
  const b = btn(100, 1240, 90, 30); // bottom 1270, view 1284
  const p = A.anchorPlace(b, { width: 320, height: 300 }, VIEW);
  assert.equal(p.side, "above");
  assert.equal(p.top, 1240 - 4 - 300);
});
await check("room both sides: below wins (the rule says below first)", () => {
  const b = btn(100, 600, 90, 30);
  const p = A.anchorPlace(b, { width: 320, height: 300 }, VIEW);
  assert.equal(p.side, "below");
});
await check("it fits neither side: the side with more room, height cut to that room", () => {
  const view = { width: 1440, height: 700 };
  const b = btn(100, 300, 90, 30); // below: 700-334-8 = 358, above: 300-4-8 = 288
  const p = A.anchorPlace(b, { width: 320, height: 900 }, view);
  assert.equal(p.side, "below");
  assert.equal(p.maxHeight, 358);
  assert.equal(p.top, 334);
  const b2 = btn(100, 420, 90, 30); // below: 700-454-8 = 238, above: 420-12 = 408
  const q = A.anchorPlace(b2, { width: 320, height: 900 }, view);
  assert.equal(q.side, "above");
  assert.equal(q.maxHeight, 408); // 408 is under the cap 595: the room is used
  assert.equal(q.top, 420 - 4 - 408);
});
await check("cut height: below with less room than the cap uses the room", () => {
  const view = { width: 1440, height: 1000 };
  const b = btn(100, 300, 90, 30); // below: 1000-334-8 = 658, cap 850, above 288
  const p = A.anchorPlace(b, { width: 320, height: 2000 }, view);
  assert.equal(p.side, "below");
  assert.equal(p.maxHeight, 658);
});
await check("exact fit below (h = room below): it stays below with the full cap, not cut", () => {
  const view = { width: 1440, height: 1000 }; // cap 850
  const b = btn(100, 358, 90, 30); // bottom 388: room below 1000 - 392 - 8 = 600
  const p = A.anchorPlace(b, { width: 320, height: 600 }, view);
  assert.equal(p.side, "below");
  assert.equal(p.maxHeight, 850);
  assert.equal(p.top, 392);
});
await check("exact fit above (h = room above, nothing below): it opens above with the full cap", () => {
  const view = { width: 1440, height: 1000 };
  const b = btn(100, 612, 90, 30); // room above 612 - 12 = 600, room below 1000 - 646 - 8 = 346
  const p = A.anchorPlace(b, { width: 320, height: 600 }, view);
  assert.equal(p.side, "above");
  assert.equal(p.maxHeight, 850);
  assert.equal(p.top, 612 - 4 - 600);
});
await check("a tie of the 2 rooms (neither fits): below wins and the height is the room", () => {
  const view = { width: 1440, height: 1000 };
  const b = btn(100, 485, 90, 30); // below 1000 - 519 - 8 = 473, above 485 - 12 = 473
  const p = A.anchorPlace(b, { width: 320, height: 900 }, view);
  assert.equal(p.side, "below");
  assert.equal(p.maxHeight, 473);
});
await check("a tiny window: below with less room than MIN_HEIGHT keeps MIN_HEIGHT", () => {
  const view = { width: 1440, height: 250 }; // cap 212
  const p = A.anchorPlace(btn(100, 90, 90, 30), { width: 320, height: 900 }, view); // below 250 - 124 - 8 = 118, above 78
  assert.equal(p.side, "below");
  assert.equal(p.maxHeight, A.MIN_HEIGHT);
});
await check("a tiny window: above with less room than MIN_HEIGHT keeps MIN_HEIGHT and the top stays MARGIN inside", () => {
  const view = { width: 1440, height: 250 }; // cap 212
  const p = A.anchorPlace(btn(100, 130, 90, 30), { width: 320, height: 900 }, view); // below 78, above 118
  assert.equal(p.side, "above");
  assert.equal(p.maxHeight, A.MIN_HEIGHT);
  assert.equal(p.top, A.MARGIN); // 130 - 4 - 120 = 6 is clamped to 8
});
await check("a pop-up taller than the cap is cut to the cap when there is room", () => {
  const p = A.anchorPlace(btn(100, 40), { width: 320, height: 5000 }, VIEW);
  assert.equal(p.maxHeight, Math.floor(1284 * 0.85));
});
await check("the cut height is never under MIN_HEIGHT", () => {
  const view = { width: 1440, height: 400 };
  const p = A.anchorPlace(btn(100, 190, 90, 30), { width: 320, height: 900 }, view); // below 168 above 178 -> above, 178
  assert.ok(p.maxHeight >= A.MIN_HEIGHT);
});
await check("property: 4000 random cases stay inside the window, never over the button", () => {
  let seed = 142;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  for (let i = 0; i < 4000; i++) {
    const view = { width: 800 + Math.floor(rnd() * 2000), height: 500 + Math.floor(rnd() * 900) };
    const w = 200 + Math.floor(rnd() * 200);
    const h = 50 + Math.floor(rnd() * 1500);
    const bw = 40 + Math.floor(rnd() * 150);
    const bh = 20 + Math.floor(rnd() * 20);
    const left = Math.floor(rnd() * (view.width - bw));
    const top = Math.floor(rnd() * (view.height - bh));
    const b = btn(left, top, bw, bh);
    const p = A.anchorPlace(b, { width: w, height: h }, view);
    const shown = Math.min(h, p.maxHeight);
    const why = JSON.stringify({ view, w, h, b, p });
    assert.ok(p.left >= A.MARGIN, "left " + why);
    assert.ok(p.left + w <= view.width - A.MARGIN, "right " + why);
    assert.ok(p.top >= A.MARGIN, "top " + why);
    if (p.side === "below") {
      assert.ok(p.top >= b.bottom + A.GAP - 1, "below the button " + why);
      assert.ok(p.top + shown <= view.height - A.MARGIN + 1 || p.maxHeight === A.MIN_HEIGHT, "bottom " + why);
    } else {
      assert.ok(p.top + shown <= b.top - A.GAP + 1, "above the button " + why);
    }
    assert.ok(p.maxHeight <= Math.max(A.MIN_HEIGHT, Math.floor(view.height * A.MAX_HEIGHT_SHARE)), "cap " + why);
  }
});
await check("anchorStyle: left, top, right auto, bottom auto, maxHeight", () => {
  const s = A.anchorStyle({ left: 5, top: 6, maxHeight: 7, side: "below" });
  assert.deepEqual(s, { left: 5, top: 6, right: "auto", bottom: "auto", maxHeight: 7 });
});

// ---------------------------------------------------------------- part 2: the browser part with fakes
function fakeEl({ w = 320, scroll = 400, offset = 402, client = 400 } = {}) {
  const style = {};
  const props = {};
  const el = {
    offsetWidth: w,
    scrollHeight: scroll,
    offsetHeight: offset,
    clientHeight: client,
    style: new Proxy(style, {
      set(t, k, v) {
        t[k] = v;
        return true;
      },
      get(t, k) {
        if (k === "removeProperty") return (p) => { delete t[p === "max-height" ? "maxHeight" : p]; };
        return t[k];
      },
    }),
    _props: props,
  };
  return { el, style };
}
function withWindow(innerWidth, innerHeight, buttonRect, fn, clientWidth = innerWidth) {
  const old = { window: globalThis.window, document: globalThis.document };
  globalThis.window = { innerWidth, innerHeight };
  globalThis.document = {
    querySelector: (sel) => (buttonRect && sel === "[data-components-open]" ? { getBoundingClientRect: () => buttonRect } : null),
    documentElement: { clientWidth },
  };
  try {
    return fn();
  } finally {
    globalThis.window = old.window;
    globalThis.document = old.document;
  }
}
await check("placeUnder writes the 5 properties for a wide window (numbers from the rule)", () => {
  const { el, style } = fakeEl();
  withWindow(2591, 1284, btn(32, 56, 90, 30), () => D.placeUnder(el, "[data-components-open]"));
  assert.equal(style.left, "32px");
  assert.equal(style.top, `${56 + 30 + 4}px`);
  assert.equal(style.right, "auto");
  assert.equal(style.bottom, "auto");
  assert.equal(style.maxHeight, `${Math.floor(1284 * 0.85)}px`);
});
await check("placeUnder measures the natural height as scrollHeight + border (offsetHeight - clientHeight)", () => {
  // natural 800 + 2 = 802 does not fit below a button at y 1000 in a 1284 window (space 242): above has 988 -> above
  const { el, style } = fakeEl({ scroll: 800, offset: 500, client: 498 });
  withWindow(2591, 1284, btn(32, 1000, 90, 30), () => D.placeUnder(el, "[data-components-open]"));
  const natural = 800 + 2;
  const cap = Math.floor(1284 * 0.85); // 1091 > natural
  assert.equal(style.top, `${1000 - 4 - natural}px`);
  assert.equal(style.maxHeight, `${cap}px`);
});
await check("the window width is the width without the scroll bar (documentElement.clientWidth), not innerWidth", () => {
  // innerWidth 2591, clientWidth 2576 (a 15 px bar): left 2260 + 320 = 2580 passes 2576 - 8 but not 2591 - 8
  const { el, style } = fakeEl();
  withWindow(2591, 1284, btn(2260, 56, 80, 30), () => D.placeUnder(el, "[data-components-open]"), 2576);
  assert.equal(style.left, `${2340 - 320}px`);
});
await check("a narrow window (under 768) writes nothing and clears an old place: the phone sheet stays", () => {
  const { el, style } = fakeEl();
  withWindow(2591, 1284, btn(32, 56), () => D.placeUnder(el, "[data-components-open]"));
  assert.ok("left" in style);
  withWindow(600, 900, btn(32, 56), () => D.placeUnder(el, "[data-components-open]"));
  assert.deepEqual(Object.keys(style), []);
  const second = fakeEl();
  withWindow(767, 900, btn(32, 56), () => D.placeUnder(second.el, "[data-components-open]"));
  assert.deepEqual(Object.keys(second.style), []);
  const third = fakeEl();
  withWindow(768, 900, btn(32, 56), () => D.placeUnder(third.el, "[data-components-open]"));
  assert.ok("left" in third.style, "768 is wide enough (md)");
});
await check("no button found: nothing is written, an old place is cleared (the class place shows)", () => {
  const { el, style } = fakeEl();
  withWindow(2591, 1284, btn(32, 56), () => D.placeUnder(el, "[data-components-open]"));
  withWindow(2591, 1284, null, () => D.placeUnder(el, "[data-components-open]"));
  assert.deepEqual(Object.keys(style), []);
});
await check("a wrong selector finds no button", () => {
  const { el, style } = fakeEl();
  withWindow(2591, 1284, btn(32, 56), () => D.placeUnder(el, "[data-other]"));
  assert.deepEqual(Object.keys(style), []);
});
await check("clearAnchor removes the 5 properties", () => {
  const { el, style } = fakeEl();
  withWindow(2591, 1284, btn(32, 56), () => D.placeUnder(el, "[data-components-open]"));
  assert.equal(Object.keys(style).length, 5);
  D.clearAnchor(el);
  assert.deepEqual(Object.keys(style), []);
});

// ---------------------------------------------------------------- part 3: source pins
const hook = src("components/useAnchorPlace.ts");
const list = src("components/ReaderComponentList.tsx");
const settings = src("components/BandSettings.tsx");
const book = src("components/ReaderBook.tsx");
const code = (s) => s.split("\n").filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join("\n");

await check("Components pop-up: ref, hook with [data-components-open], off in the embedded mode, class place kept", () => {
  const c = code(list);
  assert.ok(/const dialog = useRef<HTMLDivElement>\(null\)/.test(c));
  assert.ok(c.includes('useAnchorPlace(dialog, "[data-components-open]", !embedded)'));
  assert.ok(/ref=\{dialog\}/.test(c));
  assert.ok(c.includes("md:right-4 md:top-20 md:w-80"), "the old class place stays as the first place");
  // the hook call comes before the early return of the embedded mode (rules of hooks)
  assert.ok(c.indexOf("useAnchorPlace(") < c.indexOf("if (embedded)"));
});
await check("Settings pop-up: ref, hook with the band opener, and first-visit placement stays separate", () => {
  const c = code(settings);
  assert.ok(c.includes('useAnchorPlace(panel, "[data-band-settings-open]", open?.source === "band")'));
  assert.ok(/ref=\{panel\}/.test(c));
  assert.ok(c.includes("md:fixed md:right-4 md:top-14 md:w-72"));
  assert.ok(src("components/ReaderSettingsPanel.tsx").includes('export const FIRST_VISIT_SIDE = "md:left-4"'));
  const start = c.indexOf("export default function BandSettings");
  assert.ok(start > 0);
  assert.ok(c.indexOf("useAnchorPlace(panel", start) > start && c.indexOf("useAnchorPlace(panel", start) < c.indexOf("return (", start));
});
await check("each anchor selector matches one button in its owner component", () => {
  const c = code(book);
  assert.equal((c.match(/data-components-open/g) || []).length, 1);
  assert.equal((settings.match(/<button[^>]*data-band-settings-open/g) || []).length, 1);
});
await check("the hook: layout effect, resize, scroll (capture), ResizeObserver, cleanup removes the place", () => {
  const c = code(hook);
  assert.ok(c.includes("useLayoutEffect("));
  assert.ok(/place\(\);\s*window\.addEventListener\("resize", place\)/.test(c), "the first place call runs before the first paint");
  assert.ok(c.includes('window.addEventListener("resize", place)'));
  assert.ok(c.includes('window.addEventListener("scroll", place, true)'));
  assert.ok(c.includes('window.removeEventListener("scroll", place, true)'));
  assert.ok(c.includes("new ResizeObserver(place)"));
  assert.ok(c.includes("watcher?.disconnect()"));
  assert.ok(c.includes("clearAnchor(el)"));
  assert.ok(!/useState/.test(c), "the hook sets no React state");
});
await check("the Components and band Settings pop-ups import the hook, not the book search or page sheet", () => {
  for (const f of ["components/ReaderBook.tsx", "components/BookSearch.tsx", "components/ReaderPageView.tsx"]) assert.ok(!src(f).includes("useAnchorPlace"), f);
  assert.ok(list.includes('from "./useAnchorPlace"'));
  assert.ok(settings.includes('from "./useAnchorPlace"'));
});
await check("the narrow-window guard uses the md width of the rule file", () => {
  assert.ok(code(src("lib/anchor-dom.ts")).includes("window.innerWidth < MD_MIN_WIDTH"));
});

done();
