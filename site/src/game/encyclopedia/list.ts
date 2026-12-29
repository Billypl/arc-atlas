// The item list: what the filters leave and in which order.
import type { Item } from "./types";

const RARITIES = ["Common", "Uncommon", "Rare", "Epic", "Legendary", "Amplified"];

/** An unknown rarity goes last. */
function rarityRank(rarity: string | null): number {
  const rank = RARITIES.indexOf(rarity ?? "");
  return rank < 0 ? RARITIES.length : rank;
}

/** An empty string lets everything through. */
export interface Filters {
  query: string;
  category: string;
  rarity: string;
  type: string;
}

export function filterItems(items: Item[], { query, category, rarity, type }: Filters): Item[] {
  const wanted = query.toLowerCase().trim();
  const isFound = ({ id, name }: Item): boolean => [name.en, name.pl ?? "", id].some(text => text.toLowerCase().includes(wanted));
  const fits = (choice: string, value: string | null): boolean => !choice || value === choice;
  return items.filter(item =>
    isFound(item) && fits(category, item.category) && fits(rarity, item.rarity) && fits(type, item.type));
}

export type SortKey = "name" | "rarity" | "weight" | "category";

/** Items without a known weight or category go last. */
const VALUES: Record<Exclude<SortKey, "name">, (item: Item) => string | number> = {
  rarity: ({ rarity }) => rarityRank(rarity),
  weight: ({ weight }) => weight ?? Infinity,
  category: ({ category }) => category || "zzz",
};

const englishName = ({ name }: Item): string => name.en;

/** Equal items stay in alphabetical order, whichever way the list goes. `nameOf`: the name the player reads. */
export function sortItems(items: Item[], key: SortKey, isAscending: boolean, nameOf = englishName): Item[] {
  const direction = isAscending ? 1 : -1;
  const byName = (a: Item, b: Item): number => nameOf(a).localeCompare(nameOf(b));
  if (key === "name") return items.toSorted((a, b) => direction * byName(a, b));
  const valueOf = VALUES[key];
  return items.toSorted((a, b) => {
    const [first, second] = [valueOf(a), valueOf(b)];
    if (first === second) return byName(a, b);
    return first < second ? -direction : direction;
  });
}

const known = (values: (string | null)[]): string[] => [...new Set(values.filter(value => !!value))] as string[];

/** What the filter lists offer. */
export const choicesIn = (items: Item[]): Record<"category" | "rarity" | "type", string[]> => ({
  category: known(items.map(({ category }) => category)).sort(),
  rarity: known(items.map(({ rarity }) => rarity)).sort((a, b) => rarityRank(a) - rarityRank(b)),
  type: known(items.map(({ type }) => type)).sort(),
});
