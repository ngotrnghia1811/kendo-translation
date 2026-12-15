import { promises as fs } from "node:fs";
import { jsonResponse } from "@/lib/api";
import { loadPageImageConfig } from "@/lib/config";
import { guardReader, htvError, isResponse } from "@/lib/htv-api";
import { idDigits } from "@/lib/htv-books";
import { NO_ENGLISH_NOTE } from "@/lib/image-mode";
import { loadPageImageEnDir } from "@/lib/page-image-en";
import { signedPageImageLink } from "@/lib/page-image-link";
import { catalogInfo } from "@/lib/pb";
import { PathError, resolveInside } from "@/lib/safe-path";

export const dynamic = "force-dynamic";

// English page picture (VW177, Q-A 5:33.2). Access and page IDs follow the original route.
// Files mode reads <VIEWER_PAGE_IMAGE_EN_DIR>/<slug>/<page>.webp.
// Signed mode sends a link to <slug>_en/<page>.webp in PocketBase.
export async function GET(req: Request, ctx: { params: Promise<{ slug: string; page: string }> }) {
  try {
    const g = await guardReader(req, { mutating: false, allowLink: true });
    if (isResponse(g)) return g;
    const { slug, page } = await ctx.params;
    if (!/^[a-z0-9_]+$/.test(slug) || !/^p\d{3,4}$/.test(page)) return jsonResponse({ error: "Bad page ID." }, 400);
    const cfg = loadPageImageConfig();
    const info = (await catalogInfo(g.token, slug)).get(slug);
    const pages = info?.pages ?? 0;
    const n = parseInt(page.slice(1), 10);
    if (info?.kind === "web-article" || pages === 0 || n < 1 || n > pages || page.length - 1 !== idDigits(pages)) return jsonResponse({ error: NO_ENGLISH_NOTE }, 404);

    if (cfg.source === "signed") return signedPageImageLink(cfg, `${slug}_en`, page);

    let bytes: Buffer;
    try {
      bytes = await fs.readFile(await resolveInside(`${slug}/${page}.webp`, loadPageImageEnDir()));
    } catch (e) {
      if (e instanceof PathError) throw e;
      const code = (e as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "EISDIR" || code === "ENOTDIR") return jsonResponse({ error: NO_ENGLISH_NOTE }, 404);
      throw e;
    }
    // A short cache lets the viewer see a new picture soon after an edit.
    return new Response(new Uint8Array(bytes), { status: 200, headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=30" } });
  } catch (e) {
    return htvError(e);
  }
}
