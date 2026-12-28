// Mapa łupu (features/loot-map, strona loot/): ile możliwych miejsc ma przedmiot na każdej mapie i link do mapy z tym
// przedmiotem. Dane łączy slug nazwy angielskiej.
import type { Lang } from "../i18n";

/** Adres mapy. Zwykły build jej nie zawiera (obrazy map są z gry): bez VITE_LOOT nie ma ani linków, ani zapytań. */
export const LOOT: string = import.meta.env.DEV || import.meta.env.VITE_LOOT ? "loot/" : "";

/** loot/data/spots.json: slug → i: przedmiot w linku mapy, n: mapa → liczba miejsc, od największej. */
export type Spots = Record<string, { i: string; n: Record<string, number> }>;

export interface LootMaps {
  spots: Spots;
  names: Record<string, { en: string; pl: string }>;
}

export interface SpotLink {
  name: string;
  n: number;
  href: string;
}

/** Mapy, na których leży przedmiot, od największej liczby miejsc. */
export function spotLinks(maps: LootMaps | null, slug: string, lang: Lang, base = LOOT): SpotLink[] {
  if (!maps || !Object.hasOwn(maps.spots, slug)) return [];
  const { i: item, n: counts } = maps.spots[slug];
  const byCount = Object.entries(counts).sort(([, a], [, b]) => b - a);
  return byCount.map(([map, n]) => ({
    name: maps.names[map]?.[lang] ?? map,
    n,
    href: `${base}#${map}/i=${encodeURIComponent(item)}`,
  }));
}

/** null, gdy mapy nie ma: atlas działa wtedy jak dotąd. */
export async function loadLoot(): Promise<LootMaps | null> {
  if (!LOOT) return null;
  try {
    const response = await fetch(`${LOOT}data/spots.json`);
    if (!response.ok) return null;
    const [spots, places] = await Promise.all([response.json() as Promise<Spots>, import("../../../data/places.json")]);
    return { spots, names: places.default.maps };
  } catch {
    return null;
  }
}
