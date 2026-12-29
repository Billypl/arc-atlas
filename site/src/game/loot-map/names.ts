// What a group is called: the game's name, one of ours (object-names.ts) or its class name made readable.
import { CLASS_NAMES, SOCKET_NAMES, nameFor } from "./object-names";
import type { GroupData, Name } from "./types";

/**
 * The name that sorts, groups and picks colours: English, so that they stay the same in both languages. What the player
 * reads is the feature's `nameOf`.
 */
export const label = (name: Name | null | undefined): string => name?.en || name?.pl || "?";

/**
 * Event versions of an item that take the item's place in some rounds (First Wave caches replace Raider Caches in
 * Turbulence): listed under the base item.
 */
const ITEM_ALIAS: Record<string, string> = { "First Wave Cache": "Raider Cache" };

export const isAlias = (name: Name): boolean => label(name) in ITEM_ALIAS;
export const itemName = (name: Name): string => ITEM_ALIAS[label(name)] ?? label(name);

const spaceWords = (text: string): string =>
  text.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");

/** A class name as words: BP_Rsr_WeaponsRack_01_Dynamic → Raider Weapons Rack. */
export function humanize(id: string): string {
  const base = id.replace(/^BP_/, "")
    .replace(/^(SocketContainer|SalvageContainer)_/, "")
    .replace(/_C$/, "")
    .replace(/^BuriedDetectableItem_/, "Buried_")
    .replace(/^Rsr_/, "Raider_")
    .replace(/SpawnItem/, "Item");
  const words = base.split("_").filter(word => !/^(\d+|[A-Z]|Dynamic|WA)$/.test(word));
  return spaceWords(words.join(" "));
}

/** The importer falls back to the bare class name ("Rsr WeaponsRack 01 Dynamic"). */
const bareClass = (id: string): string =>
  id.replace(/^BP_(SocketContainer_|SalvageContainer_)?/, "").replace(/_C$/, "").replace(/_/g, " ");

function givenName({ id, kind, name, tag }: GroupData): Name | undefined {
  if (kind === "socket") return nameFor(SOCKET_NAMES, tag?.split(".").slice(3).join(".") ?? "");
  return name.pl ? undefined : nameFor(CLASS_NAMES, id);
}

export function readableName(group: GroupData): Name {
  const { id, name } = group;
  const given = givenName(group);
  if (given) return given;
  const isMissing = !name.pl && !name.en;
  return isMissing || label(name) === bareClass(id) ? { en: humanize(id) } : name;
}

/** The suffixes the page has words for; a class name can stand in for one (variantsOf). */
export type Variant = "self-destruct" | "winter" | "First Wave" | "high tier" | "stunning" | "medium" | "small";

/** Suffixes for groups that share an in-game name (two "Ammo Crates"), taken from the class name. */
const VARIANTS: [pattern: RegExp, variant: Variant][] = [
  [/SelfDestruct/, "self-destruct"],
  [/Snow|Winter/, "winter"],
  [/FirstWave/, "First Wave"],
  [/HighTier|DynamicHigh/, "high tier"],
  [/Stunning/, "stunning"],
  [/Medium/, "medium"],
  [/Small/, "small"],
];

/** Only these suffixes mark an event version; others (high tier, small, medium) hold different loot and stay apart. */
const EVENT_VARIANTS = new Set<string>(["winter", "self-destruct", "First Wave", "stunning"]);

export const isEventVariant = (variant: string): boolean => EVENT_VARIANTS.has(variant);

/** Suffixes for the classes behind one name. Two without a known suffix get their class name. */
export function variantsOf(ids: string[]): (string | null)[] {
  if (ids.length < 2) return ids.map(() => null);
  const known = ids.map(id => VARIANTS.find(([pattern]) => pattern.test(id))?.[1] ?? null);
  const unknown = known.filter(variant => !variant).length;
  const className = (id: string): string => id.replace(/^BP_/, "").replace(/_/g, " ");
  return known.map((variant, i) => variant ?? (unknown > 1 ? className(ids[i]) : null));
}
