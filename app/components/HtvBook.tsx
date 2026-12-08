"use client";
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { HtvBookIndex, HtvBookPage, HtvPageTag, Role } from "@/lib/htv-types";
import { INDEX_WIDTH, TL3_WIDTH, type PaneId, type ViewName } from "@/lib/htv-settings";
import { COLUMN_IDS, TRANSLATE_PANEL_IDS, edgeToward, moveVisible, shownColumns } from "@/lib/panel-order"; // Unit VW117 (Q-A 3:96.6 rows 4 to 6): the order of the panels and of the page columns.
import { ColumnOrderContext, useColumnOrder } from "./ColumnOrder";
import { MoveButtons, PanelTitleBar, grabClass, useReorder } from "./PanelDragBar";
import ResetLayoutButton from "./ResetLayoutButton";
import HtvImagePanel from "./HtvImagePanel"; // Unit VW139 (Q-A 3:172.3, 3:173.2): the 4th big panel "Page image" with the original and the English picture.
import { usePanelOrder } from "./usePanelOrder";
import { canSeeEnglish } from "@/lib/image-mode"; // Unit VW139 (Q-A 3:172.3): only translators and admins get the panel "Page image".
import { parsePageNumber } from "@/lib/htv-format";
import { BAR_VAR, barHeightValue, barOffsetCss } from "@/lib/htv-bar-offset"; // Unit VW113 (Q-A 3:81.2 row 4): the jump offset follows the height of the sticky bar.
import { VerdictPill } from "./Pills";
import { capFirst, pageNumberText } from "@/lib/readable-names"; // Unit VW96 (Q-A 3:17.4): "Page 1" in place of the bare "slug/p001".
import { bookNames, staffBookName } from "@/lib/htv-titles";
import HtvIndex from "./HtvIndex";
import HtvPageSection from "./HtvPageSection";
import HtvPanelFrame, { CollapsedBar } from "./HtvPanelFrame";
import Tl3Panel from "./HtvPanel";
import { PaneSettingsRegistration, usePaneSetting, useTl3Width, useUiSettings } from "./PaneSettings";
import { NEXT_TITLE, PREVIOUS_TITLE } from "@/lib/page-move"; // Unit VW116 (Q-A 3:95.4 row a): the one shared key rule and the button titles that name the keys.
import { useTranslatePageKeys } from "./useTranslatePageKeys";

// Book screen of the human-translation-view (unit UXC step D, round 59). VISION-viewer 15.16.2.
// Round 58 answer 3 (Q-A 2026-10-28 l201): "Not just translated pages. All pages. With agent translated pages tagged."
// Round 59 answer 3 (l221): a page with no agent translation shows its page number and the tag "No agent translation" only.
// Round 59 answer 4 (l222): Save per page section, left index with Go to page, month headings, no tick-all button.
// One section for each page. A section loads its rows when it is within 2 pages of the screen. A section with unsaved text never unloads.
// One TL_3 information panel shows the page in view (the section at 35 percent of the screen height). A click on a page heading pins that page.
// Unit UXC2 (round 61, Q-A l263 to l265):
//   - A switch "Scroll view" / "Page view". The page view shows one page at a time with Previous page, Next page, and a page number box.
//     The URL form is ?view=page&at=p048. A view in the URL wins, else the view of the account, else the scroll view.
//   - Both side panels collapse to a bar of about 28 px. The state and the widths stay in the account (key ui).
//   - A sticky header row above the rows holds one cog for each column: Japanese, Agent translation, Your translation, Comments, and Version history.

const KEEP_PAGES = 8; // [unit default] a clean section farther than this from the screen unloads
const NEAR_MARGIN = "500px 0px"; // [unit default] a section within this distance of the screen counts as near
const LOAD_RADIUS = 2; // VISION-viewer 15.16.2: a section loads its rows when it is within 2 pages of the screen
const BATCH = 8; // the route /api/htv/page takes 8 pages at most
const TAGGED_HEIGHT = 360; // [unit default] height of a tagged section that is not loaded
const ANCHOR_MS = 5000; // [unit default] after a jump, the target stays at the top for this time unless the user scrolls

async function api<T = Record<string, unknown>>(method: string, url: string, body?: unknown): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = {} as T & { error?: string };
  try {
    data = await r.json();
  } catch {
    /* no body */
  }
  return { ok: r.ok, status: r.status, data };
}

interface User {
  name: string;
  email: string;
  role: Role;
}

