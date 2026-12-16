"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import BookSearch from "./BookSearch"; // unit VW124 (Q-A 3:117.5)
import SearchMark from "./SearchMark"; // unit VW124 (Q-A 3:117.4 row 3, Q-A 3:117.5 row 4)
import { SEARCH_WORDS } from "@/lib/search-core"; // unit VW124
import { TermPopup, type PickedTerm } from "./HtvMarkedText";
import { CollapsedBar, CollapseButton } from "./HtvPanelFrame";
import { applyTheme, listenTheme } from "@/lib/theme-client";
import ReaderIndex from "./ReaderIndex";
import ReaderComponentList from "./ReaderComponentList";
import ReaderPageView, { type LayoutActions } from "./ReaderPageView";
import ReaderSettingsPanel from "./ReaderSettingsPanel";
import { parsePageNumber } from "@/lib/htv-format";
import { markNavigating } from "@/lib/loading-rule";
import { NEXT_TITLE, PREVIOUS_TITLE, pageKeyDirection } from "@/lib/page-move";
import { COMPONENTS_OPENER, readerCloseAction } from "@/lib/settings-close";
import { clearReadingSettings, closeSettingsPopup, getSettingsPopup, noSettings, setReadingSettings, subscribeSettings, toggleSettingsPopup } from "@/lib/reading-settings-store";
import { LAYOUT_DEFAULTS, LAYOUT_KEYS, type ComponentId, type ReaderSettings, type ThemeName } from "@/lib/htv-settings";
import { pad, readHref, type ReaderView } from "@/lib/reader-links";
import { componentName, componentRows, effectiveSettings, moveGroups, pageHas, pageRows, resolveLayout, toggled, workHas, workKind, type Drawn, type EffectiveSettings } from "@/lib/reader-layout";
import { LINK_VIEW_COOKIE } from "@/lib/view-link";
import { KEEP_ONE, LABEL_SYNOPSIS, LABEL_V1, WAITING, pageLabel, type BookmarkView, type ReaderBookIndex, type ReaderPageData } from "@/lib/reader-types";
import type { Role } from "@/lib/htv-types";
import OfflineSave from "./OfflineSave"; // unit VW131 (Q-A 3:134.3 rows 1 and 2)
import { OfflineNote } from "./OfflineBits"; // unit VW131 (Q-A 3:134.3 row 5)
import { OFFLINE_WORDS, canSaveOffline } from "@/lib/offline-copy"; // unit VW131
import { canSeeEnglish } from "@/lib/image-mode"; // VW177 (Q-A 5:33.2): the saved copy keeps the original only.

/*
 * The book screen and the reading view of the reader pages (unit RC1, round 63). VISION-viewer 15.19.3 to 15.19.7.
 *   no ?at     the book screen: the metadata block, the AI label summary, and every page of the book
 *   ?at=p048   the reading view: page view (one page, default) or scroll view (all pages in one scroll), with the toolbar and the side index
 * A reader who waits for approval sees the metadata block and the line "Your account waits for approval by an admin for full access." and no page list, no text.
 * Settings (view, fonts, size, line height, width, focus, index, and the panel layout) are kept in the account (PUT /api/read/settings).
 * Unit RC4 (round 68 answer 5, round 69 answer 13): an account without reader.panelSeen sees the settings panel once, on the first text screen.
 * Unit VW144 step c (Q-A 3:25.3): Escape and Start reading close the first-visit panel and save the mark.
 * Unit RC5 (round 72): in the page view, an arrow key opens the previous or the next page (constant PAGE_KEYS).
 * Unit RT73b (round 73c answer 4, VISION-viewer 15.26.6): the controls Text and "English text: Agent | Human" are gone. The button Components opens the component list
 * (ReaderComponentList). The page draws one panel for each checked component that has data (ReaderPageView, ReaderPanels). The buttons Image (a book) and
 * Original text (a web article) are quick buttons that check or uncheck one component. This file keeps the layout in the account and passes the actions to the panels.
 */

