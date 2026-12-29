// The loot map's data files (written by pipeline/maps/scripts/import_data.py) and what prepare.ts makes of them.

export interface Name {
  en: string;
  pl?: string;
}

export type Position = [x: number, y: number, z: number];

/** One place of a group. The fourth value is the only round it exists in; without it: every round. */
export type GroupPoint = [x: number, y: number, z: number, round?: string];

/** placed: there every round, socket: a possible loot spot in the environment, spawn: comes from a spawner */
export type GroupKind = "placed" | "socket" | "spawn";

export interface GroupData {
  id: string;
  kind: GroupKind;
  name: Name;
  tag: string | null;
  category: Name | null;
  points: GroupPoint[];
  /** the map level of each point; without it: the first */
  lv?: number[];
  /** indices into items.json: what can appear in this container. From the items' own StaticLootPlacement: no odds */
  can?: number[];
}

/** A node above a pool that picks some of its branches first. */
export interface Choice {
  node: string;
  title: string;
  branch: string | null;
  min: number;
  max: number;
  of: number;
  p: number;
  weighted: boolean;
}

/** A roll that can switch a spawner on: min–max of the `of` spawners in a pool. */
export interface Activity {
  activity: string;
  rounds: string[];
  min: number;
  max: number;
  of: number;
  pool: string;
  p: number;
  choices: Choice[];
}

export interface SpawnerData {
  id: string;
  pos: Position;
  /** the points it picks one from; empty: only `pos` */
  points: Position[];
  /** what it places, with weights */
  types: { group: string; w: number }[];
  /** the only round it exists in */
  layer: string | null;
  source: string | null;
  /** empty: a script or a quest triggers it */
  activities: Activity[];
  lv?: number;
}

export interface Pool {
  id: string;
  spawners: string[];
}

export interface Layer {
  texture: string;
  /** left, top, width and height as fractions of the map square */
  rect: [x: number, y: number, width: number, height: number];
}

export interface MapData {
  map: string;
  name: Name;
  /** the map square in the game's units: DA_*_MapWidgetMetaData */
  widget: { pos: [x: number, y: number]; size: [x: number, y: number] };
  layers: Layer[];
  rounds: string[];
  groups: GroupData[];
  spawners: SpawnerData[];
  pools: Pool[];
}

export interface LootItemData {
  ids: string[];
  name: Name;
  rarity: string | null;
  icon: string | null;
  /** the item's page address in the atlas */
  atlas?: string;
}

/** A storey: height in metres above the lowest floor, its number ("B1", "roof"), whether the spot is on it. */
export type Storey = [height: number, floor: number | string, isHere: number];

/** Where a spot stands in its building (scripts/floors.py, measured from the level geometry). */
export interface FloorSpot {
  levels?: Storey[];
  /** number of floors */
  of: number;
  /** is the lowest floor the ground floor */
  gr: boolean;
  /** on the ground, under cover */
  cov: number;
  /** outdoors */
  out: number;
}

/* ---------- prepared ---------- */

export type FamilyId = "cache" | "container" | "arc" | "husk" | "buried" | "station" | "socket";

export interface Group extends GroupData {
  /** tells groups with the same name apart ("winter", "high tier") */
  variant: string | null;
  family: FamilyId;
  color: string;
  /** what the search looks at */
  words: string[];
}

export interface Spawner extends SpawnerData {
  /** the group it places most often */
  group: string;
  center: Position;
  /** its chance in each round; null: placed by a script or a quest */
  byRound: Map<string, number> | null;
  /** the rounds it can appear in */
  when: string[];
}

/** What the map draws: a spawner, with the event versions of the same item that share its place. */
export interface Spot extends Spawner {
  alts: Spawner[];
  whenAll: string[];
  byRoundAll: Map<string, number> | null;
  /** the chance in a normal round, or the best one when it exists only under a map condition; null: a script */
  p: number | null;
}

export interface RowStats {
  count: number;
  /** how many appear on average */
  expected: number;
  /** how many of them a script places */
  scripted: number;
}

/** A row of the sidebar: one item with its versions, switched on and off together. */
export interface Row {
  id: string;
  name: Name;
  variant: string | null;
  family: FamilyId;
  kind: GroupKind;
  category: Name | null;
  color: string;
  groups: Group[];
  ids: string[];
  /** the versions a merged row includes; null: a row of one thing */
  versions: Group[] | null;
  stats: RowStats;
  /** the map conditions it needs; null: it also shows in a normal round */
  conditions: string[] | null;
}

export interface LootMap {
  id: string;
  name: Name;
  widget: MapData["widget"];
  layers: Layer[];
  groups: Group[];
  groupById: Map<string, Group>;
  poolById: Map<string, Pool>;
  spawners: Spawner[];
  spots: Spot[];
  spotById: Map<string, Spot>;
  rows: Row[];
  /** the rounds a player can be in */
  rounds: string[];
}

export interface LootItem extends LootItemData {
  words: string[];
}

export type Selection =
  | { type: "spawner"; id: string; pool: string | null }
  | { type: "point"; group: string; i: number };
