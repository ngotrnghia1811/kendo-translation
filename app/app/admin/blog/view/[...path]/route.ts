import { BLOG_DOCUMENT_CSP, BLOG_RULE_ERROR, RESPONSE_HEADERS } from "@/lib/blog-preview";
import { readBlogFile } from "@/lib/blog-preview-load";
import { loadConfig } from "@/lib/config";
import { guard, isResponse } from "@/lib/htv-api";
import { monitorOffResponse } from "@/lib/monitor";

function reply(body: string | Uint8Array<ArrayBuffer>, status: number, contentType = "text/plain; charset=utf-8") {
  return new Response(body, {
    status,
    headers: {
      ...RESPONSE_HEADERS,
      "Content-Type": contentType,
      ...(contentType.startsWith("text/html") ? { "Content-Security-Policy": BLOG_DOCUMENT_CSP } : {}),
    },
  });
}

// Unit VW148 (Q-A 3:16.2, 3:16.4): guard the live files before a disk read.
export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  try {
    const off = await monitorOffResponse();
    if (off) return off;
    const session = await guard(req, { mutating: false, admin: true });
    if (isResponse(session)) return session;
    const { blogPreviewDir } = await loadConfig();
    const { path } = await params;
    const rel = path.join("/");
    if (!blogPreviewDir || path.some((s) => !s || s.includes("/")) || new URL(req.url).pathname !== `/admin/blog/view/${rel}`) {
      return reply("Not found.", 404);
    }
    const result = await readBlogFile(blogPreviewDir, rel);
    if (!result.ok) return reply(result.status === 500 ? BLOG_RULE_ERROR : "Not found.", result.status);
    return reply(result.bytes, 200, result.contentType);
  } catch {
    return reply("The blog preview is not available.", 500);
  }
}
