// The items page: a grid of icons under the search, the filters and the order.
import { choicesIn, filterItems, sortItems, type Filters, type SortKey } from "../../game/encyclopedia/list";
import type { Item } from "../../game/encyclopedia/types";
import { $ } from "../../shared/dom";
import { el } from "../../shared/el";
import { nameOf } from "../../shared/i18n/name-of";
import { rarityLabel } from "../../shared/rarity-tag";
import { encyclopedia } from "./data";
import { openItem } from "./detail/item";
import { itemPicture, plate } from "./pictures";
import { isSelected } from "./selection";
import { t } from "./texts";
import { valueName } from "./wording";

let sortKey: SortKey = "name";
let isAscending = true;

const valueOf = (selector: string): string => $<HTMLInputElement | HTMLSelectElement>(selector).value;

const filters = (): Filters => ({
  query: valueOf("#search"),
  category: valueOf("#f-category"),
  rarity: valueOf("#f-rarity"),
  type: valueOf("#f-type"),
});

function tile(item: Item): HTMLElement {
  const selected = isSelected(item.id) ? " selected" : "";
  return el("button", {
    class: `tile ${plate(item)}${selected}`,
    "data-id": item.id,
    title: nameOf(item.name),
    onclick: () => openItem(item),
  }, itemPicture(item, { loading: "lazy" }));
}

export function drawItems(): void {
  const found = filterItems(encyclopedia.items, filters());
  const shown = sortItems(found, sortKey, isAscending, ({ name }) => nameOf(name));
  const isEmpty = encyclopedia.items.length > 0 && !shown.length;
  $("#p-items").replaceChildren(...isEmpty ? [el("p", { class: "empty" }, t("enc.items.none"))] : shown.map(tile));
}

const FILTERS = ["category", "rarity", "type"] as const;

/** Puts the values that the data has into the filter lists; what was chosen stays chosen. */
export function fillFilters(): void {
  const choices = choicesIn(encyclopedia.items);
  for (const name of FILTERS) {
    const list = $<HTMLSelectElement>(`#f-${name}`);
    const chosen = list.value;
    const labelOf = name === "rarity" ? rarityLabel : valueName;
    const options = choices[name].map(value => el("option", { value }, labelOf(value)));
    list.replaceChildren(el("option", { value: "" }, t(`enc.${name}.all`)), ...options);
    list.value = chosen;
  }
}

export function bindItems(redraw: () => void): void {
  $("#search").addEventListener("input", redraw);
  for (const name of FILTERS) $(`#f-${name}`).addEventListener("change", redraw);
  $("#sort").addEventListener("change", () => {
    sortKey = valueOf("#sort") as SortKey;
    redraw();
  });
  $("#sort-dir").addEventListener("click", () => {
    isAscending = !isAscending;
    $("#sort-dir").classList.toggle("desc", !isAscending);
    redraw();
  });
}
