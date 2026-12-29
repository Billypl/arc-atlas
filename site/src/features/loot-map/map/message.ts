// Messages over the map: why it is empty, and short notes that go away.
import { findItems } from "../../../game/loot-map/containers";
import { el, nodes, type Children } from "../../../shared/el";
import { clearItem, clearSearch, showDefaults, showGroups } from "../actions";
import { isFound, items, lootMap, pickedItem, state } from "../state";
import { t } from "../texts";
import { nameOf } from "../wording";
import { stage } from "./stage";

/** In the middle of the map; clicks on it do not reach the map. */
export const mapMessage = el("div", { class: "mapmsg", role: "status", hidden: true });

const button = (text: string, onclick: () => void): HTMLElement => el("button", { class: "btn", onclick }, text);
const line = (text: string): HTMLElement => el("p", {}, text);

/** Nothing on the map: says why and offers the way back. */
function reason(): Children[] {
  const item = pickedItem();
  if (item) return [line(t("empty.item", { name: nameOf(item.name) })), button(t("item.back"), clearItem)];
  const { query: q } = state;
  if (!q) return [line(t("empty.hidden")), button(t("empty.defaults"), () => showDefaults(lootMap.groups))];
  const hidden = lootMap.groups.filter(isFound);
  if (hidden.length) return [line(t("empty.onlyHidden", { q })), button(t("find.spots.show"), () => showGroups(hidden))];
  if (findItems(items, q).length) return [line(t("empty.isItem", { q }))];
  return [
    line(t("empty.none", { q })),
    el("p", { class: "muted" }, t("empty.none.note")),
    button(t("find.clear"), clearSearch),
  ];
}

export function drawMessage(isEmpty: boolean): void {
  mapMessage.hidden = !isEmpty;
  if (isEmpty) mapMessage.replaceChildren(...nodes(reason()));
}

const NOTE_TIME = 6000;
const note = el("div", { class: "map-note", role: "status" });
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
