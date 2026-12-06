export const SETTINGS_OPENERS = "[data-settings-open], [data-phone-settings-open]";

type ReaderCloseState = { firstVisit: boolean; showSettings: boolean; showList: boolean; focus: boolean };
type ReaderCloseInput = { key: string } | { target: "dialog" | "opener" | "outside" };

// Unit VW149 (Q-A 3:19.1 RV1): close only one panel or leave focus mode.
export function readerCloseAction(state: ReaderCloseState, input: ReaderCloseInput) {
  if ("target" in input) {
    return state.showSettings && !state.firstVisit && input.target === "outside" ? "settings" : null;
  }
  if (input.key !== "Escape") return null;
  if (state.firstVisit) return "firstVisit";
  if (state.showSettings) return "settings";
  if (state.showList) return "list";
  return state.focus ? "focus" : null;
}
