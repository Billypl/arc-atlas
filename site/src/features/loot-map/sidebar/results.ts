/*
 * The spots on the map that match the search, as a list: the way to a spot for the keyboard and the screen reader. Enter
 * opens the card and moves the map there; the arrow keys move through the list.
 */
import { FAMILY } from "../../../game/loot-map/families";
import { isReal } from "../../../game/loot-map/rounds";
import type { Group, Position, Selection, Spot } from "../../../game/loot-map/types";
import { el } from "../../../shared/el";
import { openSpot, showGroups } from "../actions";
import { glyph } from "../glyph";
import { pointLevel, spotLevel } from "../map/levels";
import { isFound, isShown, lootMap, state } from "../state";
import { isGroupOn } from "../visibility";
import { t } from "../texts";
import { fullName, levelName, onlyIn, percent, whenText } from "../wording";

const SHOWN = 60;

interface Result {
  group: Group;
  /** higher goes first */
  rank: number;
  place: Position;
  /** at the end of the row: the chance, or where the spot is */
  note: string;
  when: string | null;
  level: number;
  selection: Selection;
}

/** In metres, as the game's own coordinates. */
const metres = ([x, y]: Position): string => `${Math.round(x / 100)}, ${Math.round(y / 100)}`;

function spotResult(spot: Spot): Result[] {
  const group = lootMap.groupById.get(spot.group);
  if (!isShown(group)) return [];
  const { id, p, center, activities, whenAll } = spot;
  return [{
    group,
    rank: p ?? -1,
    place: center,
    note: p === null ? t("find.spot.script") : percent(p),
    when: whenText(whenAll),
    level: spotLevel(spot),
    selection: { type: "spawner", id, pool: activities[0]?.pool ?? null },
  }];
}

function pointNote(isPlaced: boolean, place: Position): string {
  // for a picked item every row is a possible spot anyway; its position tells them apart
  if (state.item !== null) return metres(place);
  return isPlaced ? t("find.spot.always") : t("find.spot.maybe");
}

function pointResults(group: Group): Result[] {
  if (group.kind === "spawn" || !isShown(group)) return [];
  const isPlaced = group.kind === "placed";
  return group.points.flatMap((point, i): Result[] => {
    if (!isReal(point)) return [];
    const [x, y, z, round] = point;
    return [{
      group,
      rank: isPlaced ? 1.01 : -2,
      place: [x, y, z],
      note: pointNote(isPlaced, [x, y, z]),
      when: onlyIn(round),
      level: pointLevel(group, i),
      selection: { type: "point", group: group.id, i },
    }];
  });
}

function findResults(): Result[] {
  const results = [...lootMap.spots.flatMap(spotResult), ...lootMap.groups.flatMap(pointResults)];
  return results.sort((a, b) => b.rank - a.rank || fullName(a.group).localeCompare(fullName(b.group)));
}

/* ---------- the list ---------- */

function resultItem({ group, place, note, when, level, selection }: Result): HTMLElement {
  const name = fullName(group);
  const floor = levelName(level);
  const kind = state.item === null ? note : t("find.spot.possible");
  const button = el("button", {
    class: "res",
    "data-key": JSON.stringify(selection),
    "aria-label": [name, kind, when, floor, t("find.spot.at", { place: metres(place) })].filter(Boolean).join(", "),
    onclick: () => openSpot(selection, place),
  });
  const floorTag = floor && el("small", { class: `tag lv${level === state.level ? "" : " away"}` }, floor);
  button.append(
    glyph(FAMILY[group.family].shape, group.color),
    el("span", { class: "nm" }, name, when && el("small", {}, ` · ${when}`), floorTag),
    el("span", { class: "ct" }, note));
  return el("li", {}, button);
}

const resultRows = (results: Result[]): HTMLElement => el("ul", {}, results.slice(0, SHOWN).map(resultItem));

/** The spots of the picked item. */
export function itemSpots(): HTMLElement {
  const results = findResults();
  const rest = results.length - SHOWN;
  return el("section", { class: "results", "aria-label": t("find.spots.aria") }, resultRows(results),
    rest > 0 && el("p", { class: "more-res" }, t("find.spots.rest", { n: rest })));
}

/** The spots that match the text search; null: nothing matches, not even in the hidden categories. */
export function searchResults(): { section: HTMLElement; isEmpty: boolean } {
  const results = findResults();
  const rest = results.length - SHOWN;
  const hidden = results.length ? [] : lootMap.groups.filter(group => !isGroupOn(group.id) && isFound(group));
  const isEmpty = !results.length && !hidden.length;
  const section = el("section", { class: "results", "aria-label": t("find.spots.aria"), "data-empty": isEmpty ? "1" : null },
    el("h3", {}, results.length ? t("find.spots", { n: results.length }) : t("find.spots.none")),
    hidden.length > 0 && el("p", { class: "more-res" }, `${t("find.spots.hidden")} `,
      el("button", { class: "map-link", onclick: () => showGroups(hidden) }, t("find.spots.show"))),
    resultRows(results),
    rest > 0 && el("p", { class: "more-res" }, t("find.spots.more", { n: rest })));
  return { section, isEmpty };
}