const Section = memo(function Section({
  n,
  name,
  slug,
  bookTitle,
  tag,
  page,
  user,
  pinned,
  canPin,
  minHeight,
  register,
  onPin,
  onDirty,
  onReload,
}: {
  n: number;
  name: string;
  slug: string;
  /** The title that follows "Page n" in the heading (English, else Japanese). Empty when the book has no title. */
  bookTitle: string;
  tag: HtvPageTag | undefined;
  page: HtvBookPage | undefined;
  user: User;
  pinned: boolean;
  /** False in the page view, where the panel always follows the shown page. */
  canPin: boolean;
  minHeight: number | undefined;
  register: (n: number, el: HTMLElement | null) => void;
  onPin: (n: number) => void;
  onDirty: (n: number, dirty: boolean) => void;
  onReload: (n: number) => Promise<void>;
}) {
  // Unit VW110 (Q-A 3:74.5 part 1, Q-A 3:72.2): the same heading as a loaded section (components/HtvPageSection.tsx): "Page 1" and then the book title.
  // The page ID is the hover text. The attributes data-pin and data-page-heading keep the page ID.
  const pinButton = canPin ? (
    <button
      type="button"
      onClick={() => onPin(n)}
      aria-pressed={pinned}
      title={`Page ID ${slug}/${name}. ` + (pinned ? "The TL_3 information panel is pinned to this page. Click to follow the page in view." : "Click to show the TL_3 information panel of this page")}
      className={"underline-offset-2 hover:underline " + (pinned ? "text-accent" : "")}
      data-pin={`${slug}/${name}`}
    >
      {capFirst(pageNumberText(name))}
    </button>
  ) : (
    <span data-page-heading={`${slug}/${name}`} title={`Page ID ${slug}/${name}`}>
      {capFirst(pageNumberText(name))}
    </span>
  );
  const titleText = bookTitle ? (
    <span className="text-base font-normal text-muted" data-page-book-title>
      {bookTitle}
    </span>
  ) : null;
  return (
    <section
      id={name}
      data-section={name}
      data-n={n}
      ref={(el) => register(n, el)}
      style={page?.data ? { scrollMarginTop: barOffsetCss() } : { minHeight, scrollMarginTop: barOffsetCss() }}
      className="border-t border-line py-3"
    >
      {!tag ? (
        <h2 className="flex flex-wrap items-center gap-3 text-base font-semibold">
          {pinButton}
          {titleText}
          <span className="rounded bg-stone-200 px-2 py-0.5 text-sm font-normal text-stone-700" data-untagged>
            No agent translation
          </span>
        </h2>
      ) : page?.data ? (
        <HtvPageSection page={page} data={page.data} user={user} pinned={pinned} canPin={canPin} onPin={onPin} onDirty={onDirty} onReload={onReload} />
      ) : (
        <div>
          <h2 className="flex flex-wrap items-center gap-3 text-lg font-semibold">
            {pinButton}
            {titleText}
            <VerdictPill verdict={tag.verdict} score={tag.score} />
            <span className="font-mono text-xs font-normal text-muted">{tag.shownRunId}</span>
          </h2>
          <p className="mt-2 text-sm text-muted" data-loading>
            Loading the rows of this page…
          </p>
        </div>
      )}
    </section>
  );
});

// Round 61 answer 5 (Q-A l265): "A sticky header row above the rows: Japanese (cog) | Agent translation (cog) | Your translation (cog), plus one comments cog".
// The version history pane is per page section, so its cog sits in the same header row (unit default). No row holds a cog.
const HEADER_COLUMNS: { id: PaneId; label: string; writer: boolean }[] = [
  { id: "ja", label: "Japanese", writer: false },
  { id: "agent", label: "Agent translation", writer: false },
  { id: "own", label: "Your translation", writer: true },
  { id: "comments", label: "Comments", writer: true },
  { id: "versions", label: "Version history", writer: true },
];

const COLUMN_BY_ID = new Map<string, (typeof HEADER_COLUMNS)[number]>(HEADER_COLUMNS.map((c) => [c.id, c]));

