// Unit VW133 (Q-A 3:143.2 note, Q-A 3:144.4 row 3): a small Markdown reader for the review files of a book (`book-store/<book>/review/*.md`).
// Pure functions, no file access, no library, no HTML. The result is a tree of typed nodes. The component `components/MarkdownView.tsx` turns the tree into React elements,
// and React escapes every text. So a text such as `<script>` shows as text, and no HTML string is ever built here.
//
// What it reads (forms of the real review files, checked on 4 files of "Breathing: Raising the Power of Life", ki_breath_full_clean):
//   headings `#` to `######`, paragraphs, bullet lists (`-`, `*`, `+`) and numbered lists (`1.` and `1)`) with any nesting depth, tables (GFM pipe tables),
//   block quotes (`>`), fenced code (``` and ~~~), rules (`---`), and in the text: `code`, **bold**, *italic*, _italic_, [label](address), and a backslash before a mark.
// What it does not read: raw HTML (shows as text), images (`![x](y)` shows a link), reference links, footnotes, setext headings, indented code, task lists.
// Unit defaults (VW133):
//   - A line break inside a paragraph shows as a line break (the review files write one statement per line).
//   - A list item that holds only text shows with no extra space (a "tight" item), also when a blank line separates the items.
//   - A link with a scheme other than http or https, or with a control character, a backslash, or a start with `//`, shows as its own source text, not as a link.
//   - Nesting stops at depth 12 and a text line over 20,000 characters shows as plain text. This keeps a hostile file from using the server time.

export type Align = "left" | "right" | "center" | null;

export type Inline =
  | { t: "text"; v: string }
  | { t: "code"; v: string }
  | { t: "strong"; c: Inline[] }
  | { t: "em"; c: Inline[] }
  | { t: "link"; href: string; external: boolean; c: Inline[] };

export type Block =
  | { t: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; c: Inline[] }
  | { t: "para"; lines: Inline[][] }
  | { t: "list"; ordered: boolean; start: number; items: Block[][] }
  | { t: "table"; align: Align[]; head: Inline[][]; rows: Inline[][][] }
  | { t: "quote"; blocks: Block[] }
  | { t: "code"; lang: string; v: string }
  | { t: "hr" };

/** The deepest nesting of lists, quotes and emphasis that the reader follows. Deeper text shows as plain text. */
export const MAX_DEPTH = 12;
/** A text line (or table cell) over this length shows as plain text, with no mark read. */
export const MAX_INLINE_CHARS = 20000;

// ---------------------------------------------------------------- the address of a link

export interface SafeLink {
  href: string;
  /** True for an address with http or https. The page opens it in a new tab. */
  external: boolean;
}

/**
 * Unit VW133 (Q-A 3:144.4 row 3): "Links: allow only http, https and relative links; any other scheme (for example javascript:) renders as plain text."
 * Returns null for an address that the page must not link.
 *   - Empty, or any control character, space, or DEL inside: null (a browser strips a tab or a new line inside a scheme, so "java<tab>script:" would pass otherwise).
 *   - A scheme (letters, digits, + . -, then a colon): only http and https pass, in any letter case.
 *   - A start with "//" (an address on another host with no scheme), or any backslash (a browser reads "/\" as "//"): null.
 *   - Else the address is relative (for example "/monitor/x", "stats.md", "#top", "?file=a.md"): it passes.
 */
export function safeLink(url: string): SafeLink | null {
  const u = url.trim();
  if (u === "" || /[\u0000-\u0020\u007f]/.test(u)) return null;
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(u);
  if (scheme) {
    const s = scheme[1].toLowerCase();
    return s === "http" || s === "https" ? { href: u, external: true } : null;
  }
  if (u.startsWith("//") || u.includes("\\")) return null;
  return { href: u, external: false };
}

// ---------------------------------------------------------------- inline marks

