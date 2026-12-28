// Jasny / ciemny motyw (arc-theme). Domyślnie ciemny; skrypt w <head> index.html ustawia jasny przed pierwszym
// rysowaniem, żeby strona nie mignęła.
import { store } from "./store";

export const isLight = (): boolean => document.documentElement.dataset.theme === "light";

export function toggleTheme(): void {
  const light = !isLight();
  const { dataset } = document.documentElement;
  if (light) dataset.theme = "light";
  else delete dataset.theme;
  store.set("arc-theme", light ? "light" : "dark");
}
