/**
 * Unit VW150, row 2 of Q-A 3:29.2: the Details page box "Last error" does not change.
 * The row of a Running book now holds the grey critic sentence and no red `error` text (lib/critic-running-note.ts).
 * The Details page therefore builds the text of its box from status.json `last_error` with the same function as before (errorLine).
 * Returns null when the error has no text. Pure file: no file read. New file on purpose (the dev server keeps old module instances).
 */
import { errorLine } from "./book-status-rules";

export function keptLastErrorText(le: Record<string, unknown> | null): string | null {
  const text = le && typeof le.text === "string" ? le.text : "";
  if (!text) return null;
  const page = typeof le?.page === "string" ? le.page : null;
  const box = typeof le?.box === "string" ? le.box : null;
  return errorLine(page, box, text);
}
