// Unit VW148 (Q-A 3:16.4): serve only the named blog files.
const FIGURES = new Set([
  "kendo-01-hero-panel.png",
  "kendo-02-overview.png",
  "kendo-03-pipeline.png",
  "kendo-04-forward.png",
  "kendo-05-backward.png",
  "kendo-06-phases.png",
  "kendo-07-example-p034.png",
]);

export function contentTypeFor(rel: string): string | null {
  switch (rel) {
    case "index.html": return "text/html; charset=utf-8";
    case "preview.css": return "text/css; charset=utf-8";
    case "grid.js": return "text/javascript; charset=utf-8";
  }
  const [folder, name, extra] = rel.split("/", 3);
  if (folder === "figures" && extra === undefined && FIGURES.has(name)) return "image/png";
  return null;
}

export const BLOG_RULE_LINE = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file:; style-src file:; script-src file:; base-uri 'none'; form-action 'none'">`;
const BLOG_POLICY = "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'";
const SERVED_RULE_LINE = `<meta http-equiv="Content-Security-Policy" content="${BLOG_POLICY}">`;

export const BLOG_RULE_ERROR = "The rule line of the blog page was not found exactly once.";

export function rewriteRuleLine(html: string): { ok: true; html: string } | { ok: false } {
  const first = html.indexOf(BLOG_RULE_LINE);
  if (first < 0 || html.indexOf(BLOG_RULE_LINE, first + BLOG_RULE_LINE.length) !== -1) return { ok: false };
  return { ok: true, html: html.replace(BLOG_RULE_LINE, SERVED_RULE_LINE) };
}

export const RESPONSE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

export const BLOG_DOCUMENT_CSP = `${BLOG_POLICY}; frame-ancestors 'self'`;
