// Names and short phrases the sidebar, the markers and the card share, in the page's language.
import { conditionName } from "../../game/loot-map/object-names";
import { NORMAL } from "../../game/loot-map/rounds";
import type { FamilyId, Layer, Name } from "../../game/loot-map/types";
import { nameOf } from "../../shared/i18n/name-of";
import { lootMap } from "./state";
import { t } from "./texts";

export { nameOf };

type VariantKey = "variant.winter";

/** A suffix with its own words, or a class name as it is. */
export function variantName(variant: string): string {
  return t(`variant.${variant}` as VariantKey) ?? variant;
}

/** "Ammo Box (high tier)" */
export function fullName({ name, variant }: { name: Name; variant: string | null }): string {
  return variant ? `${nameOf(name)} (${variantName(variant)})` : nameOf(name);
}

export function groupName(id: string): string {
  const group = lootMap.groupById.get(id);
  return group ? fullName(group) : "?";
}

export const familyName = (id: FamilyId): string => t(`family.${id}`);

export const conditionText = (round: string): string => nameOf(conditionName(round));
export const conditionList = (rounds: string[]): string => rounds.map(conditionText).join(", ");

export function percent(chance: number): string {
  if (chance >= 0.995) return "100%";
  return chance > 0 && chance < 0.01 ? "<1%" : `${Math.round(chance * 100)}%`;
}

export const upperFirst = (text: string): string => text[0].toUpperCase() + text.slice(1);

/** "only during Night Raid"; null: in every round. */
export function whenText(rounds: string[]): string | null {
  const all = lootMap.rounds;
  if (!rounds.length || rounds.length >= all.length) return null;
  if (!rounds.includes(NORMAL)) return t("when.only", { names: conditionList(rounds) });
  return t("when.not", { names: conditionList(all.filter(round => !rounds.includes(round))) });
}

/** The same for the only round a point exists in. */
export const onlyIn = (round: string | undefined): string | null => round ? whenText([round]) : null;

export function levelLabel({ texture }: Layer, layers: Layer[]): string {
  if (/_Bottom$/.test(texture)) return t("level.lower");
  if (/underground$/i.test(texture)) return t("level.underground");
  return layers.some(layer => /_Bottom$/.test(layer.texture)) ? t("level.upper") : t("level.surface");
}

/** The name of a level of the open map; null: the map has only one. */
export function levelName(level: number): string | null {
  const { layers } = lootMap;
  return layers.length > 1 ? levelLabel(layers[level], layers) : null;
}
