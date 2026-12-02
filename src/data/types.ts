// Kształt data.json (zapisuje go fetch_data.py z ARC Raiders Wiki).

/** [przedmiot, ile sztuk] */
export type Qty = [name: string, qty: number];

/** Sekcja „Sources” ze strony wiki jako drzewo: [tekst z linkami [[...]], dzieci]. */
export type SrcNode = [text: string, children: SrcNode[]];

export interface Item {
  rarity?: string | null;
  type?: string | null;
  value?: number | null;
  weight?: number | null;
  stack?: number | null;
  /** Research Points, które daje przedmiot. */
  rp?: number;
  src?: SrcNode[];
  /** Strefy łupu. */
  loc?: string[];
  /** Plik obrazka przedmiotu na wiki („ARC Alloy.png”). */
  img?: string;
  /** Miniatura w icons/<rozmiar>/ (np. „arc-alloy.webp”); tylko gdy fetch_data.py ma oba rozmiary. */
  icon?: string;
}

export interface Recipe {
  out: string;
  qty: number;
  in: Qty[];
  /** „Gunsmith 3”, „Workbench 1”, „Inventory” (craft w rajdzie). */
  stations: string[];
  blueprint: string | null;
  skill: string | null;
  amplified?: boolean;
}

export type RecycleType = "recycling" | "salvaging";

export interface Recycle {
  type: RecycleType;
  in: string;
  out: Qty[];
}

export interface Upgrade {
  station: string;
  level: number;
  item: string;
  qty: number;
}

export interface ProjectItem {
  project: string;
  stage: number;
  item: string;
  qty: number;
}

export interface QuestItem {
  quest: string;
  item: string;
  qty: number;
}

export interface Amp {
  weapon: string;
  amp: string;
  item: string;
  qty: number;
  research: string | null;
  requires: string | null;
}

export interface Research {
  project: string;
  unlocks: string;
  item: string;
  qty: number;
  task?: string[];
}

export interface Reward {
  item: string;
  qty: number;
  quest?: string;
  project?: string;
  stage?: number | null;
  grant?: boolean;
}

export interface Data {
  source: string;
  fetched: string;
  items: Record<string, Item>;
  recipes: Recipe[];
  recycle: Recycle[];
  upgrades: Upgrade[];
  projects: ProjectItem[];
  quests: QuestItem[];
  amps?: Amp[];
  research?: Research[];
  rewards?: Reward[];
}
