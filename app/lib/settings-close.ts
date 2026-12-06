export const SETTINGS_OPENERS = "[data-settings-open], [data-phone-settings-open]";
export const COMPONENTS_OPENER = "[data-components-open]";

type ReaderCloseState = { firstVisit: boolean; showSettings: boolean; showList: boolean; focus: boolean };
type ReaderCloseInput = { key: string } | { target: "dialog" | "opener" | "outside" | "listDialog" | "listOpener" };

// Unit VW149 (Q-A 3:19.1 RV1): close only one panel or leave focus mode.
export function readerCloseAction(state: ReaderCloseState, input: ReaderCloseInput) {
  if ("target" in input) {
    if (state.firstVisit) return null;
    if (state.showSettings && input.target !== "dialog" && input.target !== "opener") return "settings";
    // Unit VW144 step b (Q-A 3:20.4 and 3:21.3 row E1): apply the same outside rule to Components.
    if (state.showList && input.target !== "listDialog" && input.target !== "listOpener") return "list";
    return null;
  }
  if (input.key !== "Escape") return null;
  if (state.firstVisit) return "firstVisit";
  if (state.showSettings) return "settings";
  if (state.showList) return "list";
  return state.focus ? "focus" : null;
}
