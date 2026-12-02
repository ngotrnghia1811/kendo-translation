import { promises as fs } from "node:fs";
import { jsonResponse } from "@/lib/api";
import { loadPageImageConfig } from "@/lib/config";
import { guard, htvError, isResponse } from "@/lib/htv-api";
import { NO_ENGLISH_NOTE } from "@/lib/image-mode";
import { loadPageImageEnDir } from "@/lib/page-image-en";
import { PathError, resolveInside } from "@/lib/safe-path";

export const dynamic = "force-dynamic";

// English page picture (unit VW139, Q-A 3:173.2 and 3:174.2 to 3:174.6). GET /api/read/image-en/left_foot_full/p048
// Who: translators and admins only (the staff rule of /api/htv/*). No session gives 401. A reader account gives 403: readers never see the English picture.
//   A view-only link visitor gives 401 (no allowLink), because the visitor has no account.
// Which file: <VIEWER_PAGE_IMAGE_EN_DIR>/<slug>/<page>.webp, made by data/scripts/page-images-en/draw_english.py. A page with no file gives 404 and the page view shows the original and a note.
// Source "files" (this Mac) only. In signed mode (the hosted site) the folder is not there yet, so the answer is 404 (an owner step later, Q-A 3:174.6).
export async function GET(req: Request, ctx: { params: Promise<{ slug: string; page: string }> }) {
  try {
    const g = await guard(req, { mutating: false, staff: true });
    if (isResponse(g)) return g;
    const { slug, page } = await ctx.params;
    if (!/^[a-z0-9_]+$/.test(slug) || !/^p\d{3,4}$/.test(page)) return jsonResponse({ error: "Bad page ID." }, 400);
    if (loadPageImageConfig().source !== "files") return jsonResponse({ error: NO_ENGLISH_NOTE }, 404);

    let bytes: Buffer;
    try {
      bytes = await fs.readFile(await resolveInside(`${slug}/${page}.webp`, loadPageImageEnDir()));
    } catch (e) {
      if (e instanceof PathError) throw e;
      const code = (e as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "EISDIR" || code === "ENOTDIR") return jsonResponse({ error: NO_ENGLISH_NOTE }, 404);
      throw e;
    }
    // A short cache: the program can draw the page again after an edit, and the staff member wants to see the new picture soon.
    return new Response(new Uint8Array(bytes), { status: 200, headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=30" } });
  } catch (e) {
    return htvError(e);
  }
}
