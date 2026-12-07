import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, htmlText, installAppHooks } from "./vw-test-kit.mjs";

const file = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
installAppHooks(fileURLToPath(new URL("../", import.meta.url)), "/read");
const { default: ReaderList } = await import("../components/ReaderList.tsx");
const { buildFolds, lazyMonths, withTocRows } = await import("../lib/reader-folds.ts");
const { check, done } = checker();

const book = {
  slug: "paper-compass", kind: "book", titleEn: "The Paper Compass", titleJa: "紙の羅針盤",
  author: "Ada Rivers", publisher: "Made Press", year: "2001", pages: 30, translated: [3, 4],
  known: true, resumeAt: null, synopsis: "", partOf: "", isbn: "", webDate: "",
  staff: { opens: true, showFile: false, monitor: null },
};
const plain = { ...book, slug: "paper-clock", titleEn: "The Paper Clock", titleJa: "", translated: [] };
const series = { ...book, slug: "paper-garden-1", titleEn: "The Paper Garden", titleJa: "紙の庭", partTitleEn: "Part One", partTitleJa: "第一部" };
const seriesTwo = { ...series, slug: "paper-garden-2", partTitleEn: "Part Two", partTitleJa: "第二部" };
const dash = buildFolds([book, plain, series, seriesTwo], [], undefined, new Map([
  [book.slug, { chapters: 3, rows: 5 }], [series.slug, { chapters: 1, rows: 2 }],
]));
const counts = { works: 1, pages: 12, translated: 1 };
const fold = (id, level, title, note, children = []) => ({ type: "fold", id, title, titleJa: "", level, counts, note, head: null, children });
const month = fold("kj-2001-01", 3, "January 2001", "1 article");
dash.folds.push(fold("kj", 1, "Kendo Jidai", "", [fold("kj-2001", 2, "2001", "1 month", [month])]));

const id = `toc-${book.slug}`;
const seriesId = `toc-${series.slug}`;
const row = { type: "toc", book: book.slug, order: 1, level: 1, title: "The Folded Map", titleJa: "", titleIsJa: false, pageRef: "3", pageNo: 3, digits: 3, agent: { translated: 2, pages: 10 } };
const draw = (to, openId = "") => {
  const folds = lazyMonths(withTocRows(dash.folds, openId, [row]), openId);
  return renderToStaticMarkup(h("main", null, h(ReaderList, { to, dash: { ...dash, folds }, approved: true, openId })));
};
function summary(html, foldId) {
  const rest = html.slice(html.indexOf(`data-fold="${foldId}"`));
  const result = /<summary([^>]*)>([\s\S]*?)<\/summary>/.exec(rest);
  assert.ok(result, foldId);
  return { className: result[1], html: result[2], visibleWhenOpen: htmlText(result[2].replace(/<span\b[^>]*\bdata-fold-facts\b[^>]*>[^<]*<\/span>/g, "")).trim() };
}
function detail(html, foldId) {
  const match = [...html.matchAll(/<details\b[^>]*>/g)].find(([tag]) => tag.includes(`data-fold="${foldId}"`));
  assert.ok(match, foldId);
  return match[0];
}
function card(html, slug) {
  const start = html.indexOf(`data-book="${slug}"`);
  assert.notEqual(start, -1, slug);
  return html.slice(start, html.indexOf("</li>", start));
}

