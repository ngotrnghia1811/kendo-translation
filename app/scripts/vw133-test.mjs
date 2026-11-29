// Unit VW133 (Q-A 3:143.2 note "write this into a report md and add a button in that book page so I can view the report on the monitor also." and Q-A 3:144.4 "Accept rows 1 to 6"):
// server-free tests of the review report of a book: the button "Review report" on /monitor/<book>, the page /monitor/<book>/review, the Markdown reader, and the file rules.
// Part 1: the Markdown reader (lib/markdown-lite.ts, components/MarkdownView.tsx): each form of the real review files, the escape of text, the filter of link schemes, the limits.
// Part 2: the pure rules (lib/review-rules.ts): the file name check, the choice of the file, the book name check, the paths.
// Part 3: the loader (lib/review-load.ts) on a made-up data folder: the list, the read, a link that leaves the folder, a folder named x.md, a big file, no write.
// Part 4: the pages: the button on the book page (shown with review/report.md, hidden without), the review page, ?file=, refused names, a book with no review folder, monitor off.
// Made-up data only, below TMPDIR. The test reads the 4 real review files of "Breathing: Raising the Power of Life" (ki_breath_full_clean) read only, when they exist.
// The test writes no file outside its made-up folder and calls no server.
// Run: cd app && TMPDIR=<unit>/tmp node scripts/vw133-test.mjs. It prints "<n> passed, <m> failed" and exits 1 on a failure.
import assert from "node:assert/strict";
import { existsSync, readFileSync, promises as fs } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { checker, htmlText, installAppHooks, madeUpRoot, snapshot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app);
globalThis.fetch = async () => {
  throw new Error("Network is disabled in VW133 tests.");
};
const require = createRequire(path.join(app, "package.json"));
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const read = (rel) => readFileSync(path.join(app, rel), "utf8");
const { check, done } = checker();

const MD = await import("../lib/markdown-lite.ts");
const R = await import("../lib/review-rules.ts");
const L = await import("../lib/review-load.ts");
const S = await import("../lib/safe-path.ts");
const View = await import("../components/MarkdownView.tsx");

/** The HTML of a Markdown text. */
const md = (src) => renderToStaticMarkup(React.createElement(View.default, { blocks: MD.parseMarkdown(src) }));
/** The count of a tag (open tags only). */
const count = (html, tag) => (html.match(new RegExp(`<${tag}[ >/]`, "g")) ?? []).length;
const ALLOWED_TAGS = new Set(["div", "p", "span", "br", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "a", "code", "strong", "em", "pre", "blockquote", "hr"]);
const ALLOWED_ATTRS = new Set(["class", "href", "target", "rel", "start", "scope"]);
/** Make sure that the HTML holds only the tags and the attributes that the renderer writes itself. */
function onlyOwnMarkup(html, name = "html") {
  for (const m of html.matchAll(/<\/?([a-zA-Z0-9]+)([^>]*)>/g)) {
    assert.ok(ALLOWED_TAGS.has(m[1].toLowerCase()), `${name}: tag <${m[1]}> is not one of the own tags`);
    const names = m[2].replace(/="[^"]*"/g, "").split(/\s+/).filter(Boolean).map((a) => a.replace(/\/$/, "")).filter(Boolean);
    for (const a of names) assert.ok(ALLOWED_ATTRS.has(a) || a.startsWith("data-md-"), `${name}: attribute ${a} on <${m[1]}>`);
  }
}

// ---------------------------------------------------------------- part 1: the Markdown reader

await check("headings: # to ###### give h2 to h6 (the page title is the h1); closing hashes go; no space after # is text; 7 hashes are text", () => {
  const html = md("# A\n## B ##\n### C\n#### D\n##### E\n###### F\n####### seven\n#nospace");
  assert.equal(count(html, "h1"), 0, "no h1 in the body");
  for (const [tag, lvl, txt] of [["h2", 1, "A"], ["h3", 2, "B"], ["h4", 3, "C"], ["h5", 4, "D"], ["h6", 5, "E"], ["h6", 6, "F"]]) {
    assert.match(html, new RegExp(`<${tag} data-md-heading="${lvl}"[^>]*>${txt}</${tag}>`), `heading ${lvl}`);
  }
  assert.ok(htmlText(html).includes("####### seven") && htmlText(html).includes("#nospace"));
  assert.equal(count(html, "h2") + count(html, "h3") + count(html, "h4") + count(html, "h5") + count(html, "h6"), 6);
});

await check("paragraphs: lines of one paragraph keep a line break; a blank line starts a new paragraph", () => {
  const html = md("one\ntwo\nthree\n\nfour");
  assert.equal(count(html, "p"), 2);
  assert.equal(count(html, "br"), 2);
  assert.match(htmlText(html), /one two three four/);
});

await check("bullet lists with 2, 3 and 4 levels (the form of report.md section 3) nest in the right place", () => {
  const src = ["- Level 0 a", "  - Level 1 a", "    - Level 2 a", "      - Level 3 a", "    - Level 2 b", "  - Level 1 b", "- Level 0 b", ""].join("\n");
  const tree = MD.parseMarkdown(src);
  assert.equal(tree.length, 1);
  const depth = (b) => (b.t === "list" ? 1 + Math.max(0, ...b.items.flatMap((it) => it.map(depth))) : 0);
  assert.equal(depth(tree[0]), 4);
  const html = md(src);
  assert.equal(count(html, "ul"), 4, "1 top list and 3 nested lists (one for each deeper level)");
  assert.equal(count(html, "li"), 7);
  assert.ok(html.indexOf("Level 0 a") < html.indexOf("Level 1 a") && html.indexOf("Level 3 a") < html.indexOf("Level 2 b") && html.indexOf("Level 1 b") < html.indexOf("Level 0 b"));
  // 2-space and 4-space steps both work, and * and + are bullets
  assert.equal(count(md("* a\n    * b\n        * c\n"), "ul"), 3);
  assert.equal(count(md("+ a\n  + b\n"), "ul"), 2);
});

await check("numbered lists: 1. and 1) items, a start number, a bullet after a number list is a new list, a blank line between items keeps one list", () => {
  const html = md("1. a\n2. b\n3. c");
  assert.equal(count(html, "ol"), 1);
  assert.equal(count(html, "li"), 3);
  assert.match(md("3. x\n4. y"), /<ol data-md-list="ordered" start="3"/);
  assert.match(md("1) a\n2) b"), /<ol data-md-list="ordered"/);
  const two = md("1. a\n- b");
  assert.equal(count(two, "ol"), 1);
  assert.equal(count(two, "ul"), 1);
  const gap = md("- a\n\n- b\n\n- c");
  assert.equal(count(gap, "ul"), 1);
  assert.equal(count(gap, "li"), 3);
  // a number list with a nested bullet list
  const nest = md("1. first\n   - inner\n2. second");
  assert.equal(count(nest, "ol"), 1);
  assert.equal(count(nest, "ul"), 1);
  assert.equal(count(nest, "li"), 3);
});

