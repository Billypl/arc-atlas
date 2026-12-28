// The page's address (format: game/loot-map/link.ts), kept in step with what is on the screen.
import { addSelection, formatLink, itemCode, rowsCode } from "../../game/loot-map/link";
import { inGame, stage } from "./map/stage";
import { lootMap, pickedItem, state } from "./state";
import { isOnByDefault, isRowOn } from "./visibility";

function address(): string {
  const params = new URLSearchParams();
  if (state.level) params.set("l", String(state.level));
  addSelection(params, state.selected);
  const isDefault = lootMap.rows.every(row => isRowOn(row) === isOnByDefault(row));
  if (!isDefault) params.set("f", rowsCode(lootMap.rows.map(isRowOn)));
  if (state.query) params.set("q", state.query);
  const item = pickedItem();
  if (item) params.set("i", itemCode(item.ids));
  const { x, y } = inGame(stage.getCenter());
  return formatLink({ map: lootMap.id, view: { x: x / 100, y: y / 100, zoom: stage.getZoom() }, params });
}

/** The last address written here, to tell it from one that was typed or followed. */
let last: string | null = null;

export const isOwnAddress = (): boolean => location.hash === last;

export function rememberAddress(): void {
  last = location.hash;
}

/** Moving the map and changing filters replace the history entry. */
export function writeAddress(): void {
  if (!lootMap) return;
  const hash = address();
  if (hash === location.hash) return;
  last = hash;
  history.replaceState({ ...history.state, app: true, card: !!state.selected }, "", hash);
}

/** Opening a card adds a history entry, so that Back closes the card. */
export function pushCard(): void {
  last = address();
  history.pushState({ app: true, card: true, pushed: true }, "", last);
}

/** Closes the card with Back when opening it added an entry, so that a later Back leaves the page. */
export function leaveCard(): void {
  if (history.state?.card && history.state.pushed) history.back();
  else writeAddress();
}

const DELAY = 300;

export function bindAddress(): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  stage.on("moveend", () => {
    clearTimeout(timer);
    timer = setTimeout(writeAddress, DELAY);
  });
}
