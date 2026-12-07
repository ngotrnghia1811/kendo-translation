import "server-only";
import { loadConfig } from "./config";
import type { Session } from "./htv-session";
import { PbError, q } from "./pb";
import type { PbCtx } from "./profile-pb";
import { canUseBookPreferences, isBookSort, type BookChange, type BookPreferences } from "./reader-pins";

const PINS = "/api/collections/reader_pins/records";
const SETTINGS = "/api/collections/user_settings/records";
const SAVE_FAILED = "The book list change was not saved. Try again.";
const PAGE_SIZE = 100;

type Records = { items: { id: string; item_id?: string; book_sort?: unknown }[]; totalPages: number };

async function call(c: PbCtx, method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json", Authorization: c.token };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  try {
    return await (c.fetchFn ?? fetch)(c.baseUrl + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
  } catch {
    throw new PbError(503, SAVE_FAILED);
  }
}

async function records(c: PbCtx, path: string, params: Record<string, string>): Promise<Records> {
  const r = await call(c, "GET", `${path}?${new URLSearchParams(params)}`);
  if (!r.ok) throw new PbError(r.status, SAVE_FAILED);
  return r.json() as Promise<Records>;
}

const own = (userId: string) => `user=${q(userId)}`;

export async function contextForBookPreferences(token: string): Promise<PbCtx> {
  return { baseUrl: (await loadConfig()).pocketbaseUrl, token };
}

export async function readBookPreferences(c: PbCtx, userId: string): Promise<BookPreferences> {
  const first = records(c, PINS, { filter: own(userId), fields: "item_id", page: "1", perPage: String(PAGE_SIZE), sort: "item_id" });
  const settings = records(c, SETTINGS, { filter: own(userId), fields: "book_sort", perPage: "1" });
  const [page, saved] = await Promise.all([first, settings]);
  const items = [...page.items];
  for (let p = 2; p <= page.totalPages; p++) {
    const next = await records(c, PINS, { filter: own(userId), fields: "item_id", page: String(p), perPage: String(PAGE_SIZE), sort: "item_id" });
    items.push(...next.items);
  }
  const sort = saved.items[0]?.book_sort;
  return { pins: items.flatMap((item) => typeof item.item_id === "string" ? [item.item_id] : []), sort: isBookSort(sort) ? sort : "default" };
}

export async function loadBookPreferences(session: Session | null): Promise<BookPreferences | null> {
  if (!session || !canUseBookPreferences(session)) return null;
  try {
    return await readBookPreferences(await contextForBookPreferences(session.token), session.user.id);
  } catch {
    return null;
  }
}

export async function saveBookPreferences(c: PbCtx, userId: string, change: BookChange): Promise<void> {
  if ("sort" in change) {
    const find = async () => (await records(c, SETTINGS, { filter: own(userId), fields: "id", perPage: "1" })).items[0]?.id;
    const patch = (id: string) => call(c, "PATCH", `${SETTINGS}/${encodeURIComponent(id)}`, { book_sort: change.sort });
    let id = await find();
    let r = id ? await patch(id) : await call(c, "POST", SETTINGS, { user: userId, book_sort: change.sort });
    // Another setting can create the account record just before this create.
    if (!id && r.status === 400 && (id = await find())) r = await patch(id);
    if (!r.ok) throw new PbError(r.status, SAVE_FAILED);
    return;
  }
  const { itemId, pinned } = change;
  const find = async () => (await records(c, PINS, { filter: `${own(userId)} && item_id=${q(itemId)}`, fields: "id", perPage: "1" })).items[0]?.id;
  const id = await find();
  if (pinned === !!id) return;
  const r = pinned
    ? await call(c, "POST", PINS, { user: userId, item_id: itemId })
    : await call(c, "DELETE", `${PINS}/${encodeURIComponent(id!)}`);
  if (r.ok || (!pinned && r.status === 404) || (pinned && r.status === 400 && await find())) return;
  throw new PbError(r.status, SAVE_FAILED);
}