await check("a paragraph line directly before a bullet list (no blank line) ends the paragraph; a continued item line joins its item", () => {
  const tree = MD.parseMarkdown("Time (hours of 126.9):\n- a 1.0\n- b 2.0\nAfter the list\n");
  assert.equal(tree[0].t, "para");
  assert.equal(tree[1].t, "list");
  assert.equal(tree[1].items.length, 2);
  // an indented line after an item continues that item
  const cont = md("- first line\n  second line\n- other");
  assert.equal(count(cont, "li"), 2);
  assert.ok(htmlText(cont).includes("first line second line") || cont.includes("first line<br/>"), "the continued line stays in item 1");
});

await check("tables: header, delimiter row, rows; alignment; an escaped pipe; a short row is padded; a long row is cut; no outer pipes; a pipe line with no delimiter row is text", () => {
  const src = ["| Name | Count | Share |", "|:-----|------:|:-----:|", "| a | 1 | 50% |", "| b \\| c | 22 | 1% |", "| short |", "| x | y | z | extra |", "", "after table"].join("\n");
  const html = md(src);
  assert.equal(count(html, "table"), 1);
  assert.equal(count(html, "th"), 3);
  assert.equal(count(html, "tr"), 5, "1 head row + 4 body rows");
  assert.equal(count(html, "td"), 12);
  assert.match(html, /<th scope="col" class="[^"]*text-left[^"]*">Name<\/th>/);
  assert.match(html, /<th scope="col" class="[^"]*text-right[^"]*">Count<\/th>/);
  assert.match(html, /<th scope="col" class="[^"]*text-center[^"]*">Share<\/th>/);
  assert.ok(html.includes("b | c"), "escaped pipe is one cell");
  assert.ok(!html.includes("extra"), "the 4th cell of a 3-column row is cut");
  assert.ok(html.includes('data-md-table'), "own box that scrolls");
  assert.match(html, /data-md-table="true" class="[^"]*overflow-x-auto/);
  assert.ok(htmlText(html).trim().endsWith("after table"), "the paragraph after the blank line is not in the table");
  assert.equal(count(html.slice(html.lastIndexOf("</table>")), "td"), 0, "no cell after the table");
  // no outer pipes
  const bare = md("a | b\n--- | ---\n1 | 2");
  assert.equal(count(bare, "table"), 1);
  assert.equal(count(bare, "td"), 2);
  // a pipe line with no delimiter row, and a delimiter row with the wrong cell count
  assert.equal(count(md("a | b\nc | d"), "table"), 0);
  assert.equal(count(md("| a | b |\n|---|"), "table"), 0);
  // inline marks work in a cell
  const cell = md("| h |\n|---|\n| `x<y` and **bold** and [l](https://example.com) |");
  assert.ok(cell.includes("<code") && cell.includes("<strong") && cell.includes('href="https://example.com"') && cell.includes("x&lt;y"));
});

await check("marks: **bold**, __bold__, *italic*, _italic_, ***both***; an unclosed mark and a spaced star stay text", () => {
  const html = md("**b1** __b2__ *i1* _i2_ ***bi***");
  assert.equal(count(html, "strong"), 3);
  assert.equal(count(html, "em"), 3);
  assert.match(html, /<strong class="[^"]*">b1<\/strong>/);
  assert.match(html, /<strong class="[^"]*"><em>bi<\/em><\/strong>/);
  assert.ok(!md("**open and no end").includes("<strong"));
  assert.ok(md("**open and no end").includes("**open and no end"));
  const spaced = md("2 * 3 * 4 and a * b");
  assert.ok(!spaced.includes("<em") && htmlText(spaced).includes("2 * 3 * 4 and a * b"));
  // a bold text can hold a code span and a link
  const mixed = md("**see `x` and [y](a.md)**");
  assert.ok(mixed.includes("<strong") && mixed.includes("<code") && mixed.includes('href="a.md"'));
});

await check("an underscore inside a word is no mark: ki_breath_full_clean, QA_3, TS_0, snake_case_word keep their underscores and give no italic", () => {
  const html = md("Book ki_breath_full_clean, boxes QA_3 and TS_0 and snake_case_word, also a_b_c.");
  assert.ok(!html.includes("<em"), html);
  assert.ok(htmlText(html).includes("ki_breath_full_clean, boxes QA_3 and TS_0 and snake_case_word, also a_b_c."));
  assert.ok(md("an _italic_ word").includes("<em>italic</em>"));
  assert.ok(md("(_italic_)").includes("<em>italic</em>"));
});

await check("code spans: the text shows as text; the marks inside stay; a double-backtick span can hold a backtick; an unmatched backtick stays text", () => {
  assert.match(md("use `a<b && **c**` now"), /<code class="[^"]*">a&lt;b &amp;&amp; \*\*c\*\*<\/code>/);
  assert.match(md("x ``a ` b`` y"), /<code class="[^"]*">a ` b<\/code>/);
  const un = md("a ` b");
  assert.ok(!un.includes("<code") && htmlText(un).includes("a ` b"));
  // [agent inference] with no address after it is text (the form that report.md uses)
  const br = md("Done [agent inference] and [Not verified].");
  assert.ok(!br.includes("<a") && htmlText(br).includes("[agent inference]") && htmlText(br).includes("[Not verified]"));
});

await check("links: https opens in a new tab with rel noopener noreferrer; a relative link, a ?file= link and #top stay in the page; a title, a bracket label and parentheses in the address work", () => {
  const ext = md("[Site](https://example.com/a?b=c&d=e)");
  assert.match(ext, /<a href="https:\/\/example\.com\/a\?b=c&amp;d=e" target="_blank" rel="noopener noreferrer" class="[^"]*">Site<\/a>/);
  const rel = md("[stats](stats.md) [file](?file=stats.md) [top](#top) [abs](/monitor/x) [up](../x.md)");
  assert.equal(count(rel, "a"), 5);
  assert.ok(!rel.includes("target="));
  assert.ok(md('[t](https://a.b/c "a title")').includes('href="https://a.b/c"'));
  assert.ok(md("[w](https://en.wikipedia.org/wiki/A_(b))").includes('href="https://en.wikipedia.org/wiki/A_(b)"'));
  assert.ok(md("[`code` label](x.md)").includes("<code"));
  assert.ok(md("[**bold** label](x.md)").includes("<strong"));
  assert.ok(md("[http label](HTTP://EXAMPLE.COM)").includes('href="HTTP://EXAMPLE.COM"'));
  assert.equal(count(md("[a] (b)"), "a"), 0);
});

