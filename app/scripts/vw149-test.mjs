import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { compile } from "@tailwindcss/node";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checker, htmlText, installAppHooks } from "./vw-test-kit.mjs";

const app = fileURLToPath(new URL("../", import.meta.url));
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
installAppHooks(app);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/headers") {
      return { url: "data:text/javascript,export async function cookies() { return new Map() }", shortCircuit: true };
    }
    return next(specifier, context);
  },
});

const { readerCloseAction, COMPONENTS_OPENER } = await import("../lib/settings-close.ts");
const { SEARCH_WORDS } = await import("../lib/search-core.ts");
const { default: ReaderBar } = await import("../components/ReaderBar.tsx");
const { default: LinkEndedPage } = await import("../app/link-ended/page.tsx");
const book = read("components/ReaderBook.tsx");
const toolbar = book.slice(book.indexOf("data-toolbar-top"), book.indexOf("{boxNote"));
const bottom = book.slice(book.indexOf("data-bottom-bar"), book.indexOf("{sheet ?"));
const { check, done } = checker();
const state = { firstVisit: false, bandOpen: false, showList: false, focus: false };
const press = (over, key = "Escape") => readerCloseAction({ ...state, ...over }, { key });
const pointer = (over, target) => readerCloseAction({ ...state, ...over }, { target });

await check("RV1 the Reader leaves Escape to the band while Settings is open", () => {
  assert.equal(press({ bandOpen: true, showList: true, focus: true }), null);
});
await check("RV1 Escape gives first visit priority", () => {
  assert.equal(press({ firstVisit: true, bandOpen: true, showList: true, focus: true }), "firstVisit");
});
await check("RV1 Escape closes the list before it leaves focus mode", () => {
  assert.equal(press({ showList: true, focus: true }), "list");
  assert.equal(press({ focus: true }), "focus");
  assert.equal(press({}), null);
  assert.equal(press({ bandOpen: true }, "Enter"), null);
});
await check("RV1 outside press closes Components unless the band owns the press or first visit is open", () => {
  assert.equal(pointer({ bandOpen: true, showList: true }, "outside"), null);
  assert.equal(pointer({ showList: true, focus: true }, "outside"), "list");
  assert.equal(pointer({ showList: true, firstVisit: true }, "outside"), null);
});
await check("RV1 presses on the opener or inside Components do not close it", () => {
  assert.equal(pointer({ showList: true }, "listOpener"), null);
  assert.equal(pointer({ showList: true }, "listDialog"), null);
});
await check("RV1 ReaderBook uses the helper and the band restores focus to its opener", () => {
  assert.match(book, /readerCloseAction\(state\(\), \{ key: e\.key \}\)/);
  assert.match(book, /if \(action === "firstVisit"\) closeFirstVisit\(\);\s+else if \(action === "list"\) setShowList\(false\);/);
  assert.match(read("components/BandSettings.tsx"), /closeSettingsPopup\(\);\s+open.opener.focus\(\)/);
});
await check("RV1 ReaderBook uses pointerdown and exempts the Components dialog and opener", () => {
  assert.equal(COMPONENTS_OPENER, "[data-components-open]");
  assert.match(book, /closest\("\[data-components-list\]"\) \? "listDialog"\s+: e.target.closest\(COMPONENTS_OPENER\) \? "listOpener"/);
  assert.match(book, /const action = readerCloseAction\(state\(\), \{ target \}\);\s+if \(action === "list"\) setShowList\(false\)/);
  assert.match(book, /const watchOutside = showList && !firstVisit;/);
  assert.match(book, /if \(watchOutside\) document\.addEventListener\("pointerdown", outside\)/);
  assert.match(book, /if \(watchOutside\) document\.removeEventListener\("pointerdown", outside\)/);
  assert.match(bottom, /toggleSettingsPopup\(path, "phone", e.currentTarget\)\} data-phone-settings-open[^>]*>\s*Aa\s*<\/button>/);
});

