// Wybór przepisu. Kilka przepisów na jeden przedmiot to dziś tylko wersja „w rajdzie”: craft z ekwipunku dzięki
// umiejętności, pomijający krok pośredni (Herbal Bandage: 14 Fabric zamiast Durable Cloth). Domyślnie liczymy
// przepis ze stołu, `raid` przełącza na wersję z ekwipunku. Drzewo i podsumowanie dalej pokazują oba przepisy obok siebie.
import type { Index } from "./data-index";
import type { Recipe } from "./types";

export const isRaid = ({ stations }: Recipe): boolean => stations.length === 1 && stations[0] === "Inventory";

export function recipe(idx: Index, name: string, raid: boolean): Recipe | null {
  const recipes = idx.byOut.get(name);
  if (!recipes) return null;
  if (recipes.length === 1) return recipes[0];
  return recipes.find(found => isRaid(found) === raid) || recipes[0];
}

/**
 * Przepis „w rajdzie” wśród składników (dowolnie głęboko) przedmiotów z listy, gdy jest wybór między nim a przepisem
 * ze stołu; null, gdy nie ma wyboru. Strona pokazuje jego umiejętność (`skill`) przy przełączniku.
 */
export function altRaidRecipe(idx: Index, names: Iterable<string>): Recipe | null {
  const seen = new Set<string>();
  const waiting = [...names];
  while (waiting.length) {
    const name = waiting.pop()!;
    if (seen.has(name)) continue;
    seen.add(name);
    const recipes = idx.byOut.get(name) || [];
    const inRaid = recipes.length > 1 ? recipes.find(isRaid) : undefined;
    if (inRaid) return inRaid;
    waiting.push(...recipes.flatMap(found => found.in.map(([part]) => part)));
  }
  return null;
}