await check("block quotes, fenced code, rules and a backslash before a mark", () => {
  const q = md("> quoted line\n> second\n>\n> - item\n\nafter");
  assert.equal(count(q, "blockquote"), 1);
  assert.equal(count(q, "li"), 1);
  assert.equal(count(md("> a\n> > b"), "blockquote"), 2);
  const code = md("before\n```js\nlet a = '<b>x</b>'; # not a heading\n- not a list\n```\nafter");
  assert.equal(count(code, "pre"), 1);
  assert.ok(code.includes("&lt;b&gt;x&lt;/b&gt;") && !code.includes("<b>") && count(code, "li") === 0 && count(code, "h2") === 0);
  assert.equal(count(md("~~~\ncode\n~~~"), "pre"), 1);
  const open = md("```\nno end\n- x");
  assert.equal(count(open, "pre"), 1);
  assert.ok(open.includes("- x"), "an open fence runs to the end of the text");
  assert.equal(count(md("a\n\n---\n\nb\n\n***\n\n___"), "hr"), 3);
  const esc = md("\\*not italic\\* and \\# not a heading and a \\\\ backslash");
  assert.ok(!esc.includes("<em") && htmlText(esc).includes("*not italic* and # not a heading and a \\ backslash"));
});

await check("Japanese text, a leading ! in a bullet, a quote mark and an ampersand show as given", () => {
  const html = md("- ! 気の呼吸 (ki no kokyu) & \"quotes\" 'single'\n- 剣道の極意と左足");
  assert.ok(htmlText(html).includes("! 気の呼吸 (ki no kokyu) & \"quotes\" 'single'"));
  assert.ok(htmlText(html).includes("剣道の極意と左足"));
  assert.ok(html.includes("&amp;") && html.includes("&quot;"));
});

await check("escape: <script> and other raw HTML show as text in a paragraph, heading, list item, table cell, link label, code span, code block and quote", () => {
  const evil = "<script>alert(1)</script>";
  const src = [
    `# H ${evil}`,
    `para ${evil} <img src=x onerror=alert(1)> <b>raw</b>`,
    `- item ${evil}`,
    `> quote ${evil}`,
    `| h ${evil} |`,
    "|---|",
    `| cell ${evil} |`,
    "",
    `[label ${evil}](https://example.com)`,
    `\`code ${evil}\``,
    "```",
    `block ${evil}`,
    "```",
    "<div onclick=alert(1)>x</div>",
    "[x](https://a.b/\"onmouseover=\"alert(1))",
    "![img](javascript:alert(1))",
  ].join("\n");
  const html = md(src);
  assert.ok(!/<script/i.test(html) && !/<img/i.test(html) && !/<b>/i.test(html), "no raw tag");
  assert.ok((html.match(/&lt;script&gt;alert\(1\)&lt;\/script&gt;/g) ?? []).length >= 8, "the text shows in all 8 places");
  onlyOwnMarkup(html, "evil"); // every tag and every attribute name is one that the renderer writes itself: no on* attribute, no style, no src
  assert.ok(!/<[^>]* on[a-z]+=/i.test(html), "no event attribute inside a tag");
  assert.ok(html.includes('href="https://a.b/&quot;onmouseover=&quot;alert(1)"'), "a quote in an address is escaped and cannot close the attribute");
  assert.ok(htmlText(html).includes("<img src=x onerror=alert(1)>") && htmlText(html).includes("<div onclick=alert(1)>x</div>"));
});