const PUNCT = /[!-/:-@[-`{-~]/;
const SPACE = /\s/;
const WORD = /[\p{L}\p{N}]/u;

const text = (v: string): Inline => ({ t: "text", v });

// A budget for the scans of one text. A text with many unclosed marks (for example `*a *a *a ...`) makes each scan read to the end of the line,
// so the work grows with the square of the length. The budget stops that: when it is spent, the marks that are not read yet show as plain text.
// A real review file (0.01 to 0.03 MB) spends a small part of it. parseMarkdown sets the budget again at its start.
export const MAX_WORK = 3_000_000;
let work = 0;
let inDocument = false;

/** The length of the run of `ch` that starts at `i`. */
function runLength(s: string, i: number, ch: string): number {
  let n = 0;
  while (s[i + n] === ch) n++;
  return n;
}

/** The end (after the closing run) of a code span that opens at `i`, or -1. A closing run must have the same length as the opening run. */
function codeSpanEnd(s: string, i: number): number {
  const n = runLength(s, i, "`");
  let j = i + n;
  while (j < s.length) {
    const k = s.indexOf("`", j);
    work += (k < 0 ? s.length : k) - j + 1;
    if (k < 0 || work > MAX_WORK) return -1;
    const m = runLength(s, k, "`");
    if (m === n) return k + m;
    j = k + m;
  }
  return -1;
}

/** The text of a code span: one space at each end goes away when both ends have one and the text is not only spaces. */
function codeSpanText(raw: string): string {
  return raw.length > 2 && raw.startsWith(" ") && raw.endsWith(" ") && raw.trim() !== "" ? raw.slice(1, -1) : raw;
}

/** The index of the "]" that closes the "[" at `i`, or -1. It skips escaped marks, code spans and nested brackets. */
function labelEnd(s: string, i: number): number {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (++work > MAX_WORK) return -1;
    const ch = s[j];
    if (ch === "\\") j++;
    else if (ch === "`") {
      const e = codeSpanEnd(s, j);
      if (e > 0) j = e - 1;
      else j += runLength(s, j, "`") - 1;
    } else if (ch === "[") depth++;
    else if (ch === "]" && --depth === 0) return j;
  }
  return -1;
}

