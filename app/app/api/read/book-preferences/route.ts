import { jsonResponse } from "@/lib/api";
import { guard, htvError, isResponse, readBody } from "@/lib/htv-api";
import { canUseBookPreferences, isBookSort, type BookChange } from "@/lib/reader-pins";
import { contextForBookPreferences, saveBookPreferences } from "@/lib/reader-pins-pb";
import { isSafeSegment } from "@/lib/safe-path";

export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  try {
    const origin = req.headers.get("origin");
    const protocol = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || new URL(req.url).protocol.slice(0, -1);
    if (!origin || !origin.startsWith(`${protocol}://`)) return jsonResponse({ error: "Foreign origin." }, 403);
    const s = await guard(req, { mutating: true });
    if (isResponse(s)) return s;
    if (!canUseBookPreferences(s)) return jsonResponse({ error: "Your account cannot change the book list." }, 403);
    const body = await readBody(req);
    const keys = Object.keys(body).length;
    let change: BookChange;
    if (keys === 1 && isBookSort(body.sort)) change = { sort: body.sort };
    else if (keys === 2 && typeof body.itemId === "string" && body.itemId.length <= 200 && isSafeSegment(body.itemId) && typeof body.pinned === "boolean") {
      change = { itemId: body.itemId, pinned: body.pinned };
    } else return jsonResponse({ error: "Send a valid book ID or sort choice." }, 400);
    await saveBookPreferences(await contextForBookPreferences(s.token), s.user.id, change);
    return jsonResponse({ ok: true });
  } catch (e) {
    return htvError(e);
  }
}
