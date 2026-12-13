import type { Role } from "./htv-types";
import { LINK_ADMIN_PATH } from "./view-link";
import { withWaitingCount } from "./waiting-readers-rules";

/*
 * Unit VW144 step a (plan item P73; owner visual issue c5gnturf5v60pbu of 2026-12-03 11:07 PST: "There should be 3 buttons (Reader - Translator - Admin)",
 * "Move all admin button into `admin`", "remove `human-translave-view` (all other page name too)"; Q-A 3:191.5 rows S1 to S6, Q-A 3:192.2 "Both" (Admin menu AND an /admin page),
 * Q-A 3:192.3 rows R1 to R4). The pure rules of the top band: which role buttons a person sees, what the Admin menu holds, which button is open, the name on the name button.
 * No React and no browser here, so that a plain test can check every rule. The components (Nav, BandRoles, BandUser, BandMenu) draw what these rules say.
 */

/** What the layout tells the top band about the person. No token. The e-mail address is the same text that the Reader bar got as a prop before VW144. */
export interface BandInfo {
  signedIn: boolean;
  /** The role that the pages act as (the view role in a view of an admin). */
  role: Role | null;
  name: string;
  email: string;
  approved: boolean;
  /** A visitor of a view-only link (unit VW120): no account, no name. */
  link: boolean;
  /** Unit VW166 (Q-A 5:1.6): the number of readers that wait for approval. Set for a real admin only. null = not read. Missing = old callers. */
  waitingReaders?: number | null;
}

export const BAND_SIGNED_OUT: BandInfo = { signedIn: false, role: null, name: "", email: "", approved: false, link: false };

export type RoleKey = "reader" | "translator" | "admin";
export interface RoleButton {
  key: RoleKey;
  label: string;
  /** The page of the button. The Admin button opens the Admin menu, and the first line of that menu goes to this page (Q-A 3:192.2 "Both"). */
  href: string;
}

export const ROLE_BUTTONS: readonly RoleButton[] = [
  { key: "reader", label: "Reader", href: "/read" },
  { key: "translator", label: "Translator", href: "/translate" },
  { key: "admin", label: "Admin", href: "/admin" },
];

/** Q-A 3:191.5 row S2 with the role words of the owner: a reader sees Reader. A translator sees Reader and Translator. An admin sees all 3. A visitor of a view-only link sees Reader. A signed-out person sees none. */
export function roleButtonsFor(info: Pick<BandInfo, "signedIn" | "role" | "link">): RoleButton[] {
  if (info.link) return [ROLE_BUTTONS[0]];
  if (!info.signedIn || !info.role) return [];
  if (info.role === "admin") return [...ROLE_BUTTONS];
  if (info.role === "translator") return ROLE_BUTTONS.slice(0, 2).map((b) => ({ ...b }));
  return [ROLE_BUTTONS[0]];
}

export interface MenuItem {
  href: string;
  label: string;
}
export interface MenuGroup {
  /** null = a group with no heading. */
  title: string | null;
  items: MenuItem[];
}

export const ADMIN_HOME: MenuItem = { href: "/admin", label: "Admin home" };

/** The 4 admin pages that sat in the second bar before VW144 (Readers, Human versions, Visual issues, Links). */
export const ADMIN_ITEMS: readonly MenuItem[] = [
  { href: "/admin/readers", label: "Readers" },
  { href: "/admin/versions", label: "Human versions" },
  { href: "/admin/issues", label: "Visual issues" },
  { href: LINK_ADMIN_PATH, label: "Links" },
];

/** The text of a card on the page /admin (Q-A 3:192.2 "Both": a card per item). The words come from the headings of the 4 pages (app/admin/<page>/page.tsx). */
export const ADMIN_CARD_TEXT: Record<string, string> = {
  "/admin/readers": "The accounts: who can sign in and which role each one has.",
  "/admin/versions": "Human versions and page checks.",
  "/admin/issues": "The visual issues that people sent with a picture and a comment.",
  [LINK_ADMIN_PATH]: "View-only links for a visitor with no account.",
};

/** The 6 Monitor tabs of this Mac (Nav.tsx before VW144 had 7: the 7th, "Human translation", is now the Translator button, Q-A 3:192.3 row R3). */
export const MONITOR_ITEMS: readonly MenuItem[] = [
  { href: "/", label: "Monitor dashboard" },
  { href: "/runs", label: "Lists" },
  { href: "/books", label: "Books" },
  { href: "/settings/run", label: "Run settings" },
  { href: "/json", label: "JSON viewer" },
  { href: "/monitor/issues", label: "Issues" },
];

// Unit VW148 (Q-A 3:16.2): the blog preview needs Admin and the Monitor switch.
export const BLOG_ITEM = { href: "/admin/blog", label: "Blog preview" };

export const ADMIN_BOOKS_ITEM: MenuItem = { href: "/admin/books", label: "Books for readers" };
export const LOCAL_ADMIN_ITEMS: readonly MenuItem[] = [...MONITOR_ITEMS, ADMIN_BOOKS_ITEM, BLOG_ITEM];

