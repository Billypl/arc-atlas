// Wybór przepisu. Kilka przepisów na jeden przedmiot to dziś tylko wersja „w rajdzie”: craft z ekwipunku dzięki
// umiejętności, pomijający krok pośredni (Herbal Bandage: 14 Fabric zamiast Durable Cloth). Domyślnie liczymy
// przepis ze stołu, `raid` przełącza na wersję z ekwipunku. Drzewo i podsumowanie dalej pokazują oba przepisy obok siebie.
import type { Index } from "../data/index";
import type { Recipe } from "../data/types";

export const isRaid = (r: Recipe): boolean => r.stations.length === 1 && r.stations[0] === "Inventory";

export function recipe(idx: Index, n: string, raid: boolean): Recipe | null {
  const rs = idx.byOut.get(n);
  if (!rs) return null;
  return rs.length === 1 ? rs[0] : (rs.find(r => isRaid(r) === !!raid) || rs[0]);
}

/**
 * Przepis „w rajdzie” wśród składników (dowolnie głęboko) przedmiotów z listy, gdy jest wybór między nim a przepisem
 * ze stołu; null, gdy nie ma wyboru. Strona pokazuje jego umiejętność (`skill`) przy przełączniku.
 */
export function altRaidRecipe(idx: Index, names: Iterable<string>): Recipe | null {
  const seen = new Set<string>(), st = [...names];
  while (st.length) {
    const n = st.pop()!; if (seen.has(n)) continue; seen.add(n);
    const rs = idx.byOut.get(n) || [];
    if (rs.length > 1) { const r = rs.find(isRaid); if (r) return r; }
    for (const r of rs) for (const [m] of r.in) st.push(m);
  }
  return null;
}
