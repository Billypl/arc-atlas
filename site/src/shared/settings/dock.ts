// Dok listy lootu (≥1200 px) zwinięty do wąskiej szyny albo rozwinięty (arc-dock). Skrypt w <head> index.html
// ustawia atrybut przed pierwszym rysowaniem, żeby szeroki dok nie mignął przy wczytaniu.
import { store } from "./store";

const KEY = "arc-dock";

export const dockCollapsed = (): boolean => document.documentElement.dataset.dockState === "collapsed";

export function setDockCollapsed(on: boolean): void {
  const { dataset } = document.documentElement;
  if (on) dataset.dockState = "collapsed";
  else delete dataset.dockState;
  store.set(KEY, on ? "collapsed" : "open");
}