function ColumnHeader({ readOnly, onHeight }: { readOnly: boolean; onHeight: () => void }) {
  // Unit VW113 (Q-A 3:81.2 row 4): the bar takes 1 line at 1280 px and 3 lines at 390 px. It writes its height into --htv-bar-h on the element that holds the
  // sections, so that the scroll margin of each page section and chapter heading (barOffsetCss) follows the real height. The layout of the bar stays as it was.
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const holder = el?.parentElement;
    if (!el || !holder) return;
    let last = "";
    const measure = () => {
      const value = barHeightValue(el.getBoundingClientRect().height);
      if (value === null || value === last) return;
      last = value;
      holder.style.setProperty(BAR_VAR, value);
      onHeight();
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onHeight]);
  // Unit VW117 (Q-A 3:96.6 rows 4 and 5): the labels stand in the saved order of the columns, and every page section follows the same order (components/HtvPageSection.tsx).
  // A label moves by a drag of its name or by the buttons ◀ ▶ (from the lg width on). A read-only viewer does not see the writer columns, so the order holds for the columns that it sees.
  const { order, set } = useColumnOrder();
  const shown = shownColumns(order, readOnly);
  const reorder = useReorder({ ids: shown, onMove: (from, to) => set(moveVisible(order, shown, from, to)), minWidth: 1024, moveAttr: "data-column-move" });
  return (
    <div
      ref={ref}
      className="sticky top-0 z-20 mb-1 flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-line bg-background px-3 py-1.5 text-sm"
      style={{ fontFamily: "var(--font-sans)" }}
      data-column-header
    >
      {shown.map((id) => {
        const c = COLUMN_BY_ID.get(id);
        if (!c) return null;
        const bar = reorder.barFor(id);
        return (
          <span key={c.id} className="flex items-center gap-1 font-semibold" data-column={c.id} data-reorder-item={c.id}>
            <span className={grabClass("lg")} title={bar && bar.count > 1 ? "Drag the name to move the column" : undefined} data-column-title={c.id} {...bar?.dragProps}>
              {c.label}
            </span>
            <MoveButtons bar={bar} name={`${c.label} column`} from="lg" attr="data-column-move" small />
          </span>
        );
      })}
      {reorder.marker}
    </div>
  );
}

const BTN = "rounded border border-line bg-white px-3 py-1 text-sm hover:bg-stone-100 disabled:opacity-50 disabled:hover:bg-white";

