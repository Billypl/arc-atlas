// What a container in the environment can hold.
import type { LootItem } from "../../../game/loot-map/types";
import { el } from "../../../shared/el";
import { rarityClass, rarityLabel } from "../../../shared/rarity-tag";
import { pickItem } from "../actions";
import { itemIcon } from "../item-view";
import { phone } from "../map/stage";
import { items, state } from "../state";
import { t, tn } from "../texts";
import { nameOf } from "../wording";
import { muted } from "./parts";

const ICON = 40;

interface Content {
  item: LootItem;
  index: number;
}

/** On a phone the list would push everything else out of the sheet: it opens on a tap. */
let isOpen = !phone.matches;

/** The picked item goes first, the rest by name. */
function contentsOf(indices: number[]): Content[] {
  const contents = indices.flatMap(index => items[index] ? [{ item: items[index], index }] : []);
  const isPicked = ({ index }: Content): number => Number(index === state.item);
  return contents.sort((a, b) => isPicked(b) - isPicked(a) || nameOf(a.item.name).localeCompare(nameOf(b.item.name)));
}

function contentRow({ item, index }: Content): HTMLElement {
  const isPicked = index === state.item;
  return el("li", {}, el("button", { class: `can-it${isPicked ? " cur" : ""}`, onclick: () => pickItem(index) },
    el("span", { class: `itile ${rarityClass(item.rarity)}` }, itemIcon(item, ICON)),
    el("span", { class: "can-t" }, el("b", {}, nameOf(item.name)), item.rarity && el("small", {}, rarityLabel(item.rarity)))));
}

/** Items that can appear in the container; each one picks that item. */
export function contentList(indices: number[]): HTMLElement {
  const contents = contentsOf(indices);
  const box = el("details", { class: "can", open: isOpen || state.item !== null },
    el("summary", {}, tn("card.contents", contents.length)),
    muted(t("card.contents.note")),
    el("ul", {}, contents.map(contentRow)));
  box.addEventListener("toggle", () => {
    isOpen = box.open;
  });
  return box;
}