/** Read `(address "title")` at `i` (the "("). Returns the address and the index after the ")", or null. */
function linkTarget(s: string, i: number): { url: string; end: number } | null {
  let j = i + 1;
  while (s[j] === " ") j++;
  let url = "";
  if (s[j] === "<") {
    const e = s.indexOf(">", j);
    if (e < 0 || s.slice(j, e).includes("\n")) return null;
    url = s.slice(j + 1, e);
    j = e + 1;
  } else {
    let depth = 0;
    const from = j;
    for (; j < s.length; j++) {
      if (++work > MAX_WORK) return null;
      const ch = s[j];
      if (ch === "\\" && j + 1 < s.length) j++;
      else if (ch === "(") depth++;
      else if (ch === ")") {
        if (depth === 0) break;
        depth--;
      } else if (SPACE.test(ch)) break;
    }
    url = s.slice(from, j).replace(/\\([!-/:-@[-`{-~])/g, "$1");
  }
  while (s[j] === " ") j++;
  const q = s[j];
  if (q === '"' || q === "'" || q === "(") {
    const close = q === "(" ? ")" : q;
    const e = s.indexOf(close, j + 1);
    if (e < 0) return null;
    j = e + 1;
    while (s[j] === " ") j++;
  }
  return s[j] === ")" ? { url, end: j + 1 } : null;
}

/** Try bold, italic and bold italic that open at `i` (a run of 1 to 3 of "*" or "_"). Returns the node and the end index, or null. */
function emphasisAt(s: string, i: number, depth: number): { node: Inline; end: number } | null {
  const c = s[i];
  const k = runLength(s, i, c);
  if (k > 3) return null;
  const next = s[i + k];
  if (next === undefined || SPACE.test(next)) return null;
  // An "_" inside a word (snake_case such as ki_breath_full_clean or QA_3) is no mark.
  if (c === "_" && i > 0 && WORD.test(s[i - 1])) return null;
  for (let j = i + k; j < s.length; j++) {
    if (++work > MAX_WORK) return null;
    const ch = s[j];
    if (ch === "\\") j++;
    else if (ch === "`") {
      const e = codeSpanEnd(s, j);
      if (e > 0) j = e - 1;
      else j += runLength(s, j, "`") - 1;
    } else if (ch === c) {
      const m = runLength(s, j, c);
      const closes = m === k && j > i + k && !SPACE.test(s[j - 1]) && !(c === "_" && s[j + m] !== undefined && WORD.test(s[j + m]));
      if (closes) {
        const inner = parseInline(s.slice(i + k, j), depth + 1);
        const node: Inline = k === 1 ? { t: "em", c: inner } : k === 2 ? { t: "strong", c: inner } : { t: "strong", c: [{ t: "em", c: inner }] };
        return { node, end: j + m };
      }
      j += m - 1;
    }
  }
  return null;
}

/** Read the marks of one line of text. A text over MAX_INLINE_CHARS, or a nesting over MAX_DEPTH, gives one plain text node. */
export function parseInline(s: string, depth = 0): Inline[] {
  if (!inDocument && depth === 0) work = 0; // a call from outside parseMarkdown starts with a full budget
  if (s.length > MAX_INLINE_CHARS || depth > MAX_DEPTH) return s ? [text(s)] : [];
  const out: Inline[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push(text(buf));
    buf = "";
  };
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "\\" && i + 1 < s.length && PUNCT.test(s[i + 1])) {
      buf += s[i + 1];
      i += 2;
    } else if (ch === "`") {
      const e = codeSpanEnd(s, i);
      if (e > 0) {
        const n = runLength(s, i, "`");
        flush();
        out.push({ t: "code", v: codeSpanText(s.slice(i + n, e - n)) });
        i = e;
      } else {
        const n = runLength(s, i, "`");
        buf += s.slice(i, i + n);
        i += n;
      }
    } else if (ch === "[") {
      const close = labelEnd(s, i);
      const target = close > 0 && s[close + 1] === "(" ? linkTarget(s, close + 1) : null;
      if (close > 0 && target) {
        const safe = safeLink(target.url);
        if (safe) {
          flush();
          out.push({ t: "link", href: safe.href, external: safe.external, c: parseInline(s.slice(i + 1, close), depth + 1) });
        } else {
          // An address that the page must not link shows as its own source text.
          buf += s.slice(i, target.end);
        }
        i = target.end;
      } else {
        buf += ch;
        i++;
      }
    } else if (ch === "*" || ch === "_") {
      const k = runLength(s, i, ch);
      const e = emphasisAt(s, i, depth);
      if (e) {
        flush();
        out.push(e.node);
        i = e.end;
      } else {
        buf += s.slice(i, i + k);
        i += k;
      }
    } else {
      buf += ch;
      i++;
    }
  }
  flush();
  return out;
}

// ---------------------------------------------------------------- blocks

// The expressions below have no part that can match the same characters in two ways, and they use [\s\S] and not ".", so that a very long line
// (a line can be as long as the file, 2 MB) is read in a time that grows with its length and not with its square.
const BLANK = /^\s*$/;
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})([\s\S]*)$/;
const HEADING = /^ {0,3}(#{1,6})(?: ([\s\S]*))?$/;
const RULE = /^ {0,3}([-*_])(?:[ ]*\1){2,}[ ]*$/;
const QUOTE = /^ {0,3}>/;
const MARKER = /^( *)([-*+]|\d{1,9}[.)])(?: ([\s\S]*))?$/;
const DELIMITER_CELL = /^:?-+:?$/;

