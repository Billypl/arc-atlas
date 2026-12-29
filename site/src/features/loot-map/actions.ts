// What the buttons of the sidebar, the card and the map's message do.
import type { Group, Position, Row, Selection } from "../../game/loot-map/types";
import { $ } from "../../shared/dom";
import { flyTo } from "./map/view";
import { refresh, select } from "./page";
import { lootMap, state } from "./state";
import { isOnByDefault, setFamilyOpen, setGroupsOn } from "./visibility";

const field = (): HTMLInputElement => $<HTMLInputElement>("#find");

export function switchGroups(groups: Group[], isOn: (group: Group) => boolean): void {
  setGroupsOn(groups, isOn);
  refresh();
}

export const showGroups = (groups: Group[]): void => switchGroups(groups, () => true);
export const showDefaults = (groups: Group[]): void => switchGroups(groups, isOnByDefault);

export function showOnly({ family, ids }: Row): void {
  setFamilyOpen(family, true);
  switchGroups(lootMap.groups, ({ id }) => ids.includes(id));
}

export function clearSearch(): void {
  field().value = "";
  state.query = "";
  refresh();
}

/** Shows the containers that can hold an item. */
export function pickItem(index: number): void {
  state.item = index;
  state.query = "";
  field().value = "";
  if (state.selected) select(null);
  refresh();
  document.querySelector<HTMLElement>("#groups .loot-head button")?.focus({ preventScroll: true });
}

export function clearItem(): void {
  state.item = null;
  refresh();
  field().focus({ preventScroll: true });
}

/** The card changes the size of the map in the next frame, which would stop a flight that is under way: it goes first. */
export function openSpot(selection: Selection, place: Position): void {
  select(selection);
  requestAnimationFrame(() => flyTo(place));
}
