import Link from "next/link";
import { PST_OFFSET_S } from "@/lib/pst";
import { isSafePagePath } from "@/lib/visual-issue-rules";
import { HlCount, HlTimeText } from "./HlSpan";

// Unit VW153 (Q-A 3:29.7): both cards show the same metadata in one paragraph.
function exactPst(created: string): string {
  const utc = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(created) ? created.replace(" ", "T") : created;
  if (!utc.endsWith("Z")) return "";
  const ms = Date.parse(utc);
  return Number.isFinite(ms) ? `${new Date(ms - PST_OFFSET_S * 1000).toISOString().slice(0, 23).replace("T", " ")} PST` : "";
}

export default function IssueMeta({ sender, role, linkName, view, created, oldTime, page, label, width, theme, local }: {
  sender: string; role?: string; linkName?: string; view?: string; created: string; oldTime?: string;
  page: string; label: string; width: number; theme: string; local?: boolean;
}) {
  const time = exactPst(created) || oldTime || "(no time)";
  const widthText = width > 0 ? `${width} px` : "unknown";
  return (
    <p className="mt-2 break-words text-muted" data-issue-meta>
      {role === "link visitor" ? `Sent by Link: ${linkName || "(no name)"} (${role}).` : `Sent by ${sender}${role ? ` (${role})` : ""}.`}
      {view ? <span data-issue-view> Viewed as {view}.</span> : null}
      {" "}Sent <span data-issue-time>{local ? <HlTimeText text={time} /> : time}</span>.
      <span data-issue-page>
        {" "}Page: {isSafePagePath(page) ? (
          <Link href={page} className="text-accent underline" title={page}>{label === page ? page : `${label} (${page})`}</Link>
        ) : <span>{page || "(unknown)"}</span>}.
      </span>
      {" "}Screen width {local && width > 0 ? <HlCount>{widthText}</HlCount> : widthText}. Theme {theme || "unknown"}.
    </p>
  );
}