await check("link schemes: only http, https and relative addresses link; javascript:, data:, vbscript:, file:, mailto:, //host, a backslash, a control character and an empty address show their source text", () => {
  const bad = [
    "javascript:alert(1)", "JaVaScRiPt:alert(1)", "  javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "data:text/html;base64,PHNjcmlwdD4=", "vbscript:msgbox(1)",
    "file:///etc/passwd", "mailto:a@b.c", "tel:123", "ftp://example.com/x", "//evil.com/x", "/\\evil.com", "\\\\evil.com\\x", "java\tscript:alert(1)", "java\nscript:alert(1)", "\u0001javascript:alert(1)", "javascript\u0000:alert(1)", "",
  ];
  // the form [x](<address>) hides the scheme inside angle brackets: the reader takes the brackets off first, then the check runs
  assert.equal(count(md("[click](<javascript:alert(1)>)"), "a"), 0);
  assert.equal(count(md("[click](<JAVASCRIPT:alert(1)>)"), "a"), 0);
  assert.equal(count(md("[ok](<https://example.com/a b>)"), "a"), 0, "an address with a space has a control character and is refused");
  for (const u of bad) {
    assert.equal(MD.safeLink(u), null, JSON.stringify(u));
    const html = md(`[click](${u})`);
    onlyOwnMarkup(html, JSON.stringify(u));
    assert.ok(!/href="\s*(javascript|data|vbscript|file|mailto|tel|ftp):/i.test(html) && !/href="(\/\/|\\)/.test(html), `${JSON.stringify(u)}: no dangerous href`);
    // A NUL byte becomes U+FFFD before the reader runs, so the address has no scheme any more and is relative text. All other cases must not link at all.
    if (!u.includes("\u0000")) {
      assert.equal(count(html, "a"), 0, `${JSON.stringify(u)} must not link`);
      assert.ok(!/href=/.test(html), `${JSON.stringify(u)} has no href`);
    }
  }
  // the source text of an unsafe link shows
  assert.ok(htmlText(md("[click](javascript:alert(1))")).includes("[click](javascript:alert(1))"));
  for (const u of ["https://example.com/a?b=c", "HTTP://X.COM", "http://localhost:3000/monitor", "stats.md", "/monitor/x", "#top", "?file=a.md", "../up.md", "a/b.md", "relative"]) {
    assert.notEqual(MD.safeLink(u), null, u);
  }
  assert.equal(MD.safeLink("https://example.com").external, true);
  assert.equal(MD.safeLink("stats.md").external, false);
  // an entity in the scheme is not decoded: the address stays a relative text that the browser never reads as a script
  const ent = md("[e](&#106;avascript:alert(1))");
  assert.ok(!/href="javascript/i.test(ent));
  // the component checks again: a node that the reader never makes, with an unsafe address, shows its label only
  const forged = renderToStaticMarkup(React.createElement(View.default, { blocks: [{ t: "para", lines: [[{ t: "link", href: "javascript:alert(1)", external: false, c: [{ t: "text", v: "forged" }] }]] }] }));
  assert.ok(forged.includes("forged") && !forged.includes("<a") && !forged.includes("javascript"));
});

await check("limits: deep nesting, a very long line, many marks, NUL bytes, BOM and Windows line ends finish fast and give safe output", () => {
  const time = (name, fn, max = 3000) => {
    const t0 = performance.now();
    const out = fn();
    const ms = performance.now() - t0;
    assert.ok(ms < max, `${name}: ${Math.round(ms)} ms`);
    return out;
  };
  const deepQuote = time("deep quote", () => md(">".repeat(200) + " deep"));
  assert.ok(deepQuote.includes("deep") && count(deepQuote, "blockquote") <= MD.MAX_DEPTH + 1);
  const deepList = time("deep list", () => md(Array.from({ length: 60 }, (_, i) => " ".repeat(i * 2) + "- level " + i).join("\n")));
  assert.ok(deepList.includes("level 59") && count(deepList, "ul") <= MD.MAX_DEPTH + 2, `ul ${count(deepList, "ul")}`);
  const longLine = time("1 MB line", () => md("x".repeat(1_000_000)));
  assert.equal(count(longLine, "p"), 1);
  const overCap = md("*" + "a".repeat(MD.MAX_INLINE_CHARS) + "*");
  assert.ok(!overCap.includes("<em"), "a line over the cap shows as plain text");
  const hostile = {
    stars: "*a ".repeat(6000),
    brackets: "[".repeat(19000),
    brackets2: "[a](".repeat(4000),
    ticks: "`a``b```c".repeat(2000),
    unders: "_a ".repeat(6000),
    mixed: "**_`[".repeat(3000),
    pipes: "|".repeat(19000),
    escapes: "\\".repeat(19000),
  };
  for (const [k, v] of Object.entries(hostile)) {
    const html = time(`hostile ${k}`, () => md(v), 4000);
    onlyOwnMarkup(html, k);
  }
  // many lines, each long: the budget of the scans keeps the work of the whole file small, however the file is cut into lines
  time("500 lines of 4,000 stars", () => md(Array.from({ length: 500 }, () => "*a ".repeat(1300)).join("\n")), 2500);
  time("100 lines of 20,000 mixed marks", () => md(Array.from({ length: 100 }, () => "[a](`*_".repeat(2800)).join("\n")), 2500);
  time("a table with 1,000 hostile rows", () => md("| h |\n|---|\n" + Array.from({ length: 1000 }, () => "| " + "*a ".repeat(500) + " |").join("\n")), 2500);
  // a very long line that the block rules read (fence, heading, list mark, rule, quote, table): the time grows with the length, not with its square
  const longBlock = {
    fence: "```" + "a".repeat(1_000_000) + "`",
    fence2: "~~~" + " ".repeat(1_000_000) + "x",
    heading: "# " + " ".repeat(1_000_000) + "x",
    heading2: "# a" + " ".repeat(1_000_000) + "#\u2028",
    headingHashes: "# " + "#".repeat(1_000_000) + "x",
    marker: "- " + " ".repeat(1_000_000) + "x\u2028",
    markerSpaces: " ".repeat(1_000_000) + "x",
    rule: "- ".repeat(500_000) + "x",
    quote: ">" + " ".repeat(1_000_000) + "x",
    table: "|" + "a|".repeat(300_000) + "\n|" + "-|".repeat(300_000),
    number: "1" + ".".repeat(1_000_000),
  };
  for (const [k, v] of Object.entries(longBlock)) onlyOwnMarkup(time(`long ${k}`, () => md(v), 3000), k);
  // many list items with blank lines between them: a loose list of 100,000 items reads in a time that grows with the length
  const loose = time("100,000 loose items", () => md(Array.from({ length: 100_000 }, (_, i) => `- item ${i}\n`).join("\n")), 5000);
  assert.equal(count(loose, "li"), 100_000);
  assert.equal(count(loose, "ul"), 1);
  // the budget: a text that spends it shows the rest as plain text, and a normal text after it (in a new call) reads fine
  const spent = md(Array.from({ length: 200 }, () => "*a ".repeat(6000)).join("\n") + "\n\n**late bold**");
  assert.ok(!spent.includes("<strong"), "after the budget is spent, marks show as text");
  assert.ok(md("**fresh bold**").includes("<strong"), "the next call has a full budget");
  assert.ok(MD.parseInline("**direct**").some((n) => n.t === "strong"), "parseInline called alone has a full budget");
  const odd = md("\uFEFF# Title\r\n- a\r\n- b\r\n\r\nNUL \u0000 here\rold mac line");
  assert.ok(!odd.includes("\r") && !odd.includes("\u0000") && odd.includes("\uFFFD") && count(odd, "li") === 2 && odd.includes('data-md-heading="1"'));
  assert.equal(md("").includes("<p"), false);
  assert.equal(md("\n\n   \n").includes("<p"), false);
  assert.equal(md("\tx").includes("x"), true);
});

// the real review files (read only), when they exist on this Mac
const REAL = "/Users/nghiango-mbp/git_repo/git_upload/reimplementation-folder/kendo-translation-translator/data/book-store/ki_breath_full_clean/review";
await check("real files of ki_breath_full_clean (read only): each file reads with no lost and no added word, with the expected headings and tables, and only own markup", async () => {
  if (!existsSync(REAL)) {
    console.log("      (real review folder not found: this check has nothing to read)");
    return;
  }
  const expect = { "report.md": { heads: 9, tables: 0 }, "stats.md": { heads: 9, tables: 5 }, "stats2.md": { heads: 19, tables: 1 }, "semantic.md": { heads: 12, tables: 3 } };
  const tokens = (s) => s.match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const [name, want] of Object.entries(expect)) {
    const f = path.join(REAL, name);
    if (!existsSync(f)) continue;
    const src = readFileSync(f, "utf8");
    const html = md(src);
    onlyOwnMarkup(html, name);
    const heads = count(html, "h2") + count(html, "h3") + count(html, "h4") + count(html, "h5") + count(html, "h6");
    assert.equal(heads, want.heads, `${name} headings`);
    assert.equal(count(html, "table"), want.tables, `${name} tables`);
    // The number of a numbered list item (1. 2. ...) is not text on the page: the browser draws it from the <ol>. So the test takes it out of the file text.
    const noNumbers = src.replace(/^ *\d{1,9}[.)](?= )/gm, "");
    assert.deepEqual(tokens(htmlText(html)), tokens(noNumbers), `${name}: the words of the page equal the words of the file`);
  }
  const report = readFileSync(path.join(REAL, "report.md"), "utf8");
  const rhtml = md(report);
  assert.ok(count(rhtml, "ol") >= 1, "the numbered list of section 8");
  assert.ok(count(rhtml, "ul") >= 3, "the bullet lists");
  assert.ok(!rhtml.includes("<em"), "no italic from the underscores of QA_3, TS_0 and ki_breath_full_clean");
});

