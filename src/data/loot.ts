// Mapa łupu (osobny projekt arc-maploot, podawany obok atlasu pod loot/): ile możliwych miejsc ma przedmiot na każdej
// mapie i link do mapy z tym przedmiotem. Dane łączy slug nazwy angielskiej.

/** Adres mapy. W wersji publicznej pusty, dopóki build nie dostanie VITE_LOOT_URL: wtedy nie ma ani linków, ani zapytań. */
export const LOOT: string = import.meta.env.VITE_LOOT_URL ?? (import.meta.env.DEV ? "loot/" : "");

/** loot/data/spots.json: slug → i: przedmiot w linku mapy, n: mapa → liczba miejsc, od największej. */
export type Spots = Record<string, { i: string; n: Record<string, number> }>;
export interface LootMaps { spots: Spots; names: Record<string, { en: string; pl: string }> }
export interface SpotLink { name: string; n: number; href: string }

export function spotLinks(m: LootMaps | null, slug: string, lang: "en" | "pl", base = LOOT): SpotLink[] {
  const s = m && Object.hasOwn(m.spots, slug) ? m.spots[slug] : null;
  return s ? Object.entries(s.n).sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ name: m!.names[id]?.[lang] ?? id, n, href: `${base}#${id}/i=${encodeURIComponent(s.i)}` })) : [];
}

/** null, gdy mapy nie ma: atlas działa wtedy jak dotąd. */
export async function loadLoot(): Promise<LootMaps | null> {
  if (!LOOT) return null;
  try {
    const r = await fetch(`${LOOT}data/spots.json`);
    if (!r.ok) return null;
    const [spots, places] = await Promise.all([r.json() as Promise<Spots>, import("../../places.json")]);
    return { spots, names: places.default.maps };
  } catch { return null; }
}