/** Which menu line is the open page. The 6 Monitor lines keep the open-tab rule of Nav.tsx at 61b6200 (unit VW100/VW121): the Monitor dashboard is open on /monitor/<book> but not on /monitor/issues. */
export function itemOpen(path: string, href: string): boolean {
  switch (href) {
    case "/":
      return path === "/" || (path.startsWith("/monitor") && !path.startsWith("/monitor/issues"));
    case "/runs":
      return path.startsWith("/runs");
    case "/books":
      return path.startsWith("/books") || path.startsWith("/page");
    case "/settings/run":
      return path.startsWith("/settings/run");
    case "/json":
      return path.startsWith("/json");
    case "/monitor/issues":
      return path.startsWith("/monitor/issues");
    case "/admin":
      return path === "/admin";
    default:
      return path === href || path.startsWith(href + "/");
  }
}

/** The groups of the Admin menu: the line "Admin home", the group Admin, and (with the Monitor switch on, this Mac only) the group Monitor. Unit VW166 (Q-A 5:1.6): `waiting` is the number of readers that wait, shown as "Readers (N)". */
export function adminMenuGroups(monitor: boolean, waiting?: number | null): MenuGroup[] {
  const g: MenuGroup[] = [
    { title: null, items: [{ ...ADMIN_HOME }] },
    { title: "Admin", items: withWaitingCount(monitor ? ADMIN_ITEMS : [...ADMIN_ITEMS, ADMIN_BOOKS_ITEM], waiting) },
  ];
  if (monitor) g.push({ title: "Monitor (this Mac only)", items: LOCAL_ADMIN_ITEMS.map((i) => ({ ...i })) });
  return g;
}

/** The Monitor menu for a person who has no Admin button on this Mac (signed out, reader, translator, or an admin in a view). A guard (my row): without it a signed-out visitor of this Mac could reach no Monitor page. */
export function monitorMenuGroups(): MenuGroup[] {
  return [{ title: null, items: MONITOR_ITEMS.map((i) => ({ ...i })) }];
}

/** True when the Admin menu shows: the real role of the page is admin. */
export function hasAdminMenu(info: Pick<BandInfo, "signedIn" | "role" | "link">): boolean {
  return roleButtonsFor(info).some((b) => b.key === "admin");
}

/** True when the Monitor menu shows next to the role buttons: the Monitor switch is on and the Admin menu does not hold the Monitor group. */
export function hasMonitorMenu(info: Pick<BandInfo, "signedIn" | "role" | "link">, monitor: boolean): boolean {
  return monitor && !hasAdminMenu(info);
}

const MONITOR_PATH = /^\/(runs|books|page|settings|json|monitor)(\/|$)/;
export const isMonitorPath = (p: string): boolean => p === "/" || MONITOR_PATH.test(p);

/** The sign-in and sign-up pages show the band with no role button and no name button (Q-A 3:191.5 row S4). */
export const isSignInPath = (p: string): boolean => /^\/(sign-in|sign-up|translate\/sign-in)(\/|$)/.test(p);

/** Which role button is open on this path. The Monitor pages of this Mac belong to Admin. A path with no button (the public home, a 404) gives null. */
export function activeRole(path: string, monitor: boolean): RoleKey | null {
  if (isSignInPath(path)) return null;
  if (/^\/translate(\/|$)/.test(path)) return "translator";
  if (/^\/admin(\/|$)/.test(path)) return "admin";
  if (/^\/(read|search|dictionary|profile)(\/|$)/.test(path)) return "reader";
  if (monitor && isMonitorPath(path)) return "admin";
  return null;
}

/** Q-A 3:192.3 row R2: the name button shows the part of the e-mail address before the "@" sign. With no address it shows the name, then "Account". */
export function nameLabel(info: Pick<BandInfo, "name" | "email">): string {
  const at = info.email.indexOf("@");
  const local = at > 0 ? info.email.slice(0, at) : info.email;
  return local || info.name || "Account";
}

/** The line of the Profile entry of the name menu: the full address and the role (and the waiting word for a reader that is not approved, as the Reader bar had it). */
export function profileLine(info: Pick<BandInfo, "role" | "email" | "approved">): string {
  const role = info.role ?? "";
  const wait = info.role === "reader" && !info.approved ? ", waits for approval" : "";
  return `${info.email} (${role}${wait})`;
}

/** Sign out goes to the sign-in page of the view that the person leaves (the old HtvBar and ReaderBar rule). */
export const signOutTarget = (path: string): string => (/^\/translate(\/|$)/.test(path) ? "/translate/sign-in" : "/sign-in");

// Unit VW158 (Q-A 3:41.4): do not repeat the link to the open sign-in or sign-up page.
export function signedOutButtons(path: string, info: Pick<BandInfo, "signedIn" | "link">): MenuItem[] {
  if (info.signedIn || info.link) return [];
  const buttons: MenuItem[] = [];
  if (!/^\/(sign-in|translate\/sign-in)(\/|$)/.test(path)) buttons.push({ href: signOutTarget(path), label: "Sign in" });
  if (!/^\/sign-up(\/|$)/.test(path)) buttons.push({ href: "/sign-up", label: "Create an account" });
  return buttons;
}
