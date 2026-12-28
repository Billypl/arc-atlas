// assets/loot/data/encyclopedia.json (pipeline/maps/scripts/export_encyclopedia.py).
import type { Name } from "../loot-map/types";

/** A loot table the item is in, and how many of it one roll gives. */
export interface TableHit {
  table: string;
  stackMin: number;
  stackMax: number;
}

export interface Item {
  id: string;
  name: Name;
  rarity: string | null;
  icon: string | null;
  weight: number | null;
  maxStack: number | null;
  category: string | null;
  subcategory: string | null;
  type: string | null;
  maps: string[];
  tags: string[];
  /** "basic": only what the loot map's own item list knows */
  source: string;
  foundIn: TableHit[];
}

/** `count` items in the container, with this probability. */
export interface Slot {
  count: number;
  probability: number;
}

/** A container that the server fills. */
export interface Container {
  id: string;
  name: Name;
  dynamicLootType: string;
  slots: Slot[];
  containerTags: string[];
  lootTableKnown: boolean;
  notes: string;
  thumb?: string;
}

/** Containers of the environment that share loot tables. */
export interface ContainerFamily {
  id: string;
  family: string;
  instanceCount: number;
  exampleContainers: string[];
  associatedTables: string[];
  thumb: string;
}

export interface TableEntry {
  query: string;
  stackMin: number;
  stackMax: number;
}

export interface LootTable {
  id: string;
  entries: TableEntry[];
}

export interface Encyclopedia {
  items: Item[];
  containers: Container[];
  staticContainers: ContainerFamily[];
  lootTables: LootTable[];
}
