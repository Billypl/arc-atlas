// Wygląd przedmiotów (arc-display): „icons” (domyślnie) – obrazek z wiki na znaczku, „simple” – sam nominał.
import { store } from "./store";

export type Display = "icons" | "simple";
export const DISPLAYS: readonly Display[] = ["icons", "simple"];

let cur: Display = store.get<string>("arc-display", "icons") === "simple" ? "simple" : "icons";

export const getDisplay = (): Display => cur;
export const showIcons = (): boolean => cur === "icons";

export function setDisplay(d: Display): void {
  cur = d;
  store.set("arc-display", d);
}
