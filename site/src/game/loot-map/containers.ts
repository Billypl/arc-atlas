// Search by item: which items a query finds, and which containers can hold one.
import { isReal } from "./rounds";
import { fold, isMatch, wordsOf } from "./search";
import type { Group, LootItem, LootMap, Row } from "./types";

export interface FoundItem {
  item: LootItem;
  /** its index in items.json, which the containers' `can` lists point to */
  index: number;
}

/** Items whose name (English or Polish) has every word of the query: whole-name beginning first, then shorter names. */
export function findItems(items: LootItem[], query: string): FoundItem[] {
  const typed = wordsOf(query);
  if (!typed.length) return [];
  const start = fold(query);
  const startsWith = ({ item: { name } }: FoundItem): number =>
    Number([name.en, name.pl ?? ""].some(text => fold(text).startsWith(start)));
  return items.map((item, index) => ({ item, index }))
    .filter(({ item }) => isMatch(typed, item.words))
    .sort((a, b) => startsWith(b) - startsWith(a) || a.item.name.en.length - b.item.name.en.length);
}

export interface ContainerKind {
  group: Group;
  row: Row | undefined;
  /** how many spots it has on the map */
  count: number;
}

/**
 * The kinds of container on the map that can hold the item, most spots first. Mesh variants of one object count as one
 * kind, as in the sidebar.
 */
export function containersOf({ groups, rows }: LootMap, item: number): ContainerKind[] {
  const kinds = new Map<string, ContainerKind>();
  for (const group of groups) {
    const count = group.can?.includes(item) ? group.points.filter(isReal).length : 0;
    if (!count) continue;
    const row = rows.find(({ ids }) => ids.includes(group.id));
    const key = row?.id ?? group.id;
    const kind = kinds.get(key) ?? { group, row, count: 0 };
    kinds.set(key, { ...kind, count: kind.count + count });
  }
  return [...kinds.values()].sort((a, b) => b.count - a.count);
}

export const spotCount = (kinds: ContainerKind[]): number => kinds.reduce((sum, { count }) => sum + count, 0);
