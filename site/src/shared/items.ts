// Pytania o przedmiot przy bieżących danych i ustawieniach (filtry, baza, przepis według przełącznika „w rajdzie”).
import { lack as lackOf, type Lack } from "../game/base";
import { rarity as rarityOf, typeOf as typeIn } from "../game/items";
import { recipe as recipeOf } from "../game/recipe";
import { descendants } from "../game/sources";
import type { Recipe } from "../game/types";
import { BASE, BASE_BP } from "./settings/base";
import { LONE_KEY, hidden } from "./settings/hidden";
import { opt } from "./settings/options";
import { V, idx } from "./view";

export const typeOf = (name: string): string => typeIn(idx, name);
export const rarity = (name: string): string => rarityOf(idx, name);
export const recipe = (name: string): Recipe | null => recipeOf(idx, name, opt.raid);
export const lack = (recipe: Recipe): Lack | null => lackOf(recipe, BASE, BASE_BP);

/** Czy filtry przepuszczają przedmiot. */
export function shown(name: string): boolean {
  const isLoneHidden = idx.LONE.has(name) && hidden.has(LONE_KEY);
  return !hidden.has(typeOf(name)) && !isLoneHidden;
}

/** Otwarty przedmiot widać zawsze, choćby filtry go ukrywały. */
export const vis = (name: string): boolean => name === V.cur || shown(name);

/** Policzone zastosowania; do wyczyszczenia po zmianie filtrów. */
export const descMemo = new Map<string, Set<string>>();

/** Wszystko, do czego trafia przedmiot, także pośrednio. */
export function desc(name: string): Set<string> {
  const known = descMemo.get(name);
  if (known) return known;
  const found = descendants(idx, name, vis);
  descMemo.set(name, found);
  return found;
}
