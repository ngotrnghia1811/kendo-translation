import type { Metadata } from "next";
import { checkBlogFolder } from "@/lib/blog-preview-load";
import { loadConfig } from "@/lib/config";
import { requireAdmin } from "@/lib/htv-session";
import { requireMonitor } from "@/lib/monitor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Blog preview" };

// Unit VW148 (Q-A 3:16.2, 3:16.3): show the preview in a frame under the Viewer top band.
export default async function BlogPreviewPage() {
  await requireMonitor();
  const session = await requireAdmin("/admin/blog");
  if ("down" in session) return <p role="alert" className="text-red-700">{session.down}</p>;

  const { blogPreviewDir } = await loadConfig();
  const folder = blogPreviewDir ? await checkBlogFolder(blogPreviewDir) : { ok: false, reason: "The blog folder is not set in the Viewer configuration." };
  return (
    <section>
      <h1 className="mb-2 text-2xl font-semibold">Blog preview</h1>
      <p className="text-muted">Local preview of the MAC-RAG blog. It is not published. This Mac only.</p>
      <p className="mb-4 mt-1 text-sm text-muted">The files come live from the blog folder.</p>
      {folder.ok ? (
        <iframe
          src="/admin/blog/view/index.html"
          title="MAC-RAG blog preview"
          sandbox="allow-scripts allow-same-origin"
          className="h-[calc(100vh-14rem)] min-h-[32rem] w-full rounded border border-line bg-white"
        />
      ) : <p role="alert" className="text-red-700">{folder.reason}</p>}
    </section>
  );
}
