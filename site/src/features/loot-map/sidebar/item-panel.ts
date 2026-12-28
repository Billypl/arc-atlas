// Search by item: what the query finds, and the containers that can hold the picked one.
import { containersOf, spotCount, type ContainerKind, type FoundItem } from "../../../game/loot-map/containers";
import { FAMILY } from "../../../game/loot-map/families";
import { fullName, label } from "../../../game/loot-map/names";
import type { LootItem } from "../../../game/loot-map/types";
import { el } from "../../../shared/el";
import { clearItem, pickItem } from "../actions";
import { glyph } from "../glyph";
import { itemIcon, rarityTag } from "../item-view";
import { lootMap } from "../state";
import { ATLAS, counted } from "../wording";
import { itemSpots } from "./results";

const RAIDER_NOTE = "Raider containers (Ammo Box, Medical Bag, backpacks, Weapon Case …) are not included: the server rolls their"
  + " contents and the game files do not list them.";

/* ---------- suggestions ---------- */

const SUGGESTED = 6;

function suggestion({ item, index }: FoundItem): HTMLElement {
  const count = spotCount(containersOf(lootMap, index));
  const name = label(item.name);
  const where = count ? `${count} possible spots on this map` : "in no container on this map";
  const button = el("button", {
    class: "res item",
    "data-key": `loot:${index}`,
    onclick: () => pickItem(index),
    "aria-label": [name, "item", item.rarity, where].filter(Boolean).join(", "),
  });
  const spots = el("span", { class: "ct" }, count ? `${count} spots` : "none here");
  button.append(itemIcon(item), el("span", { class: "nm" }, name, rarityTag(item)), spots);
  return el("li", {}, button);
}

/** Items whose name matches the search: picking one shows the containers that can hold it. */
export function suggestions(found: FoundItem[]): HTMLElement {
  const rest = found.length - SUGGESTED;
  return el("section", { class: "results loot-sug", "aria-label": "Items" },
    el("h3", {}, "Items: where can I find it?"),
    el("ul", {}, found.slice(0, SUGGESTED).map(suggestion)),
    rest > 0 && el("p", { class: "more-res" }, `and ${rest} more items: type more of the name`));
}

/* ---------- the picked item ---------- */

function kindItem({ group, row, count }: ContainerKind): HTMLElement {
  const name = el("span", { class: "nm" }, row?.label ?? fullName(group), row?.variant && ` ${row.variant}`,
    el("small", {}, ` ${label(group.category)}`));
  return el("li", {}, glyph(FAMILY[group.family].shape, row?.color ?? group.color), name, el("span", { class: "ct" }, String(count)));
}

let isListOpen = false;

/** Folded: on the map the spots are the point; one by one they are for the keyboard and the screen reader. */
function spotList(total: number): HTMLElement {
  const list = el("details", { class: "loot-spots", open: isListOpen }, el("summary", {}, `List the ${total} spots`), itemSpots());
  list.addEventListener("toggle", () => {
    isListOpen = list.open;
  });
  return list;
}

function heading(item: LootItem, kinds: ContainerKind[], total: number): HTMLElement {
  const summary = ` ${counted(kinds.length, "kind")} of container · ${total} spots on this map`;
  const text = el("p", { class: "muted" }, rarityTag(item), kinds.length ? summary : " in no container on this map");
  const close = "Show all containers again";
  return el("div", { class: "loot-head" }, itemIcon(item, 44), el("div", {}, el("h3", {}, label(item.name)), text),
    el("button", { class: "x", "aria-label": close, title: close, onclick: clearItem }, "×"));
}

const atlasLink = (page: string): HTMLElement => el("p", { class: "to-atlas" },
  el("a", { href: `${ATLAS}#${page}` }, "What is it needed for? Open in the Crafting Atlas"));

const oddsNote = (): HTMLElement => el("details", { class: "note" },
  el("summary", {}, "Possible spots, not odds. Raider containers not included. ", el("span", { class: "why" }, "Why?")),
  el("p", {}, "The game files list which containers an item can appear in, not how likely it is. ", RAIDER_NOTE));

/** The kinds of container that can hold the item on this map, then their spots. */
export function itemPanel(item: LootItem, index: number): HTMLElement {
  const kinds = containersOf(lootMap, index);
  const total = spotCount(kinds);
  return el("section", { class: "loot", "aria-label": `Containers that can hold ${label(item.name)}` },
    heading(item, kinds, total),
    item.atlas && atlasLink(item.atlas),
    oddsNote(),
    kinds.length > 0 && el("ul", { class: "loot-kinds" }, kinds.map(kindItem)),
    kinds.length > 0 && spotList(total));
}