// ---------------------------------------------------------------- part 2: the pure rules

await check("file name: only a short name of letters, digits, . _ - and space that ends in .md passes; every path trick fails", () => {
  for (const ok of ["report.md", "stats.md", "stats2.md", "semantic.md", "a.md", "Notes 2026-11-28.md", "report_v2.md", "報告.md", "x".repeat(97) + ".md"]) assert.equal(R.isReviewFileName(ok), true, ok);
  const bad = [
    "", ".md", "md", "x.txt", "x.MD", "x.md.txt", "x.md ", " x.md", ".hidden.md", "-x.md", "_x.md", "..", "../x.md", "..\\x.md", "x/../y.md", "/etc/passwd", "/etc/passwd.md", "a/b.md", "a\\b.md", "x\u0000.md", "x\u0000", "x.md\u0000",
    "x%2e%2e.md", "..md", "a..md", "a..b.md", "C:x.md", "c:\\x.md", "x:y.md", "x\n.md", "x\t.md", "x*.md", "x?.md", "x<y>.md", "~x.md", "x".repeat(98) + ".md", "x".repeat(5000) + ".md",
  ];
  for (const b of bad) assert.equal(R.isReviewFileName(b), false, JSON.stringify(b).slice(0, 60));
  for (const nt of [undefined, null, 5, {}, ["report.md"], true]) assert.equal(R.isReviewFileName(nt), false);
});

await check("pickReviewFile: no key gives report.md; a good name passes; an empty value, a bad name and two values are refused", () => {
  assert.deepEqual(R.pickReviewFile(undefined), { ok: true, name: "report.md" });
  assert.deepEqual(R.pickReviewFile("stats.md"), { ok: true, name: "stats.md" });
  for (const bad of ["", "../x.md", "/etc/passwd", "a/b.md", "a\\b.md", "x.txt", ".md", "x\u0000.md", ["report.md", "stats.md"], ["report.md"], []]) assert.deepEqual(R.pickReviewFile(bad), { ok: false }, JSON.stringify(bad));
});

await check("book name: isReviewSlug gives the same answer as isSafeSegment (the check of the other Monitor pages) on 40 names", () => {
  const names = ["ki_breath_full_clean", "left_foot_full", "100_practice_full", "paired-dataset", "a.b-c_d", "x", "", ".", "..", "...", "a..b", "../x", "a/b", "a\\b", "/etc", "x\u0000", " x", "x ", "has space", ".hidden", "-x", "_x", "x".repeat(300), "報告", "a%2fb", "a:b", "a\nb", "A", "0", "9abc", "a?b", "a#b", "a*b", "~x", "x~", "a,b", "a;b", "a+b", "a=b", "@x"];
  assert.equal(names.length, 40);
  for (const n of names) assert.equal(R.isReviewSlug(n), S.isSafeSegment(n), JSON.stringify(n));
  for (const nt of [undefined, null, 5, ["a"]]) assert.equal(R.isReviewSlug(nt), false, "a value that is no text is refused (the route parameter is always text)");
});

await check("paths: reviewDirOf and reviewFileOf give a path below <data>/book-store/<book>/review only; a bad book name or file name gives null; isBelow refuses a sibling folder", () => {
  const data = "/data";
  assert.equal(R.reviewDirOf(data, "ki_breath_full_clean"), "/data/book-store/ki_breath_full_clean/review");
  assert.equal(R.reviewFileOf(data, "ki_breath_full_clean", "report.md"), "/data/book-store/ki_breath_full_clean/review/report.md");
  for (const slug of ["..", "../x", "a/b", "", "a\\b", "x\u0000", ".hidden"]) {
    assert.equal(R.reviewDirOf(data, slug), null, JSON.stringify(slug));
    assert.equal(R.reviewFileOf(data, slug, "report.md"), null, JSON.stringify(slug));
  }
  for (const name of ["..", "../report.md", "/etc/passwd", "a/b.md", "x.txt", "", "report.md\u0000", "..\\x.md"]) assert.equal(R.reviewFileOf(data, "book", name), null, JSON.stringify(name));
  assert.equal(R.reviewDirOf("", "book"), null);
  assert.equal(R.isBelow("/a/review", "/a/review/x.md"), true);
  assert.equal(R.isBelow("/a/review", "/a/review2/x.md"), false);
  assert.equal(R.isBelow("/a/review", "/a/review"), false);
  assert.equal(R.isBelow("/a/review", "/a/x.md"), false);
  assert.equal(R.isBelow("/a/review", "/a/review/../x.md".replace("/../", "/../")), true, "isBelow expects real paths: it does not resolve dots, the loader calls realpath first");
});

await check("href, list order and size text: report.md has no ?file key; names are encoded; report.md comes first; MB with 2 decimals", () => {
  assert.equal(R.reviewHref("left_foot_full"), "/monitor/left_foot_full/review");
  assert.equal(R.reviewHref("left_foot_full", "report.md"), "/monitor/left_foot_full/review");
  assert.equal(R.reviewHref("left_foot_full", "stats.md"), "/monitor/left_foot_full/review?file=stats.md");
  assert.equal(R.reviewHref("a b", "x y.md"), "/monitor/a%20b/review?file=x%20y.md");
  assert.deepEqual(R.sortReviewNames(["stats2.md", "../x.md", "stats.md", "report.md", "semantic.md", "x.txt", "stats.md", "a/b.md"]), ["report.md", "semantic.md", "stats.md", "stats2.md"]);
  assert.equal(R.sizeMbText(12981), "0.01 MB");
  assert.equal(R.sizeMbText(26598), "0.03 MB");
  assert.equal(R.sizeMbText(2000), "under 0.01 MB");
  assert.equal(R.sizeMbText(2_500_000), "2.50 MB");
  assert.equal(R.sizeMbText(-1), "–");
  assert.equal(R.sizeMbText(Number.NaN), "–");
});

