// The card of an object that is there every round, or of a possible loot spot in the environment.
import { FAMILY } from "../../../game/loot-map/families";
import { fullName, label } from "../../../game/loot-map/names";
import type { Group, LootItem } from "../../../game/loot-map/types";
import { el, type Child, type Children } from "../../../shared/el";
import { pickItem } from "../actions";
import { itemIcon, rarityTag } from "../item-view";
import { pointLevel } from "../map/levels";
import { items, state } from "../state";
import { counted, onlyIn } from "../wording";
import { floorBox } from "./floors";
import { details, facts, heading, metres } from "./parts";
import { shots } from "./shots";

/* ---------- what it can contain ---------- */

interface Content {
  item: LootItem;
  index: number;
}

let isOpen = false;

/** The picked item goes first, the rest by name. */
function contentsOf(indices: number[]): Content[] {
  const contents = indices.flatMap(index => items[index] ? [{ item: items[index], index }] : []);
  const isPicked = ({ index }: Content): number => Number(index === state.item);
  return contents.sort((a, b) => isPicked(b) - isPicked(a) || label(a.item.name).localeCompare(label(b.item.name)));
}

function contentRow({ item, index }: Content): HTMLElement {
  const button = el("button", { class: "can-it", onclick: () => pickItem(index) }, itemIcon(item, 22), el("span", {}, label(item.name)));
  return el("li", { class: index === state.item ? "cur" : "" }, button, rarityTag(item));
}

/** Items that can appear in the container; each one picks that item. */
function contentList(indices: number[]): HTMLElement {
  const contents = contentsOf(indices);
  const box = el("details", { class: "can", open: isOpen || state.item !== null },
    el("summary", {}, `Can contain ${counted(contents.length, "item")}`),
    el("p", { class: "muted" }, "Possible items from the game files, not how likely each one is."
      + " Pick one to see every container that can hold it."),
    el("ul", {}, contents.map(contentRow)));
  box.addEventListener("toggle", () => {
    isOpen = box.open;
  });
  return box;
}

/* ---------- the card ---------- */

const big = (...text: Children[]): HTMLElement => el("p", { class: "big" }, text);

function answer({ kind, can }: Group, when: string | null): Child[] {
  if (kind === "placed") return [big(el("b", {}, "Always here"), when ? ` ${when}` : " every round")];
  return [
    big(el("b", {}, "Maybe"), " — a possible loot spot", when && `, ${when}`),
    el("p", { class: "muted" }, "Not every one of these holds loot: the game caps how many in an area do."),
    can?.length ? contentList(can) : null,
  ];
}

export function pointCard(group: Group, i: number): Children[] {
  const [x, y, z, round] = group.points[i];
  const isPlaced = group.kind === "placed";
  const spot = `${group.id}#${i}`;
  const family = isPlaced ? FAMILY[group.family].title : `Container in the environment · ${label(group.category)}`;
  return [
    heading(group, family, pointLevel(group, i)),
    answer(group, onlyIn(round)),
    floorBox(spot),
    isPlaced && shots(spot, fullName(group)),
    details(el("dl", {},
      !isPlaced && [el("dt", {}, "Cap"), el("dd", {}, "LootPlacementLimiter (area loot cap)")],
      facts([["Tag", group.tag], ["Position", metres([x, y, z])], ["Class", group.id]]))),
  ];
}