/** The opening fence of a code block: the run of marks, and the word after it (the language). A backtick fence has no backtick in its info text. */
function fenceOpen(line: string): { mark: string; lang: string } | null {
  const m = FENCE_OPEN.exec(line);
  if (!m) return null;
  if (m[1][0] === "`" && m[2].includes("`")) return null;
  return { mark: m[1], lang: (/^\s*(\S*)/.exec(m[2].slice(0, 200)) ?? ["", ""])[1].replace(/[^\w+#.-]/g, "") };
}
const isFence = (line: string): boolean => fenceOpen(line) !== null;

/** The text of a heading line without the closing hashes ("## B ##" gives "B"). A closing run of hashes counts only after a space. */
function headingText(rest: string): string {
  const t = rest.trim();
  let e = t.length;
  while (e > 0 && t[e - 1] === "#") e--;
  return e < t.length && (e === 0 || t[e - 1] === " ") ? t.slice(0, e).trim() : t;
}

const indentOf = (line: string): number => line.length - line.trimStart().length;

/** Split a table row into its cells. A "\|" is a pipe inside a cell. The pipes at the two ends are not cells. */
export function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && s[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (s[i] === "|") {
      cells.push(cur.trim());
      cur = "";
    } else cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
}

/** The alignments of a delimiter row such as `|---|:--:|--:|`, or null when the line is not a delimiter row. */
function delimiterAlign(line: string): Align[] | null {
  if (!line.includes("-") || !/^[\s|:-]+$/.test(line)) return null;
  const cells = splitRow(line);
  if (!cells.every((c) => DELIMITER_CELL.test(c))) return null;
  return cells.map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : null));
}

/** True when the line at `i` starts a table: a row with a pipe, then a delimiter row with the same number of cells. */
function startsTable(lines: string[], i: number): boolean {
  if (i + 1 >= lines.length || !lines[i].includes("|")) return false;
  const align = delimiterAlign(lines[i + 1]);
  return align !== null && align.length === splitRow(lines[i]).length;
}

/** True when the line at `i` starts a block that ends a paragraph. */
function interruptsParagraph(lines: string[], i: number): boolean {
  const line = lines[i];
  return BLANK.test(line) || isFence(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || MARKER.test(line) || startsTable(lines, i);
}

function parseTable(lines: string[], start: number): [Block, number] {
  const head = splitRow(lines[start]);
  const align = delimiterAlign(lines[start + 1]) ?? [];
  const n = head.length;
  const rows: Inline[][][] = [];
  let i = start + 2;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (BLANK.test(line) || !line.includes("|") || isFence(line) || HEADING.test(line) || QUOTE.test(line)) break;
    const cells = splitRow(line);
    while (cells.length < n) cells.push("");
    rows.push(cells.slice(0, n).map((c) => parseInline(c)));
  }
  return [{ t: "table", align, head: head.map((c) => parseInline(c)), rows }, i];
}

/**
 * Read one list that starts at `start`. The first item sets the base indent. An item with the same indent and the same kind of mark is the next item.
 * A line with more indent belongs to the item above it: text lines continue its text, a list line opens a nested list.
 * A line with less indent, or a mark of the other kind (bullet against number), ends the list.
 */
function parseList(lines: string[], start: number, depth: number): [Block, number] {
  const first = MARKER.exec(lines[start]) as RegExpExecArray;
  const base = first[1].length;
  const ordered = /\d/.test(first[2]);
  const items: Block[][] = [];
  let i = start;
  while (i < lines.length) {
    const m = MARKER.exec(lines[i]);
    if (!m || m[1].length !== base || /\d/.test(m[2]) !== ordered) break;
    const body: string[] = [(m[3] ?? "").trimStart()];
    i++;
    const tail: string[] = [];
    while (i < lines.length) {
      if (BLANK.test(lines[i])) {
        let j = i;
        while (j < lines.length && BLANK.test(lines[j])) j++;
        if (j < lines.length && indentOf(lines[j]) > base) {
          for (; i < j; i++) tail.push("");
          continue;
        }
        break;
      }
      if (indentOf(lines[i]) <= base) break;
      tail.push(lines[i]);
      i++;
    }
    // The nested lines lose the indent of the least indented one. A loop, not Math.min(...tail), because a spread of a very long array throws.
    let cut = Infinity;
    for (const l of tail) if (!BLANK.test(l)) cut = Math.min(cut, indentOf(l));
    for (const l of tail) body.push(Number.isFinite(cut) ? l.slice(Math.min(cut, indentOf(l))) : l);
    items.push(parseBlocks(body, depth + 1));
    // Blank lines, then another item of this list: the list goes on (a loose list). Any other line ends the list.
    if (i < lines.length && BLANK.test(lines[i])) {
      let at = i;
      while (at < lines.length && BLANK.test(lines[at])) at++;
      const mm = at < lines.length ? MARKER.exec(lines[at]) : null;
      if (mm && mm[1].length === base && /\d/.test(mm[2]) === ordered) i = at;
    }
  }
  const number = ordered ? Number.parseInt(first[2], 10) : 1;
  return [{ t: "list", ordered, start: Number.isFinite(number) ? number : 1, items }, i];
}

function parseBlocks(lines: string[], depth: number): Block[] {
  if (depth > MAX_DEPTH) {
    const plain = lines.filter((l) => !BLANK.test(l)).map((l) => [text(l.trim())]);
    return plain.length ? [{ t: "para", lines: plain }] : [];
  }
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (BLANK.test(line)) {
      i++;
      continue;
    }
    const fence = fenceOpen(line);
    if (fence) {
      const mark = fence.mark;
      const indent = indentOf(line);
      const body: string[] = [];
      const closing = new RegExp(`^ {0,3}${mark[0] === "`" ? "`" : "~"}{${mark.length},}\\s*$`);
      i++;
      while (i < lines.length && !closing.test(lines[i])) {
        body.push(lines[i].slice(Math.min(indent, indentOf(lines[i]))));
        i++;
      }
      i++; // the closing fence, or the end of the text
      out.push({ t: "code", lang: fence.lang, v: body.join("\n") });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      out.push({ t: "heading", level: heading[1].length as 1 | 2 | 3 | 4 | 5 | 6, c: parseInline(headingText(heading[2] ?? "")) });
      i++;
      continue;
    }
    if (RULE.test(line)) {
      out.push({ t: "hr" });
      i++;
      continue;
    }
    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) {
        body.push(lines[i].replace(/^ {0,3}> ?/, ""));
        i++;
      }
      out.push({ t: "quote", blocks: parseBlocks(body, depth + 1) });
      continue;
    }
    if (startsTable(lines, i)) {
      const [block, next] = parseTable(lines, i);
      out.push(block);
      i = next;
      continue;
    }
    if (MARKER.test(line)) {
      const [block, next] = parseList(lines, i, depth);
      out.push(block);
      i = next;
      continue;
    }
    const para: Inline[][] = [parseInline(line.trim())];
    i++;
    while (i < lines.length && !interruptsParagraph(lines, i)) {
      para.push(parseInline(lines[i].trim()));
      i++;
    }
    out.push({ t: "para", lines: para });
  }
  return out;
}

/** Read a whole Markdown text. A BOM and the line ends of Windows or old Mac are normalized. A NUL byte becomes U+FFFD. A leading tab counts as 4 spaces. */
export function parseMarkdown(source: string): Block[] {
  const lines = source
    .replace(/^\uFEFF/, "")
    .replace(/\0/g, "\uFFFD")
    .split(/\r\n|\r|\n/)
    .map((l) => l.replace(/^[ \t]+/, (ws) => ws.replace(/\t/g, "    ")));
  work = 0;
  inDocument = true;
  try {
    return parseBlocks(lines, 0);
  } finally {
    inDocument = false;
  }
}

/** The plain text of inline nodes. A test uses it to compare the text that a person reads. */
export function inlineText(nodes: Inline[]): string {
  return nodes.map((n) => (n.t === "text" || n.t === "code" ? n.v : inlineText(n.c))).join("");
}
