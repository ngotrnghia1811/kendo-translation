import { jsonResponse } from "@/lib/api";
import { isBookFlag } from "@/lib/book-flags";
import { guard, htvError, isResponse, readBody } from "@/lib/htv-api";
import { bookFlagStateOf, catalogInfo, saveBookFlag } from "@/lib/pb";
import { isSafeSegment } from "@/lib/safe-path";

export const dynamic = "force-dynamic";

// GET ?book=<slug> reads the flags. PUT { book, flag, value } changes one flag.
// Both verbs require Admin. The change is disabled in View as.
export async function GET(req: Request) {
  try {
    const g = await guard(req, { mutating: false, admin: true });
    if (isResponse(g)) return g;
    const book = new URL(req.url).searchParams.get("book");
    if (!book || !isSafeSegment(book)) return jsonResponse({ error: "Bad book name." }, 400);
    if ((await catalogInfo(g.token, book)).get(book)?.kind !== "book") return jsonResponse({ error: "Book not found." }, 404);
    return jsonResponse(await bookFlagStateOf(g.token, book));
  } catch (e) {
    return htvError(e);
  }
}

export async function PUT(req: Request) {
  try {
    const g = await guard(req, { mutating: true, admin: true });
    if (isResponse(g)) return g;
    const { book, flag, value } = await readBody(req);
    if (typeof book !== "string" || !isSafeSegment(book) || !isBookFlag(flag) || typeof value !== "boolean") {
      return jsonResponse({ error: "Send a book name, one flag and a true or false value." }, 400);
    }
    if ((await catalogInfo(g.token, book)).get(book)?.kind !== "book") return jsonResponse({ error: "Book not found." }, 404);
    return jsonResponse(await saveBookFlag(g.token, book, flag, value, g.user.id));
  } catch (e) {
    return htvError(e);
  }
}
