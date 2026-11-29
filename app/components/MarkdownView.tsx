import type { ReactNode } from "react";
import { safeLink, type Align, type Block, type Inline } from "@/lib/markdown-lite";

// Unit VW133 (Q-A 3:143.2 note, Q-A 3:144.4 row 3): the nodes of lib/markdown-lite.ts as React elements. No HTML string, no dangerouslySetInnerHTML:
// React escapes every text, so a file that holds `<script>` shows the characters, and a link is an <a> that this file builds from an address that safeLink passed.
// Colors: Tailwind classes that the themes already map (text-muted, border-line, bg-stone-50, bg-stone-100). No fixed color, so the 5 themes work.
// A text inside a table cell, a list item or a quote has the same marks as a paragraph.

function Inlines({ nodes }: { nodes: Inline[] }): ReactNode {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case "text":
            return n.v;
          case "code":
            return (
              <code key={i} className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[0.9em] break-words">
                {n.v}
              </code>
            );
          case "strong":
            return (
              <strong key={i} className="font-semibold">
                <Inlines nodes={n.c} />
              </strong>
            );
          case "em":
            return (
              <em key={i}>
                <Inlines nodes={n.c} />
              </em>
            );
          case "link": {
            // The check runs again here (defense in depth): a node with an address that safeLink refuses shows its label as text.
            const safe = safeLink(n.href);
            if (!safe) return <Inlines key={i} nodes={n.c} />;
            return (
              <a key={i} href={safe.href} {...(safe.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="text-title underline underline-offset-2 hover:opacity-80">
                <Inlines nodes={n.c} />
              </a>
            );
          }
        }
      })}
    </>
  );
}

const ALIGN: Record<Exclude<Align, null>, string> = { left: "text-left", right: "text-right", center: "text-center" };

const HEADING_CLASS: Record<number, string> = {
  1: "mt-2 mb-3 text-xl font-semibold",
  2: "mt-7 mb-2 border-b border-line pb-1 text-lg font-semibold",
  3: "mt-5 mb-2 text-base font-semibold",
  4: "mt-4 mb-1 text-sm font-semibold",
  5: "mt-3 mb-1 text-sm font-semibold",
  6: "mt-3 mb-1 text-sm font-medium text-muted",
};

/** A heading `#` is written as <h2>, because the page title above the report is the <h1>. A level 6 heading stays <h6>. */
function Heading({ level, nodes }: { level: number; nodes: Inline[] }): ReactNode {
  const Tag = `h${Math.min(level + 1, 6)}` as "h2" | "h3" | "h4" | "h5" | "h6";
  return (
    <Tag data-md-heading={level} className={HEADING_CLASS[level]}>
      <Inlines nodes={nodes} />
    </Tag>
  );
}

function Blocks({ blocks, tight = false }: { blocks: Block[]; tight?: boolean }): ReactNode {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.t) {
          case "heading":
            return <Heading key={i} level={b.level} nodes={b.c} />;
          case "para":
            return (
              <p key={i} data-md-para className={tight ? "my-0 leading-relaxed" : "my-2 leading-relaxed"}>
                {b.lines.map((line, j) => (
                  <span key={j}>
                    {j > 0 ? <br /> : null}
                    <Inlines nodes={line} />
                  </span>
                ))}
              </p>
            );
          case "list": {
            const Tag = b.ordered ? "ol" : "ul";
            return (
              <Tag key={i} data-md-list={b.ordered ? "ordered" : "bullet"} {...(b.ordered ? { start: b.start } : {})} className={`${b.ordered ? "list-decimal" : "list-disc"} my-1 pl-6 marker:text-muted`}>
                {b.items.map((item, j) => (
                  <li key={j} className="my-0.5 pl-1">
                    <Blocks blocks={item} tight />
                  </li>
                ))}
              </Tag>
            );
          }
          case "table":
            return (
              // The table scrolls sideways inside its own box, so a wide table never widens the page (390 px).
              <div key={i} data-md-table className="my-3 overflow-x-auto rounded border border-line">
                <table className="w-full min-w-[36rem] border-collapse text-sm">
                  <thead className="bg-stone-100">
                    <tr>
                      {b.head.map((cell, j) => (
                        <th key={j} scope="col" className={`px-3 py-1.5 align-bottom font-semibold ${ALIGN[b.align[j] ?? "left"]}`}>
                          <Inlines nodes={cell} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, r) => (
                      <tr key={r} className="border-t border-line">
                        {row.map((cell, j) => (
                          <td key={j} className={`px-3 py-1.5 align-top tabular-nums ${ALIGN[b.align[j] ?? "left"]}`}>
                            <Inlines nodes={cell} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "quote":
            return (
              <blockquote key={i} data-md-quote className="my-2 border-l-4 border-line pl-3 text-muted">
                <Blocks blocks={b.blocks} />
              </blockquote>
            );
          case "code":
            return (
              <pre key={i} data-md-code className="my-2 overflow-x-auto rounded border border-line bg-stone-100 p-3 text-sm">
                <code className="font-mono">{b.v}</code>
              </pre>
            );
          case "hr":
            return <hr key={i} className="my-5 border-line" />;
        }
      })}
    </>
  );
}

/** The body of one Markdown file. `blocks` come from parseMarkdown. */
export default function MarkdownView({ blocks }: { blocks: Block[] }) {
  return (
    <div data-md-body className="max-w-4xl text-sm break-words">
      <Blocks blocks={blocks} />
    </div>
  );
}