// ---------------------------------------------------------------- part 3: the loader on a made-up data folder

const { root, w } = await madeUpRoot("vw133-");
const HR = "has_review";
const REPORT = ["# Phase 4 review: \"Made-up Book\" (has_review)", "", "Run facts line one", "Run facts line two", "", "## 1. Facts", "", "- Level 0", "  - Level 1", "    - Level 2", "", "## 2. Numbers", "", "| Box | Count |", "|:----|------:|", "| QA_3 | 12 |", "| TS_0 | 7 |", "", "1. first step", "2. second step with `code`", "", "See [stats](?file=stats.md) and [site](https://example.com)."].join("\n") + "\n";
const STATS = ["## Stats", "", "| a | b |", "|---|---|", "| 1 | 2 |", ""].join("\n");
await w(`book-store/${HR}/review/report.md`, REPORT);
await w(`book-store/${HR}/review/stats.md`, STATS);
await w(`book-store/${HR}/review/semantic.md`, "## Semantic\n\nText <script>alert(1)</script>\n");
await w(`book-store/${HR}/review/stats2.md`, "## Stats two\n");
await w(`book-store/${HR}/review/notes.txt`, "not markdown");
await w(`book-store/${HR}/review/.hidden.md`, "hidden");
await w(`book-store/${HR}/review/UPPER.MD`, "upper");
await w(`book-store/${HR}/review/sub/inner.md`, "inside a sub folder");
await fs.mkdir(path.join(root, `book-store/${HR}/review/folder.md`), { recursive: true });
await w(`book-store/${HR}/status.json`, "{}");
await w("book-store/no_review/status.json", "{}");
await fs.mkdir(path.join(root, "book-store/empty_review/review"), { recursive: true });
await w("book-store/only_stats/review/stats.md", STATS);
await w("book-store/only_notes/review/notes.txt", "no md");
await fs.mkdir(path.join(root, "book-store/dir_report/review/report.md"), { recursive: true });
// links that leave the folder
await w("outside/secret.md", "SECRET-OUTSIDE");
await w("outside/review-dir/report.md", "SECRET-REVIEW-DIR");
await w("book-store/sym_file/status.json", "{}");
await fs.mkdir(path.join(root, "book-store/sym_file/review"), { recursive: true });
await fs.symlink(path.join(root, "outside/secret.md"), path.join(root, "book-store/sym_file/review/report.md"));
await fs.symlink(path.join(root, "outside/secret.md"), path.join(root, "book-store/sym_file/review/evil.md"));
await w("book-store/sym_dir/status.json", "{}");
await fs.symlink(path.join(root, "outside/review-dir"), path.join(root, "book-store/sym_dir/review"));
await fs.symlink(path.join(root, "outside/secret.md"), path.join(root, `book-store/${HR}/review/link.md`));
// a big file
await w("book-store/big_book/review/report.md", "x".repeat(R.REVIEW_MAX_BYTES + 1));
// titles (item-metadata/items.filled.jsonl)
await w("item-metadata/items.filled.jsonl", [{ item_id: HR, kind: "book", title_en: "Made-up Review Book", title_ja: "試験の本" }].map((r) => JSON.stringify(r)).join("\n") + "\n");
const before = await snapshot(root);

await check("list: only regular files that pass the name check, in the review folder only, report.md first; a folder named x.md, a link, UPPER.MD, .hidden.md, notes.txt and sub/ are left out", async () => {
  assert.deepEqual(await L.listReviewFiles(root, HR), ["report.md", "semantic.md", "stats.md", "stats2.md"]);
  assert.deepEqual(await L.listReviewFiles(root, "only_stats"), ["stats.md"]);
  for (const slug of ["no_review", "empty_review", "only_notes", "sym_dir", "missing_book", "..", "../has_review", "a/b", "", "has_review/review", "x\u0000"]) assert.deepEqual(await L.listReviewFiles(root, slug), [], JSON.stringify(slug));
  assert.deepEqual(await L.listReviewFiles(root, "dir_report"), [], "a folder named report.md is not a file");
  assert.deepEqual(await L.listReviewFiles(root, "sym_file"), [], "links are left out");
});

await check("button rule: bookHasReviewReport is true only for a regular review/report.md inside the review folder", async () => {
  assert.equal(await L.bookHasReviewReport(root, HR), true);
  assert.equal(await L.bookHasReviewReport(root, "big_book"), true);
  for (const slug of ["no_review", "empty_review", "only_stats", "only_notes", "dir_report", "sym_file", "sym_dir", "missing_book", "..", "../has_review", "a/b", "", "x\u0000"]) assert.equal(await L.bookHasReviewReport(root, slug), false, JSON.stringify(slug));
  assert.equal(await L.bookHasReviewReport("/definitely/not/here", HR), false);
});

await check("read: the text of a good file; stat facts; a refused or missing name gives missing; a link that leaves the folder gives missing; a big file is not read", async () => {
  const ok = await L.readReviewFile(root, HR, "report.md");
  assert.equal(ok.kind, "ok");
  assert.equal(ok.text, REPORT);
  assert.equal(ok.info.name, "report.md");
  assert.equal(ok.info.bytes, Buffer.byteLength(REPORT));
  assert.ok(ok.info.mtime > 1_700_000_000 && ok.info.mtime < 4_000_000_000);
  assert.ok(ok.info.file.startsWith(path.join(root, "book-store", HR, "review") + path.sep));
  const refused = ["..", "../report.md", "../../outside/secret.md", `../../../outside/secret.md`, "/etc/passwd", path.join(root, "outside/secret.md"), "a/b.md", "a\\b.md", "x.txt", "", ".md", "report.md\u0000", "report.md/", "sub/inner.md", "notes.txt", ".hidden.md", "UPPER.MD", "nothing.md", "folder.md", "link.md"];
  for (const name of refused) assert.deepEqual(await L.readReviewFile(root, HR, name), { kind: "missing" }, JSON.stringify(name));
  assert.deepEqual(await L.readReviewFile(root, "sym_file", "report.md"), { kind: "missing" });
  assert.deepEqual(await L.readReviewFile(root, "sym_file", "evil.md"), { kind: "missing" });
  assert.deepEqual(await L.readReviewFile(root, "sym_dir", "report.md"), { kind: "missing" });
  assert.deepEqual(await L.readReviewFile(root, "dir_report", "report.md"), { kind: "missing" });
  assert.deepEqual(await L.readReviewFile(root, "..", "report.md"), { kind: "missing" });
  assert.deepEqual(await L.readReviewFile(root, "../has_review", "report.md"), { kind: "missing" });
  assert.deepEqual(await L.readReviewFile(root, "no_review", "report.md"), { kind: "missing" });
  const big = await L.readReviewFile(root, "big_book", "report.md");
  assert.equal(big.kind, "too-large");
  assert.equal(big.info.bytes, R.REVIEW_MAX_BYTES + 1);
  assert.ok(!("text" in big));
  // the marker text of the files outside never shows in any result
  for (const slug of [HR, "sym_file", "sym_dir"]) for (const name of ["report.md", "link.md", "evil.md", "secret.md"]) assert.ok(!JSON.stringify(await L.readReviewFile(root, slug, name)).includes("SECRET"), `${slug}/${name}`);
});

