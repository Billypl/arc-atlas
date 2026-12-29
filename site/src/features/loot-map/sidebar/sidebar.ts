// The sidebar: the switcher of maps and, under the search box, what is on the map.
import { findItems } from "../../../game/loot-map/containers";
import type { Row } from "../../../game/loot-map/types";
import { $ } from "../../../shared/dom";
import { el, nodes, type Children } from "../../../shared/el";
import { clearSearch, showDefaults } from "../actions";
import { items, lootMap, pickedItem, state } from "../state";
import { t, tn } from "../texts";
import { isOnByDefault, isRowOn } from "../visibility";
import { nameOf } from "../wording";
import { familyList, presentRows } from "./families";
import { itemPanel, suggestions } from "./item-panel";
import { hidePopover } from "./popover";
import { searchResults } from "./results";

export function drawMapSwitch(): void {
  const options = state.maps.map(({ map, name }) => el("option", { value: map, selected: map === lootMap.id }, nameOf(name)));
  $("#mapsel").replaceChildren(...options);
  document.title = t("map.pageTitle", { map: nameOf(lootMap.name) });
}

function summary(rows: Row[]): HTMLElement {
  const on = rows.filter(isRowOn).length;
  const isDefault = rows.every(row => isRowOn(row) === isOnByDefault(row));
  const reset = (): void => showDefaults(rows.flatMap(({ groups }) => groups));
  return el("p", { class: "summary", role: "status" }, tn("list.categories", on),
    !isDefault && el("button", { class: "map-link", onclick: reset }, t("list.reset")));
}

const nothingFound = (): HTMLElement => el("p", { class: "empty" },
  `${t("find.none", { q: state.query })} `,
  el("button", { class: "map-link", onclick: clearSearch }, t("find.clear")));

function found(): Children[] {
  const foundItems = findItems(items, state.query);
  const { section, isEmpty } = searchResults();
  // items only: no empty "spots" heading under them
  return [foundItems.length > 0 && suggestions(foundItems), !(foundItems.length && isEmpty) && section];
}

function content(): Children[] {
  const item = pickedItem();
  if (item) return [itemPanel(item, state.item!)];
  const families = familyList();
  const isNothing = !families.length && !findItems(items, state.query).length;
  return [summary(presentRows()), state.query ? found() : null, families, isNothing && nothingFound()];
}

export function drawSidebar(): void {
  const box = $("#groups");
  // the sidebar is built again on every change: the keyboard focus stays on the same row
  const { activeElement } = document;
  const key = activeElement instanceof HTMLElement && box.contains(activeElement) ? activeElement.dataset.key : undefined;
  hidePopover();
  box.replaceChildren(...nodes(content()));
  if (key) box.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
