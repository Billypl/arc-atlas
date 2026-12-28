// Indeksy z data.json, bez dotykania strony (osobno, żeby testy mogły je zbudować bez DOM).
import { groupBy, push } from "./collections";
import { slug } from "./names";
import { FREE_STATIONS, parseStation } from "./stations";
import type {
  Amp, AmpFx, ArcLoot, Data, Item, Mod, PlaceLoot, ProjectItem, QuestItem, Recipe, Recycle, RecycleType, Research, Reward, Upgrade,
} from "./types";

/** Wpis „co daje X w recyklingu”: z jednej sztuki `src` wypada `qty` sztuk szukanego przedmiotu. */
export interface RecycleEdge {
  src: string;
  qty: number;
  type: RecycleType;
}

export interface Index {
  D: Data;
  ITEMS: Record<string, Item>;
  /** wynik -> przepisy */
  byOut: Map<string, Recipe[]>;
  /** składnik -> przepisy, które go używają */
  byIn: Map<string, Recipe[]>;
  /** wynik recyklingu -> z czego wypada */
  recTo: Map<string, RecycleEdge[]>;
  /** przedmiot -> jego recykling / rozbiórka */
  recFrom: Map<string, Recycle[]>;
  ups: Map<string, Upgrade[]>;
  projs: Map<string, ProjectItem[]>;
  quests: Map<string, QuestItem[]>;
  /** materiał -> amplifikacje, do których jest potrzebny */
  ampUse: Map<string, Amp[]>;
  /** broń -> jej amplifikacje */
  ampOf: Map<string, Amp[]>;
  /** materiał -> badania amplifikacji */
  resUse: Map<string, Research[]>;
  /** projekt badawczy (oraz „→” + amplifikacja) -> wpisy kosztu */
  resBy: Map<string, Research[]>;
  rewards: Map<string, Reward[]>;
  /** amplifikacja -> wpisy z data.amps */
  AMPS: Map<string, Amp[]>;
  /** slug („amp-…”) -> nazwa amplifikacji */
  AMPSLUG: Map<string, string>;
  /** mod -> jego wpis z weaponMods */
  MODS: Map<string, Mod>;
  /** przedmiot -> przeciwnicy, z których wypada */
  arcsOf: Map<string, ArcLoot[]>;
  /** nazwa przeciwnika na wiki (slug, też bez „ARC ”) -> id */
  ARCSLUG: Map<string, string>;
  /** przedmiot -> miejsca, w których leży */
  placesOf: Map<string, PlaceLoot[]>;
  /** nazwa miejsca na wiki (slug, też aliasy i literówki) -> id */
  PLACESLUG: Map<string, string>;
  /** broń bez poziomu („Kettle”) -> mody, które do niej pasują */
  modsFor: Map<string, Mod[]>;
  /** broń V -> efekty jej amplifikacji */
  ampFx: Map<string, AmpFx[]>;
  /** Przedmioty bez żadnego powiązania (klucze, trinkety, przedmioty badawcze…): są tylko w wyszukiwarce. */
  LONE: Set<string>;
  NAMES: string[];
  SLUG: Map<string, string>;
  /** [[stół, maks. poziom]] */
  STATIONS: [string, number][];
  /** blueprint -> przedmioty, które odblokowuje */
  BLUEPRINTS: Map<string, string[]>;
}

/** Klucze, pod którymi szukamy wpisu, z wpisami w kolejności danych; jeden wpis może mieć kilka kluczy. */
function indexByAll<K, V>(rows: readonly V[], keysOf: (row: V) => readonly K[]): Map<K, V[]> {
  const found = new Map<K, V[]>();
  for (const row of rows) {
    for (const key of keysOf(row)) push(found, key, row);
  }
  return found;
}

function recipeIndex({ recipes }: Data): Pick<Index, "byOut" | "byIn"> {
  return {
    byOut: groupBy(recipes, recipe => recipe.out),
    byIn: indexByAll(recipes, recipe => recipe.in.map(([name]) => name)),
  };
}

function recycleIndex({ recycle }: Data): Pick<Index, "recFrom" | "recTo"> {
  const recTo: Index["recTo"] = new Map();
  for (const { in: src, out, type } of recycle) {
    for (const [name, qty] of out) push(recTo, name, { src, qty, type });
  }
  return { recFrom: groupBy(recycle, row => row.in), recTo };
}

