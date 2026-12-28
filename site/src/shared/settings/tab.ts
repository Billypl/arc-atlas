// Otwarta zakładka strony przedmiotu (arc-tab).
import { store } from "./store";

// Przegląd (skąd się bierze + do czego idzie) i graf. Dawne "uses" / "sources" (połączone w Przegląd) oraz
// "map" / "calc" (dziś osobne widoki #map, #list) wracają do "overview".
// "gear" (Uzbrojenie) jest tylko na stronie broni i moda; gdzie indziej pokazuje się Przegląd.
export type Tab = "overview" | "gear" | "graph";
export const TABS: readonly Tab[] = ["overview", "gear", "graph"];

export function loadTab(): Tab {
  const saved = store.get<string>("arc-tab", "overview");
  return TABS.find(tab => tab === saved) ?? "overview";
}

export const saveTab = (tab: Tab): void => store.set("arc-tab", tab);