const toolbarMarks = ["data-page-prev", "data-page-next", "data-bookmark-toggle"];
for (const mark of toolbarMarks) {
  await check(`RV2 toolbar keeps ${mark} but hides it on phones`, () => {
    assert.match(toolbar, new RegExp(`${mark}[^\n]*className="[^"\n]*\\bmax-md:hidden\\b`));
  });
}
await check("RV2 page number input stays in the phone-hidden form", () => {
  assert.match(toolbar, /<form onSubmit=\{goBox\} className="[^"]*\bmax-md:hidden\b[^"]*">\s*<input[^\n]*data-page-box[^\n]*\/>\s*<\/form>/);
});
await check("RV2 View, Image, Components, Search and Focus stay on phones", () => {
  const view = toolbar.slice(toolbar.indexOf("data-view-tools"), toolbar.indexOf("ml-auto"));
  assert.match(view, /<ToolSeg label="View"/);
  assert.match(view, /<ToolToggle label="Image"/);
  assert.match(view, /data-components-open/);
  assert.doesNotMatch(view, /max-md:hidden/);
  for (const mark of ["data-book-search-open", "data-focus-enter"]) {
    const line = toolbar.split("\n").find((l) => l.includes(mark));
    assert.ok(line, mark);
    assert.doesNotMatch(line, /max-md:hidden/);
  }
});
await check("RV2 Focus has a 44 px minimum on phones only", () => {
  assert.match(toolbar, /data-focus-enter[^\n]*className="[^"\n]*min-h-\[44px\][^"\n]*md:min-h-0/);
});
await check("RV2 bottom bar keeps its six controls and the toolbar loses Settings", () => {
  for (const mark of ["data-sheet-open", '>\n          Pages', 'aria-label="Previous page"', "data-bottom-page", 'aria-label="Next page"', '"Marked" : "Mark"', 'data-phone-settings-open', '>\n          Aa']) assert.ok(bottom.includes(mark), mark);
  assert.doesNotMatch(bottom, /max-md:hidden/);
  assert.doesNotMatch(book, /data-settings-open/);
});
await check("RV3 toolbar uses Search in book and keeps the old attributes", () => {
  assert.equal(SEARCH_WORDS.bookOpen, "Search in book");
  assert.match(toolbar, /aria-expanded=\{showBookSearch\} data-book-search-open title="Search in this book \(press \/\)" className="min-h-\[44px\][^"]*md:min-h-0">\s*\{SEARCH_WORDS\.bookOpen\}\s*<\/button>/);
});
await check("RV4 issue button keeps its default position and lifts only on a phone with the bottom bar", async () => {
  const issue = read("components/VisualIssueTool.tsx");
  const classes = /data-visual-issue-icon[\s\S]*?className="([^"]+)"/.exec(issue)?.[1]?.split(" ") ?? [];
  assert.ok(classes.includes("bottom-4") && classes.includes("right-4"));
  const lift = classes.find((c) => c.endsWith(":bottom-[4.75rem]"));
  assert.equal(lift, "max-md:[body:has([data-bottom-bar])_&]:bottom-[4.75rem]");
  const css = await compile(read("app/globals.css"), { base: app, onDependency() {} });
  const built = css.build(["bottom-4", "right-4", "max-md:hidden", lift]);
  assert.match(built, /\.bottom-4 \{\s*bottom: calc\(var\(--spacing\) \* 4\);/);
  const phone = /@media \(width < 48rem\) \{([\s\S]*?)\n  \}/.exec(built)?.[1] ?? "";
  assert.match(phone, /body:has\(\[data-bottom-bar\]\) \.[^\n]+ \{\s*bottom: 4\.75rem;/);
  assert.match(phone, /\.max-md\\:hidden \{\s*display: none;/);
});

const bar = (props) => renderToStaticMarkup(h(ReaderBar, props));
const button = "inline-flex min-h-[44px] items-center rounded border border-line px-2.5 py-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:h-9 md:min-h-0";
const openButton = `${button} border-tab-on bg-tab-on font-semibold text-tab-on-ink`;
const oldAll = `<a class="${openButton}" href="/read">All books</a>`;
const linkAll = `<a class="${button}" href="/read">All books</a>`;
const baseBar = `<div class="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line pb-2 text-sm" data-reader-bar="true"><nav aria-label="Reader links" class="flex flex-wrap items-center gap-x-4 gap-y-1">${oldAll}<a class="${button}" data-search-link="true" href="/search">Search</a><a class="${button}" data-dictionary-link="true" href="/dictionary">Dictionary</a></nav></div>`;
await check("RV5 Reader bar without props keeps the old HTML byte for byte", () => {
  assert.equal(bar(), baseBar);
});
await check("RV5 onBook makes All books an underlined link without aria-current", () => {
  assert.equal(bar({ onBook: true }), baseBar.replace(oldAll, linkAll));
});
await check("RV5 Reader bar keeps the existing Search, Dictionary, profile and Book page markup", () => {
  const asLink = baseBar.replace(oldAll, linkAll);
  assert.equal(bar({ onProfile: true }), asLink);
  for (const [prop, mark] of [["onSearch", "search"], ["onDictionary", "dictionary"]]) {
    assert.equal(bar({ [prop]: true }), asLink.replace(`class="${button}" data-${mark}-link`, `class="${openButton}" aria-current="page" data-${mark}-link`));
  }
  assert.equal(bar({ backHref: "/read/made_up_book" }), asLink.replace(linkAll, `${linkAll}<a class="${button}" href="/read/made_up_book">Book page</a>`));
});
await check("RV5 Book screen and offline routes set the Book flag in the approved cases", () => {
  assert.match(read("app/read/[slug]/page.tsx"), /<ReaderBar[^\n]*\bonBook\s*\/>/);
  const offline = read("components/OfflineReader.tsx");
  assert.match(offline, /<ReaderBar name=\{copy\.user\.name\}[^\n]*onBook=\{at === null\}/);
  assert.match(offline, /<ReaderBar name=\{first\.user\.name\}[^\n]*onBook=\{st\.route\?\.kind !== "search" && st\.route\?\.kind !== "dictionary"\}/);
  for (const name of ["app/read/page.tsx", "app/search/page.tsx", "app/dictionary/page.tsx", "app/profile/page.tsx"]) {
    assert.doesNotMatch(read(name), /onBook=/);
  }
});
await check("RV6 phone Reader links are vertically centered and at least 44 px high", () => {
  assert.match(read("app/globals.css"), /@media \(width < 48rem\) \{\s*\[data-reader-bar\] > nav > a \{\s*display: inline-flex;\s*align-items: center;\s*min-height: 44px;/);
});
await check("RV7 the ended link page keeps its heading and sign-up link and adds Sign in", async () => {
  const html = renderToStaticMarkup(await LinkEndedPage());
  assert.match(html, /<h1 class="mb-3 text-2xl font-semibold">This link no longer works\.<\/h1>/);
  const links = /<p class="flex flex-wrap gap-x-4 text-sm">(.*?)<\/p>/.exec(html)?.[1];
  assert.ok(links, "both links need a visible gap");
  assert.ok(links.includes('<a class="text-accent underline" data-link-ended-signup="true" href="/sign-up">Create an account</a>'));
  assert.ok(links.includes('<a class="text-accent underline" data-link-ended-signin="true" href="/sign-in">Sign in</a>'));
  assert.equal(htmlText(html).trim(), "This link no longer works. Create an account Sign in");
});
await check("Words in new comments and labels follow the writing rules", () => {
  const names = ["app/globals.css", "components/ReaderBook.tsx", "components/ReaderBar.tsx", "components/VisualIssueTool.tsx", "lib/view-link.ts", "lib/settings-close.ts"];
  const comments = names.flatMap((name) => read(name).split("\n").filter((line) => line.includes("Unit VW149")));
  const links = renderToStaticMarkup(h(ReaderBar, { backHref: "/read/test" }));
  assert.match(links, /href="\/search">Search<\/a>/);
  assert.doesNotMatch([...comments, SEARCH_WORDS.bookOpen, "Sign in"].join("\n"), /[\u2014;]|\b\w+(?:n['’]t|['’](?:m|re|ve|ll|d|s))\b/i);
});

done();
