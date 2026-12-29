// The card of a spawner: what is here and how likely comes first; how the game rolls it folds away.
import { groupBy } from "../../../game/collections";
import type { Spawner, Spot } from "../../../game/loot-map/types";
import { el, type Children } from "../../../shared/el";
import { spotLevel } from "../map/levels";
import { lootMap } from "../state";
import { t, tn } from "../texts";
import { familyName, fullName, groupName, percent, whenText } from "../wording";
import type { Card } from "./card-type";
import { chanceLine, chanceTable } from "./chances";
import { floorBox } from "./floors";
import { bars, block, details, facts, heading, metres, muted } from "./parts";
import { poolList } from "./pools";
import { shots } from "./shots";

/** A spawner that picks one of several objects: their shares by weight. */
function kinds({ types }: Spot): HTMLElement | null {
  const weightOf = (list: Spot["types"]): number => list.reduce((sum, { w }) => sum + w, 0);
  const all = weightOf(types);
  const byName = [...groupBy(types, ({ group }) => groupName(group))];
  if (byName.length < 2) return null;
  const shares = byName.map(([name, same]): [string, number] => [name, weightOf(same) / all]);
  return block(t("card.kinds"), bars(shares.sort((a, b) => b[1] - a[1]).map(([name, share]) => [name, share, percent(share)])));
}

/** Other versions of the item on this spot (the winter cache in Cold Snap …). */
function versions(spot: Spot): HTMLElement | null {
  const first = [...groupBy<string, Spawner>([spot, ...spot.alts], ({ group }) => group).values()].map(([one]) => one);
  if (first.length < 2) return null;
  return block(t("card.versions"), el("ul", { class: "versions" }, first.map(({ group, when }) =>
    el("li", {}, el("b", {}, groupName(group)), el("span", {}, whenText(when) ?? t("when.every"))))));
}

/** The floor, and how many points the spawner picks from. */
function where({ id, points }: Spot): HTMLElement | null {
  const floor = floorBox(id);
  const isOneOfMany = points.length > 1;
  if (!floor && !isOneOfMany) return null;
  return block(t("card.where"), floor, isOneOfMany && muted(tn("card.points", points.length)));
}

function rolls(spot: Spot, pool: string | null): Children[] {
  const { types, activities, center, source, id } = spot;
  const weights = types.map(({ group, w }) => `${groupName(group)} ${w}`);
  return [
    types.length > 1 && muted(t("roll.weights", { list: weights.join(", ") })),
    !activities.length && muted(t("roll.quest")),
    poolList(spot, pool),
    facts([[t("roll.position"), metres(center)], [t("roll.instance"), source], [t("roll.spawner"), id]]),
  ];
}

export function spawnerCard(spot: Spot, pool: string | null): Card | null {
  const group = lootMap.groupById.get(spot.group);
  if (!group) return null;
  return {
    heading: heading(group, familyName(group.family), spotLevel(spot)),
    content: [
      chanceLine(spot),
      shots(spot.id, fullName(group)),
      el("div", { class: "card-cols" }, chanceTable(spot), where(spot), kinds(spot), versions(spot)),
      details(rolls(spot, pool)),
    ],
  };
}
