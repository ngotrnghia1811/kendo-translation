"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import BandMenu, { BandMenuItems, bandButtonClass } from "./BandMenu";
import { activeRole, adminMenuGroups, hasMonitorMenu, isSignInPath, monitorMenuGroups, roleButtonsFor, type BandInfo } from "@/lib/band-rules";

/*
 * Unit VW144 step a (plan item P73; owner words of the visual issue c5gnturf5v60pbu: "There should be 3 buttons (Reader - Translator - Admin). Also make them a proper button instead of
 * just text link"; Q-A 3:191.5 rows S1 to S6, Q-A 3:192.2 "Both", Q-A 3:192.3 rows R1 to R4). The left side of the top band: the role buttons that the role of the person allows,
 * the Admin button (a menu: the line "Admin home", the group Admin, and on this Mac the group Monitor), and the Monitor button for a person on this Mac who has no Admin button.
 * The rules are in lib/band-rules.ts. The sign-in and sign-up pages show no role button.
 */
export default function BandRoles({ info, monitor, onNavigate }: { info: BandInfo; monitor: boolean; onNavigate?: () => void }) {
  const path = usePathname() ?? "/";
  const signIn = isSignInPath(path);
  const buttons = signIn ? [] : roleButtonsFor(info);
  const open = activeRole(path, monitor);
  const showMonitor = hasMonitorMenu(info, monitor);
  const empty = buttons.length === 0 && !showMonitor;
  return (
    <nav aria-label="Roles" data-band-roles className={"flex flex-wrap items-center gap-2 max-md:flex-col max-md:items-stretch" + (empty ? " max-md:hidden" : "")}>
      {buttons.map((b) =>
        b.key === "admin" ? (
          <BandMenu key={b.key} id="admin" label={b.label} active={open === "admin"}>
            {(close) => (
              <BandMenuItems
                groups={adminMenuGroups(monitor, info.waitingReaders)}
                path={path}
                onPick={() => {
                  close();
                  onNavigate?.();
                }}
              />
            )}
          </BandMenu>
        ) : (
          <Link key={b.key} href={b.href} data-role-button={b.key} aria-current={open === b.key ? "page" : undefined} onClick={onNavigate} className={bandButtonClass(open === b.key)}>
            {b.label}
          </Link>
        ),
      )}
      {showMonitor ? (
        <BandMenu id="monitor" label="Monitor" active={open === "admin"}>
          {(close) => (
            <BandMenuItems
              groups={monitorMenuGroups()}
              path={path}
              onPick={() => {
                close();
                onNavigate?.();
              }}
            />
          )}
        </BandMenu>
      ) : null}
    </nav>
  );
}
