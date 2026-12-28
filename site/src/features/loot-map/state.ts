// What the player looks at: the open map, its level, the search and the open card.
import { fullName } from "../../game/loot-map/names";
import { fold, isMatch, wordsOf } from "../../game/loot-map/search";
import type { FloorSpot, Group, LootItem, LootMap, Name, Selection } from "../../game/loot-map/types";
import { isGroupOn } from "./visibility";

export interface OpenMap extends LootMap {
  /** floors of the measured spots, by the spot's file name */
  floors: Record<string, FloorSpot[]>;
  /** indoor spots with a picture of the building cut open */
  cutOpen: Set<string>;
}

export const state = {
  maps: [] as { map: string; name: Name }[],
  /** index into the open map's layers */
  level: 0,
  /** the text search */
  query: "",
  /** index into `items` while the map shows the containers that can hold one item */
  item: null as number | null,
  selected: null as Selection | null,
};

/** The open map; undefined until the first one is loaded. */
export let lootMap: OpenMap;

export function setLootMap(map: OpenMap): void {
  lootMap = map;
}

/**
 * Items that can appear in environment containers; a group's `can` lists indices into it. Raider containers (Ammo Box,
 * Medical Bag …) are not covered: their tables are cooked out of the client.
 */
export let items: LootItem[] = [];

export function setItems(list: LootItem[]): void {
  items = list;
}

/** The item whose containers are shown. */
export const pickedItem = (): LootItem | null => state.item === null ? null : items[state.item];

export function groupName(id: string): string {
  const group = lootMap.groupById.get(id);
  return group ? fullName(group) : "?";
}

/** Does the group match the text search: by its words, or by its class name as it is written. */
export function isFound({ id, words }: Group): boolean {
  if (!state.query) return true;
  return fold(id).includes(fold(state.query)) || isMatch(wordsOf(state.query), words);
}

/**
 * What the map and the list of spots show: while an item is picked, the containers that can hold it (whatever the
 * switches and the text search say); otherwise the switched-on groups that match the search.
 */
export function isShown(group: Group | undefined): group is Group {
  if (!group) return false;
  if (state.item !== null) return !!group.can?.includes(state.item);
  return isGroupOn(group.id) && isFound(group);
}
