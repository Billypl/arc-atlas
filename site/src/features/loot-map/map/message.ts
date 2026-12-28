// Messages over the map: why it is empty, and short notes that go away.
import { findItems } from "../../../game/loot-map/containers";
import { label } from "../../../game/loot-map/names";
import { el, nodes, type Children } from "../../../shared/el";
import { clearItem, clearSearch, showDefaults, showGroups } from "../actions";
import { isFound, items, lootMap, pickedItem, state } from "../state";
import { stage } from "./stage";

/** In the middle of the map; clicks on it do not reach the map. */
export const mapMessage = el("div", { class: "mapmsg", role: "status", hidden: true });

const button = (text: string, onclick: () => void): HTMLElement => el("button", { class: "btn", onclick }, text);
const line = (text: string): HTMLElement => el("p", {}, text);

/** Nothing on the map: says why and offers the way back. */
function reason(): Children[] {
  const item = pickedItem();
  if (item) return [line(`${label(item.name)} is in no container on this map.`), button("Show all containers again", clearItem)];
  const { query } = state;
  if (!query) {
    return [line("All categories are hidden."), button("Show the default categories", () => showDefaults(lootMap.groups))];
  }
  const hidden = lootMap.groups.filter(isFound);
  if (hidden.length) {
    return [line(`“${query}” matches only hidden categories.`), button("Show them", () => showGroups(hidden))];
  }
  if (findItems(items, query).length) {
    return [line(`“${query}” is an item. Pick it in the list to see the containers that can hold it.`)];
  }
  return [
    line(`Nothing on this map matches “${query}”.`),
    el("p", { class: "muted" }, "Items found only in raider containers are not listed: the server rolls those."),
    button("Clear search", clearSearch),
  ];
}

export function drawMessage(isEmpty: boolean): void {
  mapMessage.hidden = !isEmpty;
  if (isEmpty) mapMessage.replaceChildren(...nodes(reason()));
}

const NOTE_TIME = 6000;
const note = el("div", { id: "toast", class: "toast", role: "status" });
let timer: ReturnType<typeof setTimeout> | undefined;

export function toast(text: string): void {
  stage.getContainer().append(note);
  note.textContent = text;
  note.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => {
    note.hidden = true;
  }, NOTE_TIME);
}
