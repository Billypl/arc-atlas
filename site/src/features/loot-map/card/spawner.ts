// The card of a spawner: what is here and how likely comes first; how the game rolls it folds away.
import { groupBy } from "../../../game/collections";
import { FAMILY } from "../../../game/loot-map/families";
import { fullName } from "../../../game/loot-map/names";
import { conditionName } from "../../../game/loot-map/object-names";
import { NORMAL } from "../../../game/loot-map/rounds";
import type { Spawner, Spot } from "../../../game/loot-map/types";
import { el, type Children } from "../../../shared/el";
import { spotLevel } from "../map/levels";
import { groupName, lootMap } from "../state";
import { percent, whenText } from "../wording";
import { floorBox } from "./floors";
import { details, facts, heading, metres, note } from "./parts";
import { poolList } from "./pools";
import { shots } from "./shots";

/** The round the headline chance is for: a normal one, or the condition with the best chance. */
function headlineRound({ byRoundAll, p }: Spot): string | undefined {
  if (byRoundAll?.has(NORMAL)) return NORMAL;
  return [...byRoundAll ?? []].find(([, chance]) => chance === p)?.[0];
}

function chanceLine(spot: Spot): HTMLElement {
  if (spot.p === null) {
    return el("p", { class: "big" }, el("b", {}, "Script"), " — placed by a quest or script, not by the loot roll");
  }
  const round = headlineRound(spot);
  const when = round === NORMAL ? " in a normal round" : round && ` during ${conditionName(round)}`;
  return el("p", { class: "big" }, el("b", {}, percent(spot.p)), " chance it spawns", when);
}

/** A spawner that picks one of several objects: their shares by weight. */
function kindsLine({ types }: Spot): HTMLElement | null {
  const weightOf = (list: Spot["types"]): number => list.reduce((sum, { w }) => sum + w, 0);
  const all = weightOf(types);
  const kinds = [...groupBy(types, ({ group }) => groupName(group))];
  if (kinds.length < 2) return null;
  const separator = (i: number): string => i === kinds.length - 1 ? " or " : ", ";
  const list = kinds.map(([name, same], i) =>
    [i > 0 && separator(i), el("b", {}, name), el("small", {}, ` ${percent(weightOf(same) / all)}`)]);
  return el("p", { class: "kinds" }, "Can be ", list);
}

/** Conditions where the chance differs from the headline one. */
function otherChances(spot: Spot): HTMLElement | null {
  const headline = headlineRound(spot);
  const isDifferent = ([round, chance]: [string, number]): boolean => round !== headline && Math.abs(chance - (spot.p ?? 0)) > 0.02;
  const different = [...spot.byRoundAll ?? []].filter(isDifferent);
  if (!different.length) return null;
  const rows = [...groupBy(different, ([, chance]) => percent(chance))].map(([chance, rounds]) => {
    const names = rounds.map(([round]) => `during ${conditionName(round)}`);
    return [el("dt", {}, chance), el("dd", {}, names.join(", "))];
  });
  return el("dl", { class: "by-round" }, rows);
}

/** Other versions of the item on this spot (the winter cache in Cold Snap …). */
function versionsLine(spot: Spot): HTMLElement | null {
  const versions = [...groupBy<string, Spawner>([spot, ...spot.alts], ({ group }) => group).values()].map(([first]) => first);
  if (versions.length < 2) return null;
  const names = versions.map(({ group, when }) => `${groupName(group)} (${whenText(when) ?? "every round"})`);
  return note("Versions on this spot: ", names.join("; "));
}

function whenLine({ whenAll }: Spot): HTMLElement | null {
  const when = whenText(whenAll);
  return when && el("p", { class: "when" }, when[0].toUpperCase() + when.slice(1)) || null;
}

const pointsLine = ({ points }: Spot): HTMLElement | false =>
  points.length > 1 && note(`It appears at one of ${points.length} nearby points (zoom in to see them).`);

function rolls(spot: Spot, pool: string | null): Children[] {
  const { types, activities, center, source, id } = spot;
  const weights = types.map(({ group, w }) => `${groupName(group)} ${w}`);
  return [
    types.length > 1 && note("Weights: ", weights.join(", ")),
    !activities.length && note("No map activity triggers it — a script or quest does."),
    poolList(spot, pool),
    el("dl", {}, facts([["Position", metres(center)], ["Level instance", source], ["Spawner", id]])),
  ];
}

export function spawnerCard(spot: Spot, pool: string | null): Children[] {
  const group = lootMap.groupById.get(spot.group);
  if (!group) return [];
  return [
    heading(group, FAMILY[group.family].title, spotLevel(spot)),
    chanceLine(spot),
    kindsLine(spot),
    whenLine(spot),
    otherChances(spot),
    versionsLine(spot),
    pointsLine(spot),
    floorBox(spot.id),
    shots(spot.id, fullName(group)),
    details(rolls(spot, pool)),
  ];
}