for (const to of ["read", "translate"]) {
  const closed = draw(to);
  const opened = draw(to, id);
  const progress = to === "read" ? "English: 2 of 30 pages translated" : "Agent translation: 2 of 30 pages";
  await check(`${to}: only ToC book details have the marker`, () => {
    assert.match(detail(closed, id), /data-fold-book="true"/);
    assert.match(detail(closed, seriesId), /data-fold-level="3"[^>]*data-fold-book="true"/);
    for (const foldId of ["books", "books-series-1", "kj", "kj-2001", month.id]) {
      assert.doesNotMatch(detail(closed, foldId), /data-fold-book/);
    }
  });
  await check(`${to}: closed book keeps its full summary and fallback link`, () => {
    assert.doesNotMatch(detail(closed, id), /\bopen=/);
    assert.doesNotMatch(closed, /data-toc-row=/);
    const heading = summary(closed, id);
    assert.match(heading.html, /class="text-sm text-muted" data-fold-author="true">· Ada Rivers/);
    for (const text of [book.titleEn, book.author, book.titleJa, "3 chapters", progress]) assert.ok(htmlText(heading.html).includes(text), text);
    assert.ok(closed.includes(`/${to}?open=${id}#${id}`));
  });
  await check(`${to}: the open summary keeps only title and author`, () => {
    assert.equal(summary(opened, id).visibleWhenOpen, "The Paper Compass · Ada Rivers");
  });
  await check(`${to}: the page address opens the fold and sends chapter rows`, () => {
    const page = file(`app/${to}/page.tsx`);
    assert.match(page, /const openRaw = first\(q\.open\)/);
    assert.match(page, /folds = withTocRows\(folds, openRaw,/);
    assert.match(page, /openId = openRaw/);
    assert.match(page, /<ReaderList [^>]*openId=\{openId\}/);
    if (to === "translate") assert.match(page, /<ReaderList [^>]*to="translate"/);
    assert.match(detail(opened, id), /\bopen=""/);
    assert.ok(opened.includes(`data-toc-row="${book.slug}/1"`));
    const href = to === "read" ? `/read/${book.slug}?view=page&amp;at=p003` : `/translate/${book.slug}?at=p003#p003`;
    assert.ok(opened.includes(`data-toc-link="true" href="${href}"`));
  });
  await check(`${to}: the card keeps all facts and adds the chapter count`, () => {
    const text = htmlText(card(opened, book.slug));
    for (const fact of [book.titleEn, book.titleJa, book.author, "2001 · 30 pages · 3 chapters", progress]) assert.ok(text.includes(fact), fact);
    assert.doesNotMatch(htmlText(card(opened, plain.slug)), /chapters?/);
  });
  await check(`${to}: the series card keeps its distinct part title and singular count`, () => {
    const seriesOpen = draw(to, seriesId);
    assert.match(summary(seriesOpen, seriesId).visibleWhenOpen, /^Part One · Ada Rivers$/);
    const text = htmlText(card(seriesOpen, series.slug));
    for (const title of [series.titleJa, series.partTitleJa]) assert.ok(text.includes(title), title);
    assert.match(text, /\b1 chapter\b/);
    assert.doesNotMatch(text, /\b1 chapters\b/);
  });
  await check(`${to}: an open month still has its summary facts`, () => {
    const openMonth = draw(to, month.id);
    assert.match(detail(openMonth, month.id), /\bopen=""/);
    assert.doesNotMatch(detail(openMonth, month.id), /data-fold-book/);
    assert.match(htmlText(summary(openMonth, month.id).html), /January 2001.*1 article/);
  });
  await check(`${to}: the 390 px summary can wrap and keeps a 44 px target`, () => {
    const rule = summary(opened, id).className;
    assert.match(rule, /\bflex-wrap\b/);
    assert.ok(rule.includes("min-h-[44px]"));
    assert.doesNotMatch(rule, /(?:^|[\s"])\S*(?:w-\d|w-\[|whitespace-nowrap)/);
  });
}

const css = file("app/globals.css");
const scope = ":where(main) details[open][data-fold-book]";
function declarations(selector, text = css) {
  const start = text.indexOf(`${selector} {`);
  assert.notEqual(start, -1, selector);
  return text.slice(text.indexOf("{", start) + 1, text.indexOf("}", start));
}
await check("CSS: the open details supplies the deep surface and foreground", () => {
  const decl = declarations(scope);
  assert.match(decl, /background-color:\s*var\(--open-deep\)\s*;/);
  assert.match(decl, /color:\s*var\(--foreground\)\s*;/);
});
await check("CSS: the book summary and card show the same surface", () => {
  const decl = declarations(`${scope} > summary,\n${scope} > [data-fold-body] > ul > [data-book]`);
  assert.match(decl, /background-color:\s*transparent\s*;/);
});
await check("CSS: only the open book summary hides its fact spans", () => {
  assert.match(declarations(`${scope} > summary > [data-fold-facts]`), /display:\s*none\s*;/);
  assert.equal([...css.matchAll(/\[data-fold-facts\]/g)].length, 1);
});
await check("CSS: other folds keep the prior summary highlights", () => {
  assert.match(declarations(':where(main) details[open][data-fold-level]:not([data-fold-level="1"]) > summary'), /background-color:\s*var\(--open-deep\)\s*;/);
  assert.match(declarations(':where(main) details[open] > summary,\n  :where(main) button[aria-expanded="true"]'), /background-color:\s*var\(--open\)\s*;\s*box-shadow:/);
});
await check("CSS: the open book alert uses a tested theme color", () => {
  assert.match(declarations(`${scope} > [data-fold-body] > [role="alert"]`), /color:\s*var\(--hl-bad\)\s*;/);
});

const colors = (text) => Object.fromEntries([...text.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]));
function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((c) => c / 255)
    .map((c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(vars) {
  const bg = luminance(vars["open-deep"]);
  const ratios = ["foreground", "muted", "accent", "title", "hl-bad"].map((ink) => {
    const fg = luminance(vars[ink]);
    const value = (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
    assert.ok(value >= 4.5, `${ink} on open-deep: ${value.toFixed(2)}:1`);
    return value;
  });
  console.log(`      Minimum contrast ${Math.min(...ratios).toFixed(2)}:1`);
}
for (const theme of ["light", "dark", "sepia", "solarized-light", "solarized-dark"]) {
  await check(`contrast: ${theme}`, () => contrast(colors(declarations(theme === "light" ? ":root" : `[data-theme="${theme}"]`))));
}
await check("print: dark text on white when the printer omits fills", () => {
  const media = css.match(/@media print \{([^}]+\})\s*\}/);
  assert.ok(media);
  const vars = colors(declarations(scope, media[1]));
  assert.equal(vars["open-deep"], "#ffffff");
  contrast(vars);
});

done();