function ToolSeg<T extends string>({ label, value, options, onPick, disabled = false }: { label: string; value: T; options: { value: T; label: string }[]; onPick: (v: T) => void; disabled?: boolean }) {
  return (
    <div role="group" aria-label={label} className="flex overflow-hidden rounded border border-line text-sm">
      {options.map((o) => (
        <button key={o.value} type="button" disabled={disabled} aria-pressed={value === o.value} data-toolbar={`${label}:${o.value}`} onClick={() => onPick(o.value)} className={"min-h-[44px] px-2.5 py-1 disabled:opacity-50 md:min-h-0 " + (value === o.value ? "bg-accent font-semibold text-white" : "")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Title of the Image button when it is disabled (scroll view). Unit RC3, round 66 answer 5. */
const IMAGE_PAGE_ONLY = "Page image shows in Page view only";

// Unit VW115 (Q-A 3:94.2 row 3): the arrow key constants (PAGE_KEYS, PREVIOUS_TITLE, NEXT_TITLE) and the key rule (ownsArrowKeys, pageKeyDirection) moved from this file
// to lib/page-move.ts (unit RC5, round 72), so that the Monitor page view /page/<book>/<page> uses the same copy. The behavior here is the same.

/** One button in the reader bar that turns a setting on or off. It looks like one option of ToolSeg. Unit RC3 (round 66 answer 1 and 5). */
function ToolToggle({ label, pressed, onToggle, disabled = false, disabledTitle }: { label: string; pressed: boolean; onToggle: () => void; disabled?: boolean; disabledTitle?: string }) {
  return (
    <div role="group" aria-label={label} className="flex overflow-hidden rounded border border-line text-sm" title={disabled ? disabledTitle : undefined}>
      <button type="button" disabled={disabled} aria-pressed={pressed} data-toolbar={`${label}:toggle`} onClick={onToggle} className={"min-h-[44px] px-2.5 py-1 disabled:opacity-50 md:min-h-0 " + (pressed ? "bg-accent font-semibold text-white" : "")}>
        {label}
      </button>
    </div>
  );
}

function emptyPage(slug: string, n: number, digits: number): ReaderPageData {
  return { pageId: `${slug}/p${pad(n, digits)}`, n, name: pageLabel(n), hasText: false, rows: [], terms: {}, extras: [], hasHuman: false, hasAgent: false, humanBy: null, v1: [], label: { agent: "", human: "", v1: LABEL_V1 }, checked: false };
}

const pagesWord = (n: number) => (n === 1 ? "page" : "pages");

/**
 * The lines of the work block (unit RT73a, round 73c answer 2, VISION-viewer 15.26.10):
 *   "AI translation: 6 of 120 pages. Human check: 0 of 6 pages."            a book with Agent text
 *   "AI translation: 0 of 3 pages. Human translation: 3 of 3 pages."        a web article with the kendojidai.com text
 * The line "Human check" shows when the work has an agent page. The line "Human translation" shows when at least one page has a Human version.
 * The v1 placeholder has no line (round 73c answer 2: "`placeholder` DOES NOT COUNT AS ANYTHING").
 */
export function workBlockLine(index: Pick<ReaderBookIndex, "pages" | "agentPages" | "humanPages" | "checkedPages">): string {
  const a = index.agentPages.length;
  const h = index.humanPages.length;
  const checked = index.checkedPages.filter((n) => index.agentPages.includes(n)).length;
  const parts = [`AI translation: ${a} of ${index.pages} ${pagesWord(index.pages)}.`];
  if (a > 0) parts.push(`Human check: ${checked} of ${a} ${pagesWord(a)}.`);
  if (h > 0) parts.push(`Human translation: ${h} of ${index.pages} ${pagesWord(index.pages)}.`);
  return parts.join(" ");
}

async function sendJson(method: string, url: string, body: unknown): Promise<{ ok: boolean; json: Record<string, unknown> }> {
  try {
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: r.ok, json: (await r.json().catch(() => ({}))) as Record<string, unknown> };
  } catch {
    return { ok: false, json: {} };
  }
}

export default function ReaderBook({
  index,
  initialPages,
  user,
  bookmarks: initialBookmarks,
  settings,
  view: initialView,
  at,
  theme: initialTheme,
  note,
  linkVisitor = false,
  offline = false,
}: {
  index: ReaderBookIndex;
  initialPages: ReaderPageData[];
  user: { name: string; email: string; role: Role; approved: boolean };
  bookmarks: BookmarkView[];
  settings: ReaderSettings;
  view: ReaderView;
  at: number | null;
  theme: ThemeName;
  note: string;
  /** Unit VW120 (Q-A 3:106.5 row 4): a visitor of a view-only link. The screen sends no write, and it hides the bookmark controls and the first-visit panel. */
  linkVisitor?: boolean;
  /** Unit VW131 (Q-A 3:134.3 rows 3 and 5): the screen draws a saved copy with no network (components/OfflineReader.tsx). No write goes out, and search and bookmarks say "Not available offline". */
  offline?: boolean;
}) {
  const router = useRouter();
  const path = usePathname() ?? "/";
  const settingsOwner = useId();
  // Unit VW120 (Q-A 3:106.5 row 4: "no bookmarks, no reading progress ... The server refuses every change"): a link visitor sends no write at all.
  // The server would answer 401 anyway (a link visitor has no token). This keeps the browser quiet: no request and no error line. The theme call stays: it sets a cookie only.
  const write = useCallback(
    (method: string, url: string, body: unknown) => (linkVisitor || offline ? Promise.resolve({ ok: false, json: {} as Record<string, unknown> }) : sendJson(method, url, body)),
    [linkVisitor, offline],
  );
  const [s, setS] = useState<EffectiveSettings>(() => effectiveSettings(settings, initialView));
  const [theme, setTheme] = useState<ThemeName>(initialTheme);
  const [loaded, setLoaded] = useState<Record<number, ReaderPageData>>({});
  const [picked, setPicked] = useState<PickedTerm | null>(null);
  const settingsPopup = useSyncExternalStore(subscribeSettings, getSettingsPopup, noSettings);
  const bandOpen = settingsPopup?.path === path;
  const [showList, setShowList] = useState(false);
  const [panelSeen, setPanelSeen] = useState(Boolean(settings.panelSeen));
  const [sheet, setSheet] = useState(false);
  // Unit VW124 (Q-A 3:117.5 row 1): the search panel of the reading view. The toolbar button and the key / open it, the key Escape closes it.
  const [showBookSearch, setShowBookSearch] = useState(false);
  const [bookmarks, setBookmarks] = useState<BookmarkView[]>(initialBookmarks);
  const [currentN, setCurrentN] = useState<number | null>(at);
  const [box, setBox] = useState("");
  const [boxNote, setBoxNote] = useState("");
  const pending = useRef<ReaderSettings>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requested = useRef(new Set<number>());
  // Pages that the scroll view fetches: every page with a reader_pages record or a v1 file (unit RT73a). The v1 file adds to no count.
  const textSet = useMemo(() => new Set(index.dataPages), [index.dataPages]);

  // Follow the server: a new address brings a new view and a new page, and a new render brings the bookmarks of the account.
  // React guide "Adjusting state when a prop changes": store the old props in state and set the state during the render.
  const [seen, setSeen] = useState({ view: initialView, at, bookmarks: initialBookmarks });
  if (seen.view !== initialView || seen.at !== at || seen.bookmarks !== initialBookmarks) {
    setSeen({ view: initialView, at, bookmarks: initialBookmarks });
    setS((x) => ({ ...x, view: initialView }));
    setCurrentN(at);
    setBookmarks(initialBookmarks);
  }
  useEffect(() => {
    return listenTheme(setTheme);
  }, []);

  const pages = useMemo(() => {
    const m: Record<number, ReaderPageData> = { ...loaded };
    for (const p of initialPages) m[p.n] = p;
    return m;
  }, [loaded, initialPages]);

  const save = useCallback((patch: ReaderSettings) => {
    setS((x) => ({ ...x, ...patch }) as EffectiveSettings);
    pending.current = { ...pending.current, ...patch };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const body = pending.current;
      pending.current = {};
      void write("PUT", "/api/read/settings", { reader: body });
    }, 400);
  }, [write]);

  // "Reset layout" (VISION-viewer 15.26.6.2): remove the layout keys and the old keys from the account. The page then uses the first layout.
  function resetLayout() {
    setS((x) => ({ ...x, components: LAYOUT_DEFAULTS.components, widths: {}, pair: LAYOUT_DEFAULTS.pair, terms: LAYOUT_DEFAULTS.terms, shown: undefined }));
    const rest: ReaderSettings = { ...pending.current };
    for (const k of LAYOUT_KEYS) delete rest[k];
    pending.current = {};
    if (timer.current) clearTimeout(timer.current);
    void write("PUT", "/api/read/settings", { ...(Object.keys(rest).length ? { reader: rest } : {}), clear: LAYOUT_KEYS });
  }

  const changeView = useCallback((v: ReaderView) => {
    if (v === s.view) return;
    save({ view: v });
    // Unit VW120 (Q-A 3:106.5 row 4: "The theme and the view are kept only in that browser."): a link visitor has no account, so the view goes into a cookie of the browser.
    if (linkVisitor) document.cookie = `${LINK_VIEW_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`;
    markNavigating();
    router.push(readHref(index.slug, v, at ?? currentN ?? index.textPages[0] ?? 1, index.digits));
  }, [s.view, save, linkVisitor, router, index.slug, at, currentN, index.textPages, index.digits]);

  const changeTextSettings = useCallback((p: ReaderSettings) => {
    const { view, ...rest } = p;
    if (Object.keys(rest).length) save(rest);
    if (view) changeView(view);
  }, [save, changeView]);

  function changeTheme(t: ThemeName) {
    if (t === theme) return;
    setTheme(t);
    applyTheme(t);
    void sendJson("PUT", "/api/theme", { theme: t });
  }

  // First-visit panel (unit RC4): a text screen of an approved account without the mark. The mark is saved with the other settings (400 ms after the last change).
  // Unit VW120: a link visitor has no account to keep the mark, so the panel never shows.
  const firstVisit = at !== null && user.approved && !panelSeen && !linkVisitor;
  const closeFirstVisit = useCallback(() => {
    setPanelSeen(true);
    save({ panelSeen: true });
  }, [save]);

  const closeComponents = useCallback(() => setShowList(false), []);
  useLayoutEffect(() => () => clearReadingSettings(settingsOwner), [settingsOwner]);
  useLayoutEffect(() => {
    // Unit VW144 step c (Q-A 3:25.4): view-only link visitors keep Reading for the open page.
    setReadingSettings({ owner: settingsOwner, path, at, view: initialView, approved: user.approved, firstVisit, s, onChange: changeTextSettings, onOpen: closeComponents });
  }, [settingsOwner, path, at, initialView, user.approved, firstVisit, s, changeTextSettings, closeComponents]);

  // Unit VW144 step c: the band owns its pop-up. The Reader still owns Components and exits focus mode.
  useEffect(() => {
    if (!s.focus && !firstVisit && !showList) return;
    const state = () => ({ firstVisit, bandOpen: getSettingsPopup()?.path === path, showList, focus: s.focus });
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const action = readerCloseAction(state(), { key: e.key });
      if (action === null) return;
      e.preventDefault();
      e.stopPropagation();
      if (action === "firstVisit") closeFirstVisit();
      else if (action === "list") setShowList(false);
      else if (action === "focus") save({ focus: false });
    };
    const outside = (e: PointerEvent) => {
      if (!(e.target instanceof Element)) return;
      const target = e.target.closest("[data-components-list]") ? "listDialog"
        : e.target.closest(COMPONENTS_OPENER) ? "listOpener" : "outside";
      const action = readerCloseAction(state(), { target });
      if (action === "list") setShowList(false);
    };
    const watchOutside = showList && !firstVisit;
    window.addEventListener("keydown", key, true);
    if (watchOutside) document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", key, true);
      if (watchOutside) document.removeEventListener("pointerdown", outside);
    };
  }, [s.focus, firstVisit, showList, path, closeFirstVisit, save]);

  // Arrow keys in the page view (unit RC5): the same address as the links Previous and Next, so the same place save runs (the effect below).
  // The keys do nothing while the settings panel, the first-visit panel, or the term pop-up is open. Scroll view keeps the arrow keys of the browser.
  useEffect(() => {
    if (at === null || !user.approved || s.view !== "page") return;
    if (bandOpen || showList || firstVisit || picked) return;
    const key = (e: KeyboardEvent) => {
      const direction = pageKeyDirection(e);
      if (!direction) return;
      const to = direction === "previous" ? at - 1 : at + 1;
      if (to < 1 || to > index.pages) return;
      e.preventDefault();
      markNavigating();
      router.push(readHref(index.slug, "page", to, index.digits));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [at, user.approved, s.view, bandOpen, showList, firstVisit, picked, index.pages, index.slug, index.digits, router]);

  // Page view: save the place at each page.
  useEffect(() => {
    if (at === null || !user.approved || s.view !== "page") return;
    void write("PUT", "/api/read/progress", { pageId: `${index.slug}/p${pad(at, index.digits)}` });
  }, [at, index.slug, index.digits, user.approved, s.view, write]);

  // Scroll view: load the text of the pages near the screen, follow the page in view, and save the place.
  const fetchPages = useCallback(
    async (nums: number[]) => {
      const need = nums.filter((n) => textSet.has(n) && !requested.current.has(n));
      for (const n of need) requested.current.add(n);
      for (let i = 0; i < need.length; i += 5) {
        const chunk = need.slice(i, i + 5);
        const ids = chunk.map((n) => `${index.slug}/p${pad(n, index.digits)}`).join(",");
        try {
          const r = await fetch(`/api/read/page?ids=${encodeURIComponent(ids)}`);
          if (!r.ok) {
            for (const n of chunk) requested.current.delete(n);
            continue;
          }
          const j = (await r.json()) as { pages: ReaderPageData[] };
          setLoaded((x) => {
            const m = { ...x };
            for (const p of j.pages) m[p.n] = p;
            return m;
          });
        } catch {
          for (const n of chunk) requested.current.delete(n);
        }
      }
    },
    [index.slug, index.digits, textSet],
  );

  const scrolling = at !== null && s.view === "scroll" && user.approved;
  useEffect(() => {
    if (!scrolling) return;
    const lazy = new IntersectionObserver(
      (entries) => {
        const nums = entries.filter((e) => e.isIntersecting).map((e) => Number((e.target as HTMLElement).dataset.lazy));
        if (nums.length) void fetchPages(nums);
      },
      { rootMargin: "900px 0px" },
    );
    document.querySelectorAll("[data-lazy]").forEach((el) => lazy.observe(el));
    return () => lazy.disconnect();
  }, [scrolling, fetchPages, pages]);

  useEffect(() => {
    if (!scrolling) return;
    document.getElementById(`p${pad(at ?? 1, index.digits)}`)?.scrollIntoView({ block: "start" });
    let save1: ReturnType<typeof setTimeout> | null = null;
    const watch = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (!hit) return;
        const n = Number((hit.target as HTMLElement).dataset.pageN);
        if (!n) return;
        setCurrentN(n);
        if (save1) clearTimeout(save1);
        save1 = setTimeout(() => {
          window.history.replaceState(null, "", readHref(index.slug, "scroll", n, index.digits));
          void write("PUT", "/api/read/progress", { pageId: `${index.slug}/p${pad(n, index.digits)}` });
        }, 1200);
      },
      { rootMargin: "-35% 0px -60% 0px" },
    );
    document.querySelectorAll("[data-page-n]").forEach((el) => watch.observe(el));
    return () => {
      watch.disconnect();
      if (save1) clearTimeout(save1);
    };
    // The scroll to the page runs for a new address and again when the server brings the pages of the new window (they change the height above the page).
    // A lazy load of a far page (state loaded) is not in the list, so it does not scroll again.
  }, [scrolling, at, index.slug, index.digits, initialPages, write]);

  const here = currentN ?? at;
  const hereId = here ? `${index.slug}/p${pad(here, index.digits)}` : "";
  const marked = bookmarks.find((b) => b.pageId === hereId);
  async function toggleBookmark() {
    if (!hereId) return;
    // Unit VW131 (Q-A 3:134.3 row 5): bookmarks need the network.
    if (offline) {
      setBoxNote(OFFLINE_WORDS.notAvailableOf("Bookmarks"));
      return;
    }
    if (marked) {
      const r = await write("DELETE", "/api/read/bookmarks", { id: marked.id });
      if (r.ok) setBookmarks((b) => b.filter((x) => x.id !== marked.id));
    } else {
      const r = await write("POST", "/api/read/bookmarks", { pageId: hereId, note: "" });
      const bm = r.json.bookmark as BookmarkView | undefined;
      if (r.ok && bm) setBookmarks((b) => [...b, bm].sort((x, y) => x.n - y.n));
    }
  }
  async function dropBookmark(id: string) {
    const r = await write("DELETE", "/api/read/bookmarks", { id });
    if (r.ok) setBookmarks((b) => b.filter((x) => x.id !== id));
  }

  function goBox(e: React.FormEvent) {
    e.preventDefault();
    const n = parsePageNumber(box, index.pages);
    if (n === null) {
      setBoxNote(`No such page. This book has pages 1 to ${index.pages}.`);
      return;
    }
    setBoxNote("");
    setBox("");
    markNavigating();
    router.push(readHref(index.slug, s.view, n, index.digits));
  }

  // ---------------------------------------------------------------- layout (VISION-viewer 15.26.6)
  const kind = workKind(index.images);
  const images = index.images && index.panelFlags?.image !== false;
  // The Page image draws in the page view only, not in the scroll view and not in focus mode (unit RC2, round 65).
  const imageOk = s.view === "page" && !s.focus;
  // The page on the screen: the list of components and the quick buttons follow it. While the scroll view has not loaded it, nothing is grey.
  const curData: ReaderPageData | null = here === null ? null : (pages[here] ?? (textSet.has(here) ? null : emptyPage(index.slug, here, index.digits)));
  const curRows = curData ? pageRows(curData) : null;
  const curHas = curRows ? pageHas(curRows, images) : null;
  const jaName = componentName("ja", curRows?.jaFromRun);
  const curDrawn: Drawn | null = curHas ? resolveLayout(curHas, s.components, s.shown?.[kind], kind, imageOk) : null;
  // The checked list: the saved list of the kind, else the panels that the first layout draws (the change starts from the layout on the screen, R2).
  const checkedNow: ComponentId[] = s.shown?.[kind] ?? curDrawn?.ids ?? [];
  const keepOne = (id: ComponentId) => curDrawn !== null && curDrawn.ids.length === 1 && curDrawn.ids[0] === id && checkedNow.includes(id);
  const toggleComponent = (id: ComponentId) => save({ shown: { ...s.shown, [kind]: toggled(checkedNow, id, s.components) } });
  const actions: LayoutActions = {
    move: (groups, from, to) => save({ components: moveGroups(s.components, groups, from, to) }),
    hide: (g, drawnIds) => (g.pair ? save({ pair: false }) : save({ shown: { ...s.shown, [kind]: (s.shown?.[kind] ?? drawnIds).filter((x) => x !== g.ids[0]) } })),
    width: (id, w) => save({ widths: { ...s.widths, [id]: w } }),
    // Unit VW115: the account keeps the whole object `widths`, so the object without the key sets the old width of that panel again.
    // The server drops an empty object, so the last width goes away with the clear list of the route (as "Reset layout" does).
    widthReset: (id) => {
      if (s.widths[id] === undefined) return;
      const rest = Object.fromEntries(Object.entries(s.widths).filter(([k]) => k !== id)) as typeof s.widths;
      if (Object.keys(rest).length > 0) {
        save({ widths: rest });
        return;
      }
      setS((x) => ({ ...x, widths: {} }));
      const others: ReaderSettings = { ...pending.current };
      delete others.widths;
      pending.current = {};
      if (timer.current) clearTimeout(timer.current);
      void write("PUT", "/api/read/settings", { ...(Object.keys(others).length ? { reader: others } : {}), clear: ["widths"] });
    },
  };
  const listModel = componentRows(index, s, curHas, curDrawn ?? { ids: [], missing: [], others: [], first: true }, curData?.humanBy ?? null, imageOk, kind, curRows?.jaFromRun);
  const componentList = (embedded: boolean) => (
    <ReaderComponentList model={listModel} embedded={embedded} onToggle={toggleComponent} onPair={() => save({ pair: !s.pair })} onTerms={() => save({ terms: !s.terms })} onReset={resetLayout} onClose={() => setShowList(false)} />
  );
  const onPick = useCallback((p: PickedTerm) => setPicked(p), []);
  const entryOf = (id: string) => {
    for (const p of Object.values(pages)) if (p.terms[id]) return p.terms[id];
    return undefined;
  };

  // ---------------------------------------------------------------- metadata block (book screen and waiting screen)
  const meta = (
    <section className="mb-5" data-book-meta>
      <h1 className="text-2xl font-semibold" data-book-title>
        {index.titleEn || index.titleJa || `Web article ${index.slug}`}
      </h1>
      {index.titleJa && index.titleEn ? (
        <p lang="ja" className="font-ja text-lg text-muted" data-book-title-ja>
          {index.titleJa}
        </p>
      ) : null}
      <p className="mt-1 text-sm text-muted">
        {[index.author, index.publisher, index.year, index.isbn ? `ISBN ${index.isbn}` : "", index.pages ? `${index.pages} ${pagesWord(index.pages)}` : ""].filter(Boolean).join(" · ")}
      </p>
      {index.synopsis ? (
        <p className="mt-2 max-w-3xl text-sm" data-synopsis>
          {index.synopsis} <span className="ml-1 rounded bg-stone-200 px-1.5 py-0.5 text-[11px] font-medium text-stone-700">{LABEL_SYNOPSIS}</span>
        </p>
      ) : null}
      {user.approved ? (
        <p className="mt-2 text-sm" data-ai-summary>
          {workBlockLine(index)}
        </p>
      ) : null}
    </section>
  );

  if (!user.approved) {
    return (
      <div data-reader-waiting>
        {meta}
        <p role="status" className="rounded border border-line bg-white p-3 text-sm" data-waiting>
          {WAITING}
        </p>
      </div>
    );
  }

  // ---------------------------------------------------------------- book screen
  if (at === null) {
    const start = index.resumeAt ?? index.textPages[0] ?? null;
    return (
      <div data-book-screen>
        {note ? <p className="mb-2 text-sm text-red-700">{note}</p> : null}
        {meta}
        {/* Unit VW124 (Q-A 3:117.5 row 1): the search box of the book screen. It searches all opened pages of this book. */}
        {/* Unit VW131 (Q-A 3:134.3 rows 1 and 2): the control "Read offline", for an approved account that is not a visitor of a view-only link. */}
        {!offline && canSaveOffline({ approved: user.approved, linkVisitor }) ? <OfflineSave slug={index.slug} /> : null}
        {offline ? <OfflineNote what="Search" /> : <BookSearch slug={index.slug} view={s.view} mode="screen" />}
        <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
          {start ? (
            <Link href={readHref(index.slug, s.view, start, index.digits)} className="min-h-[44px] rounded bg-accent px-4 py-2 font-semibold text-white md:min-h-0 md:py-1.5" data-continue>
              {index.resumeAt ? `Continue at ${pageLabel(index.resumeAt)}` : `Start reading at ${pageLabel(start)}`}
            </Link>
          ) : null}
          <span className="text-muted">Default view: {s.view === "page" ? "Page view" : "Scroll view"}</span>
        </div>
        {offline ? <OfflineNote what="Bookmarks" /> : null}
        {bookmarks.length > 0 ? (
          <section className="mb-4" data-bookmarks>
            <h2 className="text-sm font-semibold">Bookmarks</h2>
            <ul className="mt-1 flex flex-wrap gap-2 text-sm">
              {bookmarks.map((b) => (
                <li key={b.id}>
                  <Link href={readHref(index.slug, s.view, b.n, index.digits)} className="text-accent underline">
                    {pageLabel(b.n)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section aria-label="Pages of the book" className="max-w-3xl">
          <h2 className="section-band mb-1 text-lg font-semibold">Pages</h2>
          <ReaderIndex slug={index.slug} pages={index.pages} digits={index.digits} textPages={index.textPages} agentPages={index.agentPages} humanPages={index.humanPages} checkedPages={index.checkedPages} chapters={index.chapters} current={null} view={s.view} dense={false} />
        </section>
      </div>
    );
  }

  // ---------------------------------------------------------------- reading view
  const nums = s.view === "page" ? [at] : Array.from({ length: index.pages }, (_, i) => i + 1);
  const band = s.view === "scroll" || s.focus;
  const view = (data: ReaderPageData, key: number) => <ReaderPageView key={key} data={data} s={s} kind={kind} images={images} work={workHas(index)} imageOk={imageOk} band={band} onPick={onPick} focus={s.focus} actions={actions} withEnglish={canSeeEnglish({ role: user.role, linkVisitor, offline })} />;
  const content = (
    <div className="space-y-10" data-reading data-view={s.view}>
      {nums.map((n) => {
        const data = pages[n];
        if (data) return view(data, n);
        if (textSet.has(n)) {
          return (
            <section key={n} id={`p${pad(n, index.digits)}`} data-lazy={n} data-page-n={n} data-section={`${index.slug}/p${pad(n, index.digits)}`} className="mx-auto min-h-[12rem] w-full max-w-[72ch] scroll-mt-28">
              <h2 className="mb-2 border-b border-line pb-1 text-base font-semibold">{pageLabel(n)}</h2>
              <p className="text-sm text-muted">Loading…</p>
            </section>
          );
        }
        return view(emptyPage(index.slug, n, index.digits), n);
      })}
    </div>
  );
  const popup = picked ? <TermPopup picked={picked} entry={entryOf(picked.mark.entryId)} onClose={() => setPicked(null)} hideCheck /> : null;

  const settingsPanel = firstVisit ? (
    <ReaderSettingsPanel
      s={s}
      theme={theme}
      onChange={changeTextSettings}
      onTheme={changeTheme}
      onClose={closeFirstVisit}
      images={images}
      jaName={jaName}
      componentList={componentList(true)}
    />
  ) : null;

  if (s.focus) {
    return (
      <div className="fixed inset-0 z-40 overflow-auto bg-background px-4 py-8" data-focus-mode>
        <Suspense fallback={null}>
          <SearchMark at={at} view={s.view} />
        </Suspense>
        {content}
        {popup}
        {settingsPanel}
        <button type="button" onClick={() => save({ focus: false })} data-focus-leave className="fixed bottom-4 right-4 z-50 min-h-[44px] rounded border border-line bg-white px-3 text-sm shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          Leave focus mode (Esc)
        </button>
      </div>
    );
  }

  const prev = s.view === "page" && at > 1 ? readHref(index.slug, "page", at - 1, index.digits) : null;
  const next = s.view === "page" && at < index.pages ? readHref(index.slug, "page", at + 1, index.digits) : null;
  // Unit VW120 (Q-A 3:106.5 row 4: "no bookmarks"): a link visitor sees no bookmark list and no bookmark button.
  const bookmarkList = linkVisitor ? null : (
    <section className="mt-3 border-t border-line pt-2" data-bookmarks>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Bookmarks</h3>
      {offline ? <p className="text-xs">{OFFLINE_WORDS.notAvailableOf("Bookmarks")}</p> : bookmarks.length === 0 ? <p className="text-xs text-muted">None yet.</p> : null}
      <ul>
        {bookmarks.map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-2 text-sm" data-bookmark={b.pageId}>
            <Link href={readHref(index.slug, s.view, b.n, index.digits)} onClick={() => setSheet(false)} className="min-h-[44px] flex-1 py-2 text-accent underline md:min-h-0 md:py-0.5">
              {pageLabel(b.n)}
            </Link>
            <button type="button" aria-label={`Remove the bookmark of ${pageLabel(b.n)}`} onClick={() => void dropBookmark(b.id)} className="min-h-[44px] px-2 md:min-h-0">
              ×
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
  const sideIndex = (dense: boolean, onNavigate?: () => void) => (
    <>
      <ReaderIndex slug={index.slug} pages={index.pages} digits={index.digits} textPages={index.textPages} agentPages={index.agentPages} humanPages={index.humanPages} checkedPages={index.checkedPages} chapters={index.chapters} current={here} view={s.view} dense={dense} onNavigate={onNavigate} />
      {bookmarkList}
    </>
  );

  return (
    <div data-reading-screen className="pb-20 md:pb-0">
      {note ? <p className="mb-2 text-sm text-red-700">{note}</p> : null}
      <div className="flex gap-4">
        <div className="hidden md:block">
          {s.index ? (
            <nav aria-label="Pages of the book" data-index className="sticky top-3 flex max-h-[calc(100vh-1.5rem)] w-56 shrink-0 flex-col rounded border border-line bg-white/60">
              <div className="flex items-center justify-between gap-2 border-b border-line/60 px-2 py-1.5 text-sm">
                <span className="font-semibold">Pages</span>
                <CollapseButton id="reader-index" name="page index" arrow="◀" onCollapse={() => save({ index: false })} />
              </div>
              <div className="min-h-0 flex-1 overflow-auto p-2">{sideIndex(true)}</div>
            </nav>
          ) : (
            <CollapsedBar id="reader-index" name="Pages" arrow="▶" onOpen={() => save({ index: true })} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="sticky top-0 z-30 -mx-1 mb-4 flex flex-wrap items-center gap-2 border-b border-line bg-background px-1 py-2" data-toolbar-top>
            <h1 className="mr-2 max-w-[16rem] truncate text-sm font-semibold" title={index.titleEn || index.titleJa}>
              {index.titleEn || index.titleJa}
            </h1>
            <div className="flex items-center gap-2" data-view-tools>
              <ToolSeg label="View" value={s.view} options={[{ value: "page", label: "Page view" }, { value: "scroll", label: "Scroll view" }]} onPick={changeView} />
              {images ? (
                <ToolToggle label="Image" pressed={checkedNow.includes("image")} onToggle={() => toggleComponent("image")} disabled={!imageOk || keepOne("image")} disabledTitle={imageOk ? KEEP_ONE : IMAGE_PAGE_ONLY} />
              ) : (
                <ToolToggle label={jaName} pressed={checkedNow.includes("ja")} onToggle={() => toggleComponent("ja")} disabled={keepOne("ja")} disabledTitle={KEEP_ONE} />
              )}
              <button
                type="button"
                onClick={() => {
                  closeSettingsPopup();
                  setShowList((v) => !v);
                }}
                aria-expanded={showList}
                aria-haspopup="dialog"
                data-components-open
                className="min-h-[44px] rounded border border-line px-2.5 py-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:min-h-0"
              >
                Components
              </button>
            </div>
            {/* Unit VW149 (Q-A 3:19.1 RV2 and RV3): hide repeated phone controls and name the book search. */}
            <span className="ml-auto flex flex-wrap items-center gap-2">
              {s.view === "page" ? (
                <>
                  {prev ? (
                    <Link href={prev} data-page-prev title={PREVIOUS_TITLE} className="rounded border border-line px-2 py-1 text-sm max-md:hidden">
                      ‹ Previous
                    </Link>
                  ) : null}
                  <form onSubmit={goBox} className="flex items-center gap-1 max-md:hidden">
                    <input value={box} onChange={(e) => setBox(e.target.value)} placeholder={`${at} of ${index.pages}`} aria-label="Page number" inputMode="numeric" data-page-box className="w-24 rounded border border-line bg-white px-1.5 py-1 text-sm placeholder:text-muted" />
                  </form>
                  {next ? (
                    <Link href={next} data-page-next title={NEXT_TITLE} className="rounded border border-line px-2 py-1 text-sm max-md:hidden">
                      Next ›
                    </Link>
                  ) : null}
                </>
              ) : null}
              <button type="button" onClick={() => setShowBookSearch((v) => !v)} aria-expanded={showBookSearch} data-book-search-open title="Search in this book (press /)" className="min-h-[44px] rounded border border-line px-2 py-1 text-sm md:min-h-0">
                {SEARCH_WORDS.bookOpen}
              </button>
              {linkVisitor ? null : (
                <button type="button" onClick={() => void toggleBookmark()} aria-pressed={Boolean(marked)} data-bookmark-toggle className="rounded border border-line px-2 py-1 text-sm max-md:hidden">
                  {marked ? "Remove bookmark" : "Bookmark"}
                </button>
              )}
              <button type="button" onClick={() => save({ focus: true })} data-focus-enter className="min-h-[44px] rounded border border-line px-2 py-1 text-sm md:min-h-0">
                Focus
              </button>
            </span>
          </div>
          {boxNote ? <p role="alert" className="mb-2 text-xs text-red-700">{boxNote}</p> : null}
          {offline && showBookSearch ? <OfflineNote what="Search" /> : null}
          {offline ? null : <BookSearch
            slug={index.slug}
            view={s.view}
            mode="reading"
            open={showBookSearch}
            blocked={bandOpen || showList || firstVisit || picked !== null || sheet}
            onOpen={() => setShowBookSearch(true)}
            onClose={() => setShowBookSearch(false)}
          />}
          <Suspense fallback={null}>
            <SearchMark at={at} view={s.view} />
          </Suspense>
          {content}
          {s.view === "page" ? (
            <p className="mx-auto mt-8 flex max-w-[72ch] justify-between text-sm">
              {prev ? <Link href={prev} title={PREVIOUS_TITLE} className="text-accent underline">‹ Previous page</Link> : <span />}
              {next ? <Link href={next} title={NEXT_TITLE} className="text-accent underline">Next page ›</Link> : <span />}
            </p>
          ) : null}
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-1 border-t border-line bg-background px-2 py-1 md:hidden" data-bottom-bar>
        <button type="button" onClick={() => setSheet(true)} data-sheet-open className="min-h-[44px] rounded border border-line px-3 text-sm">
          Pages
        </button>
        {s.view === "page" ? (
          <>
            {prev ? <Link href={prev} aria-label="Previous page" className="flex min-h-[44px] items-center rounded border border-line px-3 text-sm">‹</Link> : <span className="w-10" />}
            <span className="text-sm" data-bottom-page>{pageLabel(at)}</span>
            {next ? <Link href={next} aria-label="Next page" className="flex min-h-[44px] items-center rounded border border-line px-3 text-sm">›</Link> : <span className="w-10" />}
          </>
        ) : (
          <span className="text-sm" data-bottom-page>{here ? pageLabel(here) : ""}</span>
        )}
        {linkVisitor ? null : (
          <button type="button" onClick={() => void toggleBookmark()} aria-pressed={Boolean(marked)} className="min-h-[44px] rounded border border-line px-3 text-sm">
            {marked ? "Marked" : "Mark"}
          </button>
        )}
        <button type="button" onClick={(e) => toggleSettingsPopup(path, "phone", e.currentTarget)} data-phone-settings-open aria-haspopup="dialog" aria-expanded={bandOpen && settingsPopup.source === "phone"} disabled={firstVisit} className="min-h-[44px] rounded border border-line px-3 text-sm">
          Aa
        </button>
      </div>
      {sheet ? (
        <div className="fixed inset-0 z-50 overflow-auto bg-background p-4 md:hidden" role="dialog" aria-label="Pages of the book" data-sheet>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-base font-semibold">Pages</h2>
            <button type="button" onClick={() => setSheet(false)} className="min-h-[44px] rounded border border-line px-3 text-sm">
              Close
            </button>
          </div>
          {sideIndex(true, () => setSheet(false))}
        </div>
      ) : null}
      {settingsPanel}
      {showList && !firstVisit ? componentList(false) : null}
      {popup}
    </div>
  );
}
