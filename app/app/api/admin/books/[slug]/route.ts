import { jsonResponse } from "@/lib/api";
import { loadBookDetailCached } from "@/lib/book-detail-cache";
import type { BookRunRow, LastError } from "@/lib/book-detail-rules";
import { progressText } from "@/lib/book-status-rules";
import { guard, htvError, isResponse } from "@/lib/htv-api";
import { monitorOffResponse } from "@/lib/monitor";
import { isSafeSegment } from "@/lib/safe-path";

export const dynamic = "force-dynamic";

export interface AdminBookDetail {
  pagesDone: string;
  pageTime: string;
  lastError: LastError | null;
  runs: BookRunRow[];
}

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const off = await monitorOffResponse();
  if (off) return off;
  try {
    const session = await guard(req, { mutating: false, admin: true });
    if (isResponse(session)) return session;
    const { slug } = await params;
    if (!isSafeSegment(slug)) return jsonResponse({ error: "Bad book name." }, 400);
    const detail = await loadBookDetailCached(slug);
    if (!detail) return jsonResponse({ error: "Book not found." }, 404);
    const { row, lastError, runs } = detail;
    return jsonResponse({
      pagesDone: progressText(row),
      pageTime: row.minutes === null ? "–" : `${row.minutes} min`,
      lastError: lastError ? { text: lastError.text, epoch: lastError.epoch, file: lastError.file } : null,
      runs,
    } satisfies AdminBookDetail);
  } catch (error) {
    return htvError(error);
  }
}
