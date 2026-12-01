// Unit VW135 (owner pick Q-A 3:164.2 "Own closed fold", row R1; report 20261122-181735-2b3226 "are these pilot run? If yes, they should not be reflect in here").
// Pure, no import. A pilot row is a book row that the Viewer derived from a pilot list (MonitorRow.pilot). A pilot list is a test, not a real run
// (viewer.md, "Placeholders and pilots"). The Monitor dashboard `/` on this Mac shows the six groups with the real rows only and puts the pilot rows
// into one own closed fold "Pilot lists (N)" at the end. The counts of the summary line, the tab title, and the token line leave the pilot rows out.
// New file on purpose: the dev server keeps old module instances (build-units.md, "Viewer units: app copy").

export const PILOT_FOLD_TITLE = "Pilot lists";
export const PILOT_FOLD_NOTE = "A pilot list is a test run of a book, not a real run. These rows do not count in the groups above.";

/** Split the rows into the real rows and the pilot rows. The order inside each part stays as it is. */
export function splitPilots<T extends { pilot: boolean }>(rows: readonly T[]): { real: T[]; pilots: T[] } {
  const real: T[] = [];
  const pilots: T[] = [];
  for (const r of rows) (r.pilot ? pilots : real).push(r);
  return { real, pilots };
}
