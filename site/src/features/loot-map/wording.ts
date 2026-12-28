// Short phrases the sidebar, the markers and the card share.
import { conditionName } from "../../game/loot-map/object-names";
import { NORMAL } from "../../game/loot-map/rounds";
import type { Layer } from "../../game/loot-map/types";
import { lootMap } from "./state";

/** The crafting pages: this page is served under /loot/ of the same site. */
export const ATLAS = "../";

export function percent(chance: number): string {
  if (chance >= 0.995) return "100%";
  return chance < 0.01 ? "<1%" : `${Math.round(chance * 100)}%`;
}

export const counted = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "only during Night Raid"; null: in every round. */
export function whenText(rounds: string[]): string | null {
  const all = lootMap.rounds;
  if (!rounds.length || rounds.length >= all.length) return null;
  if (!rounds.includes(NORMAL)) return `only during ${rounds.map(conditionName).join(", ")}`;
  return `not during ${all.filter(round => !rounds.includes(round)).map(conditionName).join(", ")}`;
}

/** The same for the only round a point exists in. */
export const onlyIn = (round: string | undefined): string | null => round ? whenText([round]) : null;

export function levelLabel({ texture }: Layer, layers: Layer[]): string {
  if (/_Bottom$/.test(texture)) return "Lower level";
  if (/underground$/i.test(texture)) return "Underground";
  return layers.some(layer => /_Bottom$/.test(layer.texture)) ? "Upper level" : "Surface";
}

/** The name of a level of the open map; null: the map has only one. */
export function levelName(level: number): string | null {
  const { layers } = lootMap;
  return layers.length > 1 ? levelLabel(layers[level], layers) : null;
}