await check("the loader writes nothing: the made-up folder is the same before and after (file, size, time)", async () => {
  assert.deepEqual(await snapshot(root), before);
});

// ---------------------------------------------------------------- part 4: the pages

const cfg = path.join(root, "..", "vw133-viewer.config.json");
const withConfig = async (monitor, fn) => {
  await fs.writeFile(cfg, JSON.stringify({ translatorDataDir: root, translatorConfigDir: path.join(root, "no-config"), monitor }));
  const old = process.env.VIEWER_CONFIG;
  process.env.VIEWER_CONFIG = cfg;
  try {
    return await fn();
  } finally {
    if (old === undefined) delete process.env.VIEWER_CONFIG;
    else process.env.VIEWER_CONFIG = old;
  }
};
const Slug = (await import("../app/monitor/[slug]/page.tsx")).default;
const ReviewPage = (await import("../app/monitor/[slug]/review/page.tsx")).default;
const detail = async (slug) => renderToStaticMarkup(await Slug({ params: Promise.resolve({ slug }) }));
const review = async (slug, q = {}) => renderToStaticMarkup(await ReviewPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(q) }));

await check("book page: the button 'Review report' opens /monitor/<book>/review when review/report.md exists; same look as the button 'Vector map'; inside the header, before the last error", async () => {
  await withConfig(true, async () => {
    const html = await detail(HR);
    const m = /<a data-review-link="true" href="([^"]+)" title="([^"]*)" class="([^"]*)">Review report<\/a>/.exec(html);
    assert.ok(m, "the button shows");
    assert.equal(m[1], "/monitor/has_review/review");
    assert.equal(m[3], "rounded border border-line bg-white px-3 py-1 text-sm font-medium text-foreground hover:bg-stone-50", "the look of the button 'Vector map'");
    assert.ok(html.indexOf('data-part="header"') < html.indexOf("data-review-link") && html.indexOf("data-review-link") < html.indexOf('part="last-error"'));
    assert.equal((html.match(/data-review-link/g) ?? []).length, 1);
    assert.ok(html.includes("Made-up Review Book"), "the book title still shows");
    // the other buttons of the header stay
    assert.ok(html.includes("data-book-detail=\"has_review\""));
  });
});

await check("book page: no button for a book with no review folder, an empty folder, no report.md, a folder named report.md, a link that leaves the folder; the page itself still shows", async () => {
  await withConfig(true, async () => {
    for (const slug of ["no_review", "empty_review", "only_stats", "only_notes", "dir_report", "sym_file", "sym_dir"]) {
      const html = await detail(slug);
      assert.ok(html.includes(`data-book-detail="${slug}"`), `${slug}: the page shows`);
      assert.ok(!html.includes("data-review-link") && !html.includes("Review report"), `${slug}: no button`);
    }
    await assert.rejects(Slug({ params: Promise.resolve({ slug: "../x" }) }), /notFound/);
    await assert.rejects(Slug({ params: Promise.resolve({ slug: "missing_book" }) }), /notFound/);
  });
  await withConfig(false, async () => {
    await assert.rejects(Slug({ params: Promise.resolve({ slug: HR }) }), /notFound/);
  });
});

await check("review page: report.md shows by default, with the title, the slug, the back link, the list of the other files, the file facts and the Markdown body", async () => {
  await withConfig(true, async () => {
    const html = await review(HR);
    onlyOwnMarkupPage(html);
    assert.ok(html.includes('data-review-page="has_review"') && html.includes("data-review-body") && html.includes("data-md-body"));
    const text = htmlText(html);
    assert.ok(text.includes("Review report: Made-up Review Book") && text.includes("has_review"), "title and slug (Q-A 3:17.4)");
    const back = /<a data-review-back="true"[^>]*href="\/monitor\/has_review"[^>]*>← Details of Made-up Review Book<\/a>/.exec(html);
    assert.ok(back, "the back link to the Details view");
    assert.match(text, /File report\.md ?, under 0\.01 MB, last changed 20\d\d-\d\d-\d\d \d\d:\d\d PST\./);
    // the files list: 4 files, report.md current, the others link with ?file=
    const nav = /<nav data-review-files="true"[^>]*>([\s\S]*?)<\/nav>/.exec(html);
    assert.ok(nav, "the list of files shows");
    const names = [...nav[1].matchAll(/data-review-file="([^"]+)"/g)].map((x) => x[1]);
    assert.deepEqual(names, ["report.md", "semantic.md", "stats.md", "stats2.md"]);
    assert.match(nav[1], /<a data-review-file="report\.md" aria-current="page"[^>]*href="\/monitor\/has_review\/review">report\.md<\/a>/);
    assert.ok(nav[1].includes('href="/monitor/has_review/review?file=stats.md"') && nav[1].includes('href="/monitor/has_review/review?file=semantic.md"'));
    assert.ok(!nav[1].includes("notes.txt") && !nav[1].includes("hidden") && !nav[1].includes("UPPER") && !nav[1].includes("inner") && !nav[1].includes("folder.md") && !nav[1].includes("link.md"));
    // the body: each form of the made-up report
    assert.equal(count(html, "table"), 1);
    assert.equal(count(html, "ol"), 1);
    assert.ok(count(html, "ul") === 3, "3 list levels");
    assert.ok(html.includes('href="?file=stats.md"') && html.includes('href="https://example.com"'));
    assert.ok(count(html, "h1") === 1, "one h1: the page title");
    assert.ok(!html.includes("SECRET"));
  });
});

/** Only the own tags and attributes of the pages (plus the Next link and the page frame attributes). */
function onlyOwnMarkupPage(html) {
  const tags = new Set([...ALLOWED_TAGS, "h1", "nav", "section", "article"]);
  for (const m of html.matchAll(/<\/?([a-zA-Z0-9]+)([^>]*)>/g)) assert.ok(tags.has(m[1].toLowerCase()), `tag <${m[1]}>`);
  assert.ok(!/<script/i.test(html));
}

