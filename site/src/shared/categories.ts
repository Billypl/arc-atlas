// Filtry kategorii: które istnieją i co się dzieje po ich zmianie.
import { descMemo, typeOf } from "./items";
import { render, renderDrawers } from "./page";
import { LONE_KEY, hidden, saveHidden } from "./settings/hidden";
import { idx } from "./view";

/** Kategorie przedmiotów i „bez craftingu i recyklingu” (LONE_KEY). */
export const categories = (): string[] => [LONE_KEY, ...new Set(idx.NAMES.map(typeOf))];

export const isAllHidden = (): boolean => categories().every(category => hidden.has(category));

/** Zapisuje ukryte kategorie i rysuje od nowa wszystko, na co wpływają. */
export function categoriesChanged(): void {
  saveHidden();
  descMemo.clear();
  renderDrawers();
  render();
}

export function showAllCategories(): void {
  hidden.clear();
  categoriesChanged();
}