type AmpIndex = Pick<Index, "AMPS" | "AMPSLUG" | "ampUse" | "ampOf" | "ampFx" | "resUse" | "resBy">;

function ampIndex({ amps = [], research = [], ampfx = [] }: Data): AmpIndex {
  const AMPS = groupBy(amps, row => row.amp);
  // amplifikacja znana tylko z badań: bez materiałów
  for (const { unlocks } of research) {
    if (unlocks && !AMPS.has(unlocks)) AMPS.set(unlocks, []);
  }
  return {
    AMPS,
    AMPSLUG: new Map([...AMPS.keys()].map(name => [`amp-${slug(name)}`, name])),
    ampUse: groupBy(amps, row => row.item),
    ampOf: groupBy(amps, row => row.weapon),
    ampFx: groupBy(ampfx, row => row.weapon),
    resUse: groupBy(research, row => row.item),
    resBy: indexByAll(research, row => [row.project, `→${row.unlocks}`]),
  };
}

function modIndex({ mods = [] }: Data): Pick<Index, "MODS" | "modsFor"> {
  return {
    MODS: new Map(mods.map(mod => [mod.name, mod])),
    modsFor: indexByAll(mods, mod => mod.weapons),
  };
}

/** Najwyższy poziom każdego stołu, z przepisów i z ulepszeń. */
function stationLevels({ recipes, upgrades }: Data): Index["STATIONS"] {
  const highest = new Map<string, number>();
  for (const text of recipes.flatMap(recipe => recipe.stations)) {
    const [name, level] = parseStation(text);
    if (level && !FREE_STATIONS.has(name)) highest.set(name, Math.max(highest.get(name) || 0, level));
  }
  for (const { station, level } of upgrades) {
    const known = highest.get(station);
    if (known !== undefined) highest.set(station, Math.max(known, level));
  }
  return [...highest].sort(([a], [b]) => a.localeCompare(b));
}

function blueprintIndex({ recipes }: Data): Index["BLUEPRINTS"] {
  const unlocks = new Map<string, string[]>();
  for (const { blueprint, out } of recipes) {
    if (blueprint) push(unlocks, blueprint, out);
  }
  return new Map([...unlocks].sort(([a], [b]) => a.localeCompare(b)));
}

function worldIndex({ arcs = [], places = [] }: Data): Pick<Index, "arcsOf" | "ARCSLUG" | "placesOf" | "PLACESLUG"> {
  const arcNames = (name: string): string[] => [name, name.replace(/^ARC /, "")];
  return {
    arcsOf: indexByAll(arcs, arc => arc.loot),
    ARCSLUG: new Map(arcs.flatMap(({ id, name }) => arcNames(name.en).map(text => [slug(text), id] as const))),
    placesOf: indexByAll(places, place => place.loot),
    PLACESLUG: new Map(places.flatMap(({ id, name, alias }) => [name.en, ...alias].map(text => [slug(text), id] as const))),
  };
}

export function buildIndex(data: Data): Index {
  const recipes = recipeIndex(data);
  const recycling = recycleIndex(data);
  const amps = ampIndex(data);
  const uses = {
    ups: groupBy(data.upgrades, row => row.item),
    projs: groupBy(data.projects, row => row.item),
    quests: groupBy(data.quests, row => row.item),
  };
  const links = [...Object.values(recipes), ...Object.values(recycling), ...Object.values(uses), amps.ampUse, amps.ampOf, amps.resUse];
  const linked = new Set(links.flatMap(found => [...found.keys()]));
  const LONE = new Set(Object.keys(data.items).filter(name => !linked.has(name)));
  const NAMES = [...linked, ...LONE].sort((a, b) => a.localeCompare(b));
  return {
    D: data,
    ITEMS: data.items,
    ...recipes,
    ...recycling,
    ...uses,
    ...amps,
    ...modIndex(data),
    ...worldIndex(data),
    rewards: groupBy(data.rewards || [], row => row.item),
    LONE,
    NAMES,
    SLUG: new Map(NAMES.map(name => [slug(name), name])),
    STATIONS: stationLevels(data),
    BLUEPRINTS: blueprintIndex(data),
  };
}
