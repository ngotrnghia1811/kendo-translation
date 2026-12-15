import { createHmac } from "node:crypto";

const LINK_SECONDS = 600;

export function signedPageImageLink(cfg: { url: string; key: string }, slug: string, page: string): Response {
  const file = `${slug}/${page}.webp`;
  const exp = Math.floor(Date.now() / 1000) + LINK_SECONDS;
  const sig = createHmac("sha256", cfg.key).update(`${file}:${exp}`).digest("hex");
  return new Response(null, {
    status: 302,
    headers: { Location: `${cfg.url}/${file}?exp=${exp}&sig=${sig}`, "Cache-Control": "private, no-store" },
  });
}
