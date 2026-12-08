import type { ReactNode } from "react";
import type { PaneId } from "./htv-settings";

type PaneScreen = {
  owner: string;
  path: string;
  ids: readonly PaneId[];
  fields: (id: PaneId) => ReactNode;
};

// Unit VW158 (Q-A 3:41.3): the screen supplies the panes and their fields to the band.
let screen: PaneScreen | null = null;
const listeners = new Set<() => void>();

export function subscribePaneSettings(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getPaneSettings = () => screen;

export function setPaneSettings(next: PaneScreen) {
  screen = next;
  listeners.forEach((listener) => listener());
}

export function clearPaneSettings(owner: string) {
  if (screen?.owner !== owner) return;
  screen = null;
  listeners.forEach((listener) => listener());
}
