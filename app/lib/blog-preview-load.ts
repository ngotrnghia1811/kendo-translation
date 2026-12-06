import "server-only";
import { constants, promises as fs } from "node:fs";
import path from "node:path";
import { BLOG_RULE_ERROR, contentTypeFor, rewriteRuleLine } from "./blog-preview";

const MAX_BYTES = 8 * 1024 * 1024;

async function realBlogFolder(dir: string): Promise<string> {
  const root = await fs.realpath(dir);
  if (root === path.parse(root).root || !(await fs.stat(root)).isDirectory()) throw new Error("Invalid blog folder.");
  return root;
}

export async function readBlogFile(dir: string, rel: string): Promise<
  { ok: true; bytes: Uint8Array<ArrayBuffer>; contentType: string } | { ok: false; status: 404 | 500 }
> {
  const contentType = contentTypeFor(rel);
  if (!contentType) return { ok: false, status: 404 };

  try {
    const root = await realBlogFolder(dir);
    const real = await fs.realpath(path.join(root, rel));
    if (!real.startsWith(root + path.sep) || path.relative(root, real) !== rel) return { ok: false, status: 404 };

    const file = await fs.open(real, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > MAX_BYTES) return { ok: false, status: 404 };
      const buffer = Buffer.alloc(stat.size + 1);
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, null);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      if (offset !== stat.size) return { ok: false, status: 404 };
      let bytes = buffer.subarray(0, offset);
      if (rel === "index.html") {
        // Latin-1 keeps every byte outside the ASCII rule line intact.
        const rewritten = rewriteRuleLine(bytes.toString("latin1"));
        if (!rewritten.ok) return { ok: false, status: 500 };
        bytes = Buffer.from(rewritten.html, "latin1");
      }
      return { ok: true, bytes, contentType };
    } finally {
      await file.close();
    }
  } catch {
    return { ok: false, status: 404 };
  }
}

export async function checkBlogFolder(dir: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  let root: string;
  try {
    root = await realBlogFolder(dir);
  } catch {
    return { ok: false, reason: "The blog folder was not found." };
  }
  const index = await readBlogFile(root, "index.html");
  if (index.ok) return { ok: true };
  return { ok: false, reason: index.status === 500 ? BLOG_RULE_ERROR : "index.html is missing or cannot be read." };
}