/** Previous page, Next page, and (at the top) a page number box. Round 61 answer 3 (Q-A l263). */
function PageNav({ where, cur, pages, nameOf, onMove }: { where: "top" | "bottom"; cur: number; pages: number; nameOf: (n: number) => string; onMove: (n: number) => void }) {
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  function submit() {
    const n = parsePageNumber(value, pages);
    if (n === null) {
      setNote(`No such page. This book has pages 1 to ${pages}.`);
      return;
    }
    setNote("");
    setValue("");
    onMove(n);
  }
  return (
    <div className="flex flex-wrap items-center gap-2" data-page-nav={where}>
      {/* Unit VW116 (Q-A 3:95.4 row a): the title names the key, as on /read and on the Monitor page view. The keys work in the Page view (useTranslatePageKeys). */}
      <button type="button" className={BTN} disabled={cur <= 1} onClick={() => onMove(cur - 1)} title={PREVIOUS_TITLE} data-page-prev={where}>
        Previous page
      </button>
      <button type="button" className={BTN} disabled={cur >= pages} onClick={() => onMove(cur + 1)} title={NEXT_TITLE} data-page-next={where}>
        Next page
      </button>
      {where === "top" ? (
        <>
          <span className="text-sm" data-page-now>
            Page <span className="font-mono">{nameOf(cur)}</span> of {pages}
          </span>
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <label htmlFor="page-number" className="text-sm text-muted">
              Page number
            </label>
            <input
              id="page-number"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={`1 to ${pages}`}
              inputMode="numeric"
              className="w-24 rounded border border-line bg-white px-1.5 py-0.5 text-sm placeholder:text-muted"
              data-page-input
            />
            <button type="submit" className="rounded border border-line px-2 py-0.5 text-sm" data-page-go>
              Go
            </button>
          </form>
          {note ? (
            <span role="alert" className="text-sm text-red-700" data-page-note>
              {note}
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** The URL of the book screen after a change of view or page. Other query keys stay. The anchor belongs to the scroll view only. */
function writeUrl(view: ViewName, at: string | null) {
  const q = new URLSearchParams(window.location.search);
  q.delete("view");
  q.delete("at");
  const rest = q.toString();
  const query = `?view=${view}${at ? `&at=${at}` : ""}${rest ? `&${rest}` : ""}`;
  window.history.replaceState(null, "", `${window.location.pathname}${query}${view === "scroll" && at ? `#${at}` : ""}`);
}

export default function HtvBook({
  index,
  initial,
  user,
  at,
  initialView,
  atNote,
  pbNote,
}: {
  index: HtvBookIndex;
  initial: HtvBookPage[];
  user: User;
  at: number | null;
  /** The view that the server chose: the URL value, else the account value, else the scroll view. */
  initialView: ViewName;
  /** Plain note when ?at names a page outside the book. */
  atNote: string;
  pbNote: string;
}) {
  const { slug, pages, digits } = index;
  const nameOf = useCallback((n: number) => "p" + String(n).padStart(digits, "0"), [digits]);
  const readOnly = user.role === "reader";

  const [loaded, setLoaded] = useState<Record<number, HtvBookPage>>(() => Object.fromEntries(initial.map((p) => [p.n, p])));
  const [tags, setTags] = useState<Record<number, HtvPageTag>>(() => Object.fromEntries(index.tags.map((t) => [t.n, t])));
  const [inView, setInView] = useState<number>(at ?? 1);
  const [pinned, setPinned] = useState<number | null>(null);
  const [view, setView] = useState<ViewName>(initialView);
  // The page of the page view.
  const [cur, setCur] = useState<number>(at ?? 1);
  // Round 61 answer 4 (Q-A l264): the panels collapse to a bar. The open state and the widths stay in the account.
  const [ui, setUi] = useUiSettings();
  const indexOpen = ui.index?.open !== false;
  const indexWidth = ui.index?.width ?? INDEX_WIDTH.default;
  const tl3Open = ui.tl3?.open !== false;
  // Round 58 answer 5: the width of the panel is a setting of the pane tl3, kept in the account.
  const [panelWidth, setPanelWidth] = useTl3Width();
  const tl3 = usePaneSetting("tl3");
  // Unit VW117 (Q-A 3:95.2 and 3:96.6 rows 4 to 6): the order of the 3 big panels and the order of the page columns. [unit default VW117] Both stay in this browser,
  // as the heights of the panels do (keys vw117:order:translate:panels and vw117:order:translate:columns). The order of the columns reaches every page section through a context.
  const panelOrder = usePanelOrder("translate", "panels", TRANSLATE_PANEL_IDS);
  const columnOrder = usePanelOrder("translate", "columns", COLUMN_IDS);
  // Unit VW139 (Q-A 3:172.3): the panel "image" is drawn in the Page view for translators and admins only. It keeps its place in the saved order while it is not drawn.
  const imageShown = view === "page" && canSeeEnglish({ role: user.role });
  const shownPanels = panelOrder.order.filter((id) => imageShown || id !== "image");
  const panelReorder = useReorder({ ids: shownPanels, onMove: (from, to) => panelOrder.set(moveVisible(panelOrder.order, shownPanels, from, to)), minWidth: 1024 });
  const columnValue = useMemo(() => ({ order: columnOrder.order, set: columnOrder.set }), [columnOrder.order, columnOrder.set]);
  // Unit VW158 (Q-A 3:41.3): the picker lists the visible columns and open panes.
  const paneIds = useMemo(() => {
    const ids = shownColumns(columnOrder.order, readOnly).flatMap((id) => {
      const col = COLUMN_BY_ID.get(id);
      return col ? [col.id] : [];
    });
    if (indexOpen) ids.unshift("list");
    if (tl3Open) ids.push("tl3");
    return ids;
  }, [columnOrder.order, readOnly, indexOpen, tl3Open]);
  const jump = useRef<number | null>(null);
  const [near, setNear] = useState<[number, number] | null>(null);
  const [dirtyPages, setDirtyPages] = useState<number[]>([]);
  const [note, setNote] = useState("");
  // Height of a section that unloaded, so that the page does not jump.
  const [heights, setHeights] = useState<Record<number, number>>({});

  const loadedRef = useRef(loaded);
  useEffect(() => {
    loadedRef.current = loaded;
  }, [loaded]);
  const tagsRef = useRef(tags);
  useEffect(() => {
    tagsRef.current = tags;
  }, [tags]);
  const loading = useRef(new Set<number>());
  const els = useRef(new Map<number, HTMLElement>());
  const dirtySet = useRef(new Set<number>());
  const viewObs = useRef<IntersectionObserver | null>(null);
  const nearObs = useRef<IntersectionObserver | null>(null);
  const nearSet = useRef(new Set<number>());
  // After a jump (Go to page, ?at), the sections above the target load and grow. The target stays at the top for a short time,
  // until the user scrolls, so that the jump does not end on another page.
  const anchor = useRef<{ n: number; until: number } | null>(null);

  // ------------------------------------------------------------ load the rows near the screen
  const fetchPages = useCallback(
    async (nums: number[]): Promise<void> => {
      for (let i = 0; i < nums.length; i += BATCH) {
        const part = nums.slice(i, i + BATCH);
        part.forEach((n) => loading.current.add(n));
        const r = await api<{ pages: HtvBookPage[] }>("GET", `/api/htv/page?ids=${part.map((n) => encodeURIComponent(`${slug}/${nameOf(n)}`)).join(",")}`);
        part.forEach((n) => loading.current.delete(n));
        if (!r.ok) {
          setNote(r.status === 401 ? "Your sign-in ended. Sign in again. Your text stays in the boxes." : (r.data.error ?? "The rows of some pages did not load."));
          continue;
        }
        const got = r.data.pages ?? [];
        setLoaded((l) => {
          const next = { ...l };
          for (const p of got) next[p.n] = p;
          return next;
        });
        setTags((t) => {
          const next = { ...t };
          for (const p of got) {
            if (p.data) next[p.n] = { n: p.n, verdict: p.data.verdict, score: p.data.score, shownRunId: p.data.runId, marked: p.data.markedRunId !== null };
          }
          return next;
        });
      }
    },
    [slug, nameOf],
  );

  const reload = useCallback(
    async (n: number) => {
      setLoaded((l) => {
        const next = { ...l };
        delete next[n];
        return next;
      });
      await fetchPages([n]);
    },
    [fetchPages],
  );

  useEffect(() => {
    if (!near) return;
    const [lo, hi] = near;
    const want = Object.keys(tagsRef.current)
      .map(Number)
      .filter((n) => n >= lo - LOAD_RADIUS && n <= hi + LOAD_RADIUS && !loadedRef.current[n] && !loading.current.has(n))
      .sort((a, b) => a - b);
    if (want.length > 0) void fetchPages(want);
    // Unload clean sections that are far from the screen. A section with unsaved text stays.
    // Right after a jump the screen is on its way to the target, so nothing unloads in that time.
    const jumping = anchor.current !== null && Date.now() < anchor.current.until;
    const far = jumping ? [] : Object.keys(loadedRef.current)
      .map(Number)
      .filter((n) => (n < lo - KEEP_PAGES || n > hi + KEEP_PAGES) && !dirtySet.current.has(n));
    if (far.length > 0) {
      const measured: Record<number, number> = {};
      for (const n of far) {
        const el = els.current.get(n);
        if (el) measured[n] = el.offsetHeight;
      }
      setHeights((h) => ({ ...h, ...measured }));
      setLoaded((l) => {
        const next = { ...l };
        for (const n of far) delete next[n];
        return next;
      });
    }
  }, [near, fetchPages]);

  // ------------------------------------------------------------ observers
  const register = useCallback((n: number, el: HTMLElement | null) => {
    if (el) {
      els.current.set(n, el);
      viewObs.current?.observe(el);
      nearObs.current?.observe(el);
    } else {
      const old = els.current.get(n);
      if (old) {
        viewObs.current?.unobserve(old);
        nearObs.current?.unobserve(old);
        nearSet.current.delete(n);
      }
      els.current.delete(n);
    }
  }, []);

  useEffect(() => {
    // The line at 35 percent of the screen height decides which page is in view (VISION-viewer 15.16.2).
    const view = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setInView(Number((e.target as HTMLElement).dataset.n));
      },
      { rootMargin: "-35% 0px -64% 0px" },
    );
    const nearO = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const n = Number((e.target as HTMLElement).dataset.n);
          if (e.isIntersecting) nearSet.current.add(n);
          else nearSet.current.delete(n);
        }
        if (nearSet.current.size > 0) {
          const all = [...nearSet.current];
          const lo = Math.min(...all);
          const hi = Math.max(...all);
          setNear((p) => (p && p[0] === lo && p[1] === hi ? p : [lo, hi]));
        }
      },
      { rootMargin: NEAR_MARGIN },
    );
    viewObs.current = view;
    nearObs.current = nearO;
    for (const el of els.current.values()) {
      view.observe(el);
      nearO.observe(el);
    }
    return () => {
      view.disconnect();
      nearO.disconnect();
      viewObs.current = null;
      nearObs.current = null;
    };
  }, []);

  // ------------------------------------------------------------ start, jump
  useEffect(() => {
    void api("POST", "/api/htv/refresh", {});
    if (at && initialView === "scroll") {
      anchor.current = { n: at, until: Date.now() + ANCHOR_MS };
      document.getElementById(nameOf(at))?.scrollIntoView();
    }
  }, [at, nameOf, initialView]);

  // After a switch from the page view to the scroll view, the screen jumps to the page that the page view showed.
  useEffect(() => {
    if (view !== "scroll" || jump.current === null) return;
    const n = jump.current;
    jump.current = null;
    anchor.current = { n, until: Date.now() + ANCHOR_MS };
    document.getElementById(nameOf(n))?.scrollIntoView();
  }, [view, nameOf]);

  useEffect(() => {
    const stop = () => {
      anchor.current = null;
    };
    const events = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    for (const e of events) window.addEventListener(e, stop, { passive: true });
    return () => {
      for (const e of events) window.removeEventListener(e, stop);
    };
  }, []);

  useEffect(() => {
    const a = anchor.current;
    if (!a || Date.now() > a.until) return;
    const el = els.current.get(a.n);
    if (el && Math.abs(el.getBoundingClientRect().top) > 4) el.scrollIntoView();
  }, [loaded, heights]);

  // Unit VW113 (Q-A 3:81.2 row 4): the bar height changes the scroll margin of every target. The browser does not scroll again by itself,
  // so the jump repeats once: for a jump that runs now (the anchor), or, at the first measure, for a plain #p045 or #chapter-3 link of the address.
  const barSeen = useRef(false);
  const onBarHeight = useCallback(() => {
    const a = anchor.current;
    if (a && Date.now() <= a.until) {
      els.current.get(a.n)?.scrollIntoView();
      return;
    }
    if (barSeen.current) return;
    barSeen.current = true;
    let id = "";
    try {
      id = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      id = "";
    }
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  const goTo = useCallback(
    (n: number) => {
      const id = nameOf(n);
      anchor.current = { n, until: Date.now() + ANCHOR_MS };
      document.getElementById(id)?.scrollIntoView();
      writeUrl("scroll", id);
      setInView(n);
    },
    [nameOf],
  );

  // Round 61 answer 3 (Q-A l263): "A leave warning shows when unsaved text exists before the screen moves to another page."
  const confirmLeave = useCallback((): boolean => {
    if (dirtySet.current.size === 0) return true;
    const names = [...dirtySet.current].sort((a, b) => a - b).map(nameOf).join(", ");
    return window.confirm(`You have unsaved text on ${names}. Leave without saving?`);
  }, [nameOf]);

  // Page view: Previous page, Next page, the page number box, and the left index move to another page.
  const movePage = useCallback(
    (n: number) => {
      if (n < 1 || n > pages || n === cur) return;
      if (!confirmLeave()) return;
      // The page that the screen leaves loads again when it opens next time: a Save changed its saved data, and the cached copy is old.
      setLoaded((l) => {
        const next = { ...l };
        delete next[cur];
        return next;
      });
      setCur(n);
      setInView(n);
      setNote("");
      writeUrl("page", nameOf(n));
      document.querySelector("[data-book-toolbar]")?.scrollIntoView();
    },
    [pages, cur, confirmLeave, nameOf],
  );

  // Unit VW116 (Q-A 3:95.4 row a): the Left and Right arrow keys do what Previous page and Next page do. Page view only: the Scroll view has no page move.
  useTranslatePageKeys(view === "page", cur, pages, movePage);

  const switchView = useCallback(
    (next: ViewName) => {
      if (next === view || !confirmLeave()) return;
      // A section opens again in the other view. Its cached copy can be old after a Save, so every page loads again.
      setLoaded({});
      if (next === "page") {
        setCur(inView);
        setPinned(null);
        writeUrl("page", nameOf(inView));
      } else {
        jump.current = cur;
        setInView(cur);
        writeUrl("scroll", nameOf(cur));
      }
      setNote("");
      setView(next);
      setUi((u) => ({ ...u, view: next }));
    },
    [view, confirmLeave, inView, cur, nameOf, setUi],
  );

  const togglePin = useCallback((n: number) => setPinned((p) => (p === n ? null : n)), []);

  // ------------------------------------------------------------ unsaved text in any section
  const onDirty = useCallback((n: number, dirty: boolean) => {
    const had = dirtySet.current.has(n);
    if (dirty === had) return;
    if (dirty) dirtySet.current.add(n);
    else dirtySet.current.delete(n);
    setDirtyPages([...dirtySet.current].sort((a, b) => a - b));
  }, []);

  // Round 52 answer 12 (Q-A l83): "Warn on unsaved leave". The browser warns on a reload, a close, and a typed address.
  // A click on a link that leaves this screen asks first (capture phase, before the Next.js link handler). A move inside the screen does not warn.
  useEffect(() => {
    const names = () => [...dirtySet.current].sort((a, b) => a - b).map(nameOf).join(", ");
    const before = (e: BeforeUnloadEvent) => {
      if (dirtySet.current.size > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const click = (e: MouseEvent) => {
      if (dirtySet.current.size === 0 || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname) return;
      if (!window.confirm(`You have unsaved text on ${names()}. Leave without saving?`)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", before);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", before);
      document.removeEventListener("click", click, true);
    };
  }, [nameOf]);

  // ------------------------------------------------------------ render
  const items = useMemo(() => Array.from({ length: pages }, (_, i) => ({ n: i + 1, name: nameOf(i + 1) })), [pages, nameOf]);
  const chapterAt = useMemo(() => {
    const m = new Map<number, string>();
    for (const c of index.chapters) if (c.pageStart >= 1 && c.pageStart <= pages && !m.has(c.pageStart)) m.set(c.pageStart, c.titleEn || c.chapter);
    return m;
  }, [index.chapters, pages]);
  const firstTagged = useMemo(() => index.tags[0]?.n ?? null, [index.tags]);
  const taggedCount = Object.keys(tags).length;

  const pageView = view === "page";
  const shownN = pageView ? cur : inView;
  const panelN = pageView ? cur : (pinned ?? inView);
  const panelTag = tags[panelN];
  const shownItems = pageView ? items.slice(cur - 1, cur) : items;
  const curChapter = pageView ? index.chapters.find((c) => c.pageStart >= 1 && cur >= c.pageStart && cur <= c.pageEnd) : undefined;
  const panelPage = loaded[panelN];
  const names = bookNames(slug, index.titleEn, index.titleJa);
  // Unit VW110 (part 1 and part 4): the title alone (English, else Japanese), "" when the book has no title. The page headings and the panel use it.
  const bookTitle = staffBookName(slug, index.titleEn, index.titleJa).title;

  // Unit VW117 (Q-A 3:96.6 row 4): the 3 big panels in the saved order. Each one is a keyed child, so a move changes the place of its element and keeps its state (the unsaved text stays).
  // The pages panel has no width handle, so its title bar is new. A collapsed panel keeps its place as a bar. The width handle of a panel sits on the side that faces the pages.
  const panelNodes: Record<string, React.ReactNode> = {
    index: (
      <HtvIndex
        key="index"
        items={items}
        tags={tags}
        chapters={index.chapters}
        current={shownN}
        pageCount={pages}
        digits={digits}
        onGo={pageView ? movePage : goTo}
        onPick={pageView ? movePage : null}
        open={indexOpen}
        width={indexWidth}
        onOpen={() => setUi((u) => ({ ...u, index: { ...u.index, open: true } }))}
        onCollapse={() => setUi((u) => ({ ...u, index: { ...u.index, open: false } }))}
        onWidth={(w) => setUi((u) => ({ ...u, index: { ...u.index, width: w } }))}
        reorder={panelReorder.barFor("index")}
        edge={edgeToward(panelOrder.order, "index", "pages") ?? "right"}
      />
    ),
    image: imageShown ? <HtvImagePanel key="image" pageId={`${slug}/${nameOf(cur)}`} n={cur} bar={panelReorder.barFor("image")} edge={edgeToward(panelOrder.order, "image", "pages") ?? "right"} /> : null,
    pages: (
      <div className="min-w-0 lg:flex-1" data-sections key="pages" data-view-now={view} data-reorder-item="pages">
        <PanelTitleBar id="pages" bar={panelReorder.barFor("pages")} title="Pages" name="pages panel" from="lg" />
        <ColumnHeader readOnly={readOnly} onHeight={onBarHeight} />
        {pageView && curChapter ? (
          <p className="mt-2 text-lg font-semibold" data-page-chapter>
            {curChapter.titleEn || curChapter.chapter}
          </p>
        ) : null}
        {shownItems.map((it) => (
          <div key={it.n}>
            {!pageView && chapterAt.has(it.n) ? (
              <h2 id={`chapter-${it.n}`} style={{ scrollMarginTop: barOffsetCss() }} className="mt-6 border-t-2 border-accent pt-2 text-xl font-semibold" data-chapter={it.n}>
                {chapterAt.get(it.n)}
              </h2>
            ) : null}
            <Section
              n={it.n}
              name={it.name}
              slug={slug}
              bookTitle={bookTitle}
              tag={tags[it.n]}
              page={loaded[it.n]}
              user={user}
              pinned={!pageView && pinned === it.n}
              canPin={!pageView}
              minHeight={heights[it.n] ?? (tags[it.n] ? TAGGED_HEIGHT : undefined)}
              register={register}
              onPin={togglePin}
              onDirty={onDirty}
              onReload={reload}
            />
          </div>
        ))}
        {pageView ? (
          <div className="mt-4 border-t border-line pt-3">
            <PageNav where="bottom" cur={cur} pages={pages} nameOf={nameOf} onMove={movePage} />
          </div>
        ) : null}
      </div>
    ),
    tl3: (
      <Fragment key="tl3">
        {tl3Open ? (
          <HtvPanelFrame
            width={panelWidth}
            onWidth={setPanelWidth}
            onCollapse={() => setUi((u) => ({ ...u, tl3: { open: false } }))}
            title="TL_3 information panel"
            style={tl3.style}
            reorder={panelReorder.barFor("tl3")}
            edge={edgeToward(panelOrder.order, "tl3", "pages") ?? "left"}
          >
            <p className="mb-1 flex flex-wrap items-center gap-x-2 text-[0.85em] text-muted" data-panel-page={nameOf(panelN)}>
              <span>
                Page <span className="font-mono">{nameOf(panelN)}</span> {pageView ? "(page shown)" : pinned === panelN ? "(pinned)" : "(page in view)"}
              </span>
              {!pageView && pinned !== null ? (
                <button type="button" onClick={() => setPinned(null)} className="text-accent underline">
                  Follow the page in view
                </button>
              ) : null}
            </p>
            {!panelTag ? (
              <p className="text-muted" data-panel-none>
                No agent run for this page.
              </p>
            ) : panelPage?.data ? (
              <Tl3Panel key={panelN} panel={panelPage.data.panel} slug={slug} bookTitle={bookTitle} />
            ) : (
              <p className="text-muted">Loading the panel…</p>
            )}
          </HtvPanelFrame>
        ) : (
          // The wrapper has no box from lg on, so the bar stays a column of the row. Below lg it holds the bar, so that the sticky bar does not slide over the pages.
          <div className="lg:contents">
            <CollapsedBar id="tl3" name="TL_3 information panel" arrow={edgeToward(panelOrder.order, "tl3", "pages") === "right" ? "▶" : "◀"} onOpen={() => setUi((u) => ({ ...u, tl3: { open: true } }))} />
          </div>
        )}
      </Fragment>
    ),
  };

  return (
    <ColumnOrderContext.Provider value={columnValue}>
    <PaneSettingsRegistration ids={paneIds} />
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          {/* Unit VW109 (Q-A 3:73.2, 3:73.3 row 2): the same names as the list. The English title is the heading, the Japanese title is small gray text below,
              and the file name (the slug) shows on hover only. No title: the heading shows the file name. */}
          <h1 className="text-xl font-semibold tracking-tight" title={names.hover || undefined} lang={names.mainLang || undefined} data-book-name>
            {names.main}
          </h1>
          {names.sub ? (
            <p className="text-sm text-muted" lang="ja" data-book-name-ja>
              {names.sub}
            </p>
          ) : null}
          <p className="mt-1 text-sm text-muted" data-book-facts>
            {pages} pages. {taggedCount} {taggedCount === 1 ? "page has" : "pages have"} an agent translation.
            {firstTagged ? (
              <>
                {" "}
                <a href={`#${nameOf(firstTagged)}`} className="text-accent underline" data-first-tagged>
                  Go to the first page with an agent translation ({nameOf(firstTagged)})
                </a>
                .
              </>
            ) : null}
          </p>
          {readOnly ? <p className="mt-1 text-sm text-muted">This account can read only. It has no own boxes and no comments.</p> : null}
        </div>
        <div className="flex flex-col items-end gap-1">
          {dirtyPages.length > 0 ? (
            <span className="text-sm text-amber-800" data-unsaved>
              Unsaved text on {dirtyPages.map(nameOf).join(", ")}
            </span>
          ) : null}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2" data-book-toolbar>
        <div role="group" aria-label="View of the book" className="flex overflow-hidden rounded border border-line text-sm" data-view-switch data-view-now={view}>
          {(
            [
              ["scroll", "Scroll view"],
              ["page", "Page view"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => switchView(v)}
              data-view={v}
              className={"px-3 py-1 " + (view === v ? "bg-accent font-semibold text-white" : "text-foreground")}
            >
              {label}
            </button>
          ))}
        </div>
        {pageView ? <PageNav where="top" cur={cur} pages={pages} nameOf={nameOf} onMove={movePage} /> : null}
        {/* Unit VW117 (Q-A 3:96.6 row 6): one button for the order of the panels and of the columns and for the sizes of this screen. The two widths that the account keeps
            (book index and TL_3 information panel) go back to their start values too. [unit default VW117] */}
        <ResetLayoutButton
          screen="translate"
          onReset={() => {
            setUi((u) => ({ ...u, index: { ...u.index, width: undefined } }));
            setPanelWidth(TL3_WIDTH.default);
          }}
        />
      </div>
      {atNote ? (
        <p role="alert" className="mt-2 text-sm text-red-700" data-at-note>
          {atNote}
        </p>
      ) : null}
      {pbNote ? <p className="mt-2 text-sm text-red-700">{pbNote}</p> : null}
      {note ? (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {note}
        </p>
      ) : null}

      {/* Unit VW110 (Q-A 3:74.5 part 2, accepted proposal "below phone width the panel goes under the pages, not hidden"): the three columns need about 640 px
          for the two panels (index 192 px, TL_3 panel 416 px) plus the gaps, and the pages column shrank to 0 px at 390 px (the screen was 664 px wide).
          Below the lg width (1024 px) the columns stack: index, pages, panel. From lg on the layout is the old row. */}
      <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-start">
        {/* Unit VW117 (Q-A 3:96.6 row 4): the 3 big panels in the saved order (panelNodes above). The drop marker of the panels is drawn here. */}
        {shownPanels.map((id) => panelNodes[id])}
        {panelReorder.marker}
      </div>
    </div>
    </ColumnOrderContext.Provider>
  );
}
