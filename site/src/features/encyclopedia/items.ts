// The items page: a grid of icons under the search, the filters and the order.
import { choicesIn, filterItems, sortItems, type Filters, type SortKey } from "../../game/encyclopedia/list";
import type { Item } from "../../game/encyclopedia/types";
import { $ } from "../../shared/dom";
import { el } from "../../shared/el";
import { encyclopedia } from "./data";
import { openItem } from "./detail/item";
import { itemPicture, rarityBar } from "./pictures";
import { isSelected } from "./selection";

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
  const isPartial = item.source === "basic";
  return el("div", { class: isSelected(item.id) ? "tile selected" : "tile", "data-id": item.id, onclick: () => openItem(item) },
    itemPicture(item, { loading: "lazy" }),
    rarityBar(item),
    isPartial && el("div", { class: "unknown-badge", title: "Partial data" }));
}

export function drawItems(): void {
  const shown = sortItems(filterItems(encyclopedia.items, filters()), sortKey, isAscending);
  $("#p-items").replaceChildren(...shown.map(tile));
}

/** Puts the values that the data has into the filter lists. */
export function fillFilters(): void {
  const choices = choicesIn(encyclopedia.items);
  for (const [name, values] of Object.entries(choices)) {
    $(`#f-${name}`).append(...values.map(value => el("option", { value }, value)));
  }
}

export function bindItems(redraw: () => void): void {
  $("#search").addEventListener("input", redraw);
  for (const name of ["category", "rarity", "type"]) $(`#f-${name}`).addEventListener("change", redraw);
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