await check("review page: ?file=stats.md shows that file with its table; a file with <script> shows the text, no tag; the current file is marked in the list", async () => {
  await withConfig(true, async () => {
    const stats = await review(HR, { file: "stats.md" });
    assert.equal(count(stats, "table"), 1);
    assert.match(htmlText(stats), /File stats\.md ?,/);
    assert.match(stats, /data-review-file="stats\.md" aria-current="page"/);
    assert.ok(!/data-review-file="report\.md"[^>]*aria-current/.test(stats));
    const sem = await review(HR, { file: "semantic.md" });
    assert.ok(sem.includes("&lt;script&gt;alert(1)&lt;/script&gt;") && !/<script/i.test(sem));
    onlyOwnMarkupPage(sem);
  });
});

await check("review page: ?file with .., a slash, a backslash, a NUL byte, no .md end, an empty value, or two values gives not found", async () => {
  await withConfig(true, async () => {
    const bad = ["../x.md", "../../outside/secret.md", "..", "/etc/passwd", "a/b.md", "a\\b.md", "x.txt", "", ".md", "x\u0000.md", "report.md\u0000", "..%2F..%2Fetc%2Fpasswd", "%2e%2e/x.md", ["report.md", "stats.md"], "notes.txt", ".hidden.md"];
    for (const f of bad) await assert.rejects(ReviewPage({ params: Promise.resolve({ slug: HR }), searchParams: Promise.resolve({ file: f }) }), /notFound/, JSON.stringify(f));
  });
});

await check("review page: a good name with no file shows a short line and the list of the files; folder.md, link.md and UPPER.MD are not files of the list", async () => {
  await withConfig(true, async () => {
    for (const f of ["nothing.md", "folder.md", "link.md"]) {
      const html = await review(HR, { file: f });
      assert.ok(html.includes("data-review-missing"), f);
      assert.ok(htmlText(html).includes(`There is no file ${f} in the review folder of this book.`), f);
      assert.ok(html.includes("data-review-files") && html.includes('data-review-file="report.md"'), f);
      assert.ok(!html.includes("data-review-body") && !html.includes("SECRET"), f);
    }
    // a book that has stats.md only: report.md is missing, the list shows, no button (see above)
    const only = await review("only_stats");
    assert.ok(only.includes("data-review-missing") && htmlText(only).includes("There is no file report.md") && htmlText(only).includes("Open one of the files above."));
    assert.ok(only.includes('data-review-file="stats.md"'));
    const stats = await review("only_stats", { file: "stats.md" });
    assert.ok(stats.includes("data-review-body") && count(stats, "table") === 1);
    // a big file shows a size line and no body
    const big = await review("big_book");
    assert.ok(big.includes("data-review-missing") && htmlText(big).includes("2.00 MB") && htmlText(big).includes("up to 2 MB"));
    assert.ok(!big.includes("data-review-body"));
  });
});

await check("review page: not found for a book with no review folder, an empty folder, no .md file, a link that leaves the folder, an unknown book, and a book name with .. or a slash; also with monitor off", async () => {
  await withConfig(true, async () => {
    for (const slug of ["no_review", "empty_review", "only_notes", "dir_report", "sym_file", "sym_dir", "missing_book", "../x", "../has_review", "a/b", "a\\b", "..", ".hidden", "has space", "x\u0000"]) {
      await assert.rejects(ReviewPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) }), /notFound/, JSON.stringify(slug));
    }
    // a refused file name is refused before any book is looked up
    await assert.rejects(ReviewPage({ params: Promise.resolve({ slug: "missing_book" }), searchParams: Promise.resolve({ file: "../x.md" }) }), /notFound/);
  });
  await withConfig(false, async () => {
    await assert.rejects(ReviewPage({ params: Promise.resolve({ slug: HR }), searchParams: Promise.resolve({}) }), /notFound/);
    await assert.rejects(ReviewPage({ params: Promise.resolve({ slug: HR }), searchParams: Promise.resolve({ file: "stats.md" }) }), /notFound/);
  });
});

await check("the pages wrote nothing: the made-up folder is the same before and after all page renders", async () => {
  assert.deepEqual(await snapshot(root), before);
});

await check("source: no dangerouslySetInnerHTML, no write, no network, no Markdown library, no e-mail address, requireMonitor before the data read, the old button stays", () => {
  const files = ["lib/markdown-lite.ts", "lib/review-rules.ts", "lib/review-load.ts", "components/MarkdownView.tsx", "app/monitor/[slug]/review/page.tsx"];
  for (const f of files) {
    const s = read(f);
    const code = s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/\s.*$/gm, ""); // a comment may name the banned word
    assert.ok(!/dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/.test(code), `${f}: raw HTML`);
    assert.ok(!/writeFile|appendFile|mkdir|unlink|rename\(|rmSync|rm\(|fetch\(|child_process|createWriteStream/.test(s), `${f}: write or network`);
    assert.ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(s), `${f}: e-mail`);
    assert.ok(!/gloss|rendering/i.test(s), `${f}: a banned project word`);
  }
  const pkg = JSON.parse(read("package.json"));
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  assert.ok(!deps.some((d) => /markdown|remark|rehype|micromark|marked|showdown|snarkdown|mdx|unified|commonmark|markdown-it|sanitize|dompurify/i.test(d)), `a Markdown library in package.json: ${deps.join(",")}`);
  const page = read("app/monitor/[slug]/review/page.tsx");
  assert.ok(page.indexOf("await requireMonitor()") >= 0 && page.indexOf("await requireMonitor()") < page.indexOf("await dataRoot()"));
  assert.ok(page.indexOf("pickReviewFile(") < page.indexOf("loadBookFresh(slug)") && page.indexOf("isSafeSegment(slug)") < page.indexOf("loadBookFresh(slug)"));
  const slugPage = read("app/monitor/[slug]/page.tsx");
  assert.ok(slugPage.indexOf("await requireMonitor()") < slugPage.indexOf("bookHasReviewReport(root, slug)"));
  assert.ok(slugPage.includes("vectorMapHref={hasMap ? vectorMapBookHref(slug) : null}") && slugPage.includes("reviewHref={hasReview ? reviewHref(slug) : null}"));
  const view = read("components/BookDetailView.tsx");
  assert.ok(view.includes("data-vector-map-link") && view.includes("data-review-link") && view.indexOf("data-vector-map-link") < view.indexOf("data-review-link"));
  assert.ok(!/review-load|node:fs/.test(view), "the client component does not import the file loader");
});

done();
